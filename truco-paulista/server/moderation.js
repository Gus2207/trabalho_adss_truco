// Denúncias, sanções, contestação e log imutável (RF-128, RF-150 a RF-156, RN-135 a RN-138, UC-21, UC-25).
import { uid, now, sha256 } from './lib/util.js';
import { bad, forbidden, notFound } from './lib/http.js';

export const REPORT_CATEGORIES = {
  ofensa: { label: 'Ofensa ou discriminação', severity: 2 },
  conluio: { label: 'Conluio', severity: 3 },
  trapaca: { label: 'Trapaça / automação', severity: 3 },
  nome: { label: 'Nome ou avatar impróprio', severity: 1 },
  spam: { label: 'Spam', severity: 1 },
  revelacao: { label: 'Revelação de cartas', severity: 2 },
  outro: { label: 'Outro', severity: 1 },
};
const ACTIONS = ['archive', 'warn', 'mute', 'suspend', 'ban'];
const ACTION_LABEL = { warn: 'Advertência', mute: 'Silenciamento', suspend: 'Suspensão', ban: 'Banimento' };

export function makeModeration(ctx) {
  const { store } = ctx;
  const D = () => store.d;

  function activeSanctions(userId) {
    const out = { ban: null, suspend: null, mute: null };
    for (const s of Object.values(D().sanctions)) {
      if (s.userId !== userId || s.revoked) continue;
      if (s.until && s.until < now()) continue;
      if (s.type === 'ban') out.ban = s;
      if (s.type === 'suspend') out.suspend = s;
      if (s.type === 'mute') out.mute = s;
    }
    return out;
  }

  function activeSanctionsPublic(userId) {
    return Object.values(D().sanctions)
      .filter((s) => s.userId === userId && !s.revoked && (!s.until || s.until > now()))
      .map(({ id, type, reason, until, createdAt, appeal }) => ({ id, type, label: ACTION_LABEL[type], reason, until, createdAt, appeal: appeal ? { status: appeal.status } : null }));
  }

  function createReport(reporter, body) {
    const { targetId, category, description = '', tableId, matchId } = body;
    if (!REPORT_CATEGORIES[category]) throw bad('Categoria inválida.');
    const target = D().users[targetId];
    if (!target || target.status === 'deleted') throw notFound('Jogador não encontrado.');
    if (targetId === reporter.id) throw bad('Você não pode denunciar a si mesmo.');
    const today = Object.values(D().reports).filter((r) => r.reporterIds.includes(reporter.id) && now() - r.createdAt < 86400000);
    if (today.length >= 10) throw bad('Limite diário de denúncias atingido.', 'report_limit'); // UC-21 E2
    // UC-21 E1: agrupa denúncias duplicadas
    const dup = Object.values(D().reports).find((r) => r.targetId === targetId && r.status === 'open' && r.category === category && (r.matchId || null) === (matchId || null));
    if (dup) {
      if (!dup.reporterIds.includes(reporter.id)) {
        dup.reporterIds.push(reporter.id);
        dup.descriptions.push({ by: reporter.id, text: String(description).slice(0, 1000), at: now() });
        store.save();
      }
      return { id: dup.id, protocol: dup.protocol, grouped: true };
    }
    const context = ctx.tables.reportContext({ tableId, matchId, targetId }); // RF-128: contexto automático
    const r = {
      id: uid(), protocol: `DN-${Date.now().toString(36).toUpperCase()}`, targetId, category,
      reporterIds: [reporter.id], descriptions: [{ by: reporter.id, text: String(description).slice(0, 1000), at: now() }],
      tableId: tableId || null, matchId: context.matchId || matchId || null, context, status: 'open', createdAt: now(),
      resolution: null, system: false,
    };
    D().reports[r.id] = r;
    store.save();
    ctx.hub?.notifyRole('moderator', { kind: 'reports_changed' });
    return { id: r.id, protocol: r.protocol, grouped: false };
  }

  /** Sinalização automática (RF-155): cria denúncia de sistema. */
  function systemFlag(targetId, category, text, extra = {}) {
    const exists = Object.values(D().reports).find((r) => r.system && r.targetId === targetId && r.status === 'open' && r.category === category);
    if (exists) return;
    const r = {
      id: uid(), protocol: `AUTO-${Date.now().toString(36).toUpperCase()}`, targetId, category, reporterIds: [],
      descriptions: [{ by: 'sistema', text, at: now() }], tableId: null, matchId: extra.matchId || null,
      context: extra.context || {}, status: 'open', createdAt: now(), resolution: null, system: true,
    };
    D().reports[r.id] = r;
    store.save();
  }

  function severity(r) {
    return REPORT_CATEGORIES[r.category].severity * 10 + Math.min(r.reporterIds.length, 5) + (r.status === 'appeal' ? 20 : 0);
  }

  function listReports({ status = 'open', category } = {}) {
    return Object.values(D().reports)
      .filter((r) => (status === 'all' || r.status === status || (status === 'open' && r.status === 'appeal')) && (!category || r.category === category))
      .map((r) => ({
        id: r.id, protocol: r.protocol, category: r.category, categoryLabel: REPORT_CATEGORIES[r.category].label,
        target: ctx.auth.publicUser(D().users[r.targetId]), reporters: r.reporterIds.length, status: r.status,
        createdAt: r.createdAt, severity: severity(r), system: r.system,
      }))
      .sort((a, b) => b.severity - a.severity || a.createdAt - b.createdAt);
  }

  function getReport(mod, id) {
    const r = D().reports[id];
    if (!r) throw notFound('Denúncia não encontrada.');
    const target = D().users[r.targetId];
    const history = {
      sanctions: Object.values(D().sanctions).filter((s) => s.userId === r.targetId),
      reports: Object.values(D().reports).filter((x) => x.targetId === r.targetId && x.id !== r.id)
        .map(({ id: rid, protocol, category, status, createdAt }) => ({ id: rid, protocol, category, status, createdAt })),
    };
    return {
      ...r,
      categoryLabel: REPORT_CATEGORIES[r.category].label,
      target: { ...ctx.auth.publicUser(target), stats: target?.stats },
      reporters: r.reporterIds.map((uidr) => ctx.auth.publicUser(D().users[uidr])),
      history,
      conflict: involves(r, mod.id),
    };
  }

  const involves = (r, userId) => r.targetId === userId || r.reporterIds.includes(userId);

  function applySanction(mod, userId, { type, reason, hours }, reportId = null) {
    if (!['warn', 'mute', 'suspend', 'ban'].includes(type)) throw bad('Sanção inválida.');
    if (!reason || String(reason).trim().length < 3) throw bad('Informe o motivo.');
    const user = D().users[userId];
    if (!user) throw notFound();
    if (user.role === 'admin' && mod.role !== 'admin') throw forbidden('Moderadores não podem sancionar administradores.');
    const h = Number(hours);
    const until = type === 'ban' || type === 'warn' ? null : now() + Math.max(1, Number.isFinite(h) ? h : 24) * 3600000;
    const s = {
      id: uid(), userId, type, reason: String(reason).slice(0, 500), until, createdAt: now(), moderatorId: mod.id,
      reportId, revoked: false, appeal: null,
    };
    if (type === 'warn') s.until = now() + 90 * 86400000; // advertência fica ativa 90 dias para fins de reincidência
    D().sanctions[s.id] = s;
    store.audit({ actor: mod.id, actorRole: mod.role, action: `sanction.${type}`, target: userId, sanctionId: s.id, reportId, reason: s.reason, until }); // RNF-033
    if (type === 'ban') {
      if (user.email) D().bannedEmails.push(sha256(user.email)); // RN-137
      ctx.auth.logoutAll(userId);
    }
    if (type === 'suspend' || type === 'ban') ctx.tables.forceLeave(userId, type === 'ban' ? 'banimento' : 'suspensão');
    store.save();
    const untilTxt = s.until && type !== 'warn' ? ` até ${new Date(s.until).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : '';
    ctx.social.notify(userId, { type: 'sanction', text: `${ACTION_LABEL[type]}${untilTxt}. Motivo: ${s.reason}. Você pode contestar no seu perfil.`, data: { sanctionId: s.id } });
    if (user.email) ctx.mail(user.email, `${ACTION_LABEL[type]} aplicada — Truco Paulista`, `Motivo: ${s.reason}${untilTxt}.\nVocê pode contestar a decisão pela plataforma.`);
    ctx.hub?.refreshUser(userId);
    return s;
  }

  function resolve(mod, id, { action, reason, hours }) {
    const r = D().reports[id];
    if (!r) throw notFound('Denúncia não encontrada.');
    if (involves(r, mod.id)) throw forbidden('Conflito de interesse: esta denúncia envolve você.'); // UC-25 E1
    if (!['open', 'appeal'].includes(r.status)) throw bad('Esta denúncia já foi resolvida.');
    if (!ACTIONS.includes(action)) throw bad('Ação inválida.');
    if (r.status === 'appeal') return resolveAppeal(mod, r, action, reason);
    let sanction = null;
    if (action !== 'archive') sanction = applySanction(mod, r.targetId, { type: action, reason, hours }, r.id);
    else store.audit({ actor: mod.id, actorRole: mod.role, action: 'report.archive', target: r.targetId, reportId: r.id, reason: reason || '' });
    r.status = 'resolved';
    r.resolution = { action, reason: reason || '', by: mod.id, at: now(), sanctionId: sanction?.id || null };
    store.save();
    for (const rep of r.reporterIds) {
      ctx.social.notify(rep, { type: 'report', text: `Sua denúncia ${r.protocol} foi analisada. Obrigado por ajudar a manter a mesa limpa.` });
    }
    return r;
  }

  /** Contestação (RN-136, UC-25 A1): reabre para um segundo moderador. */
  function appeal(user, sanctionId, text) {
    const s = D().sanctions[sanctionId];
    if (!s || s.userId !== user.id) throw notFound('Sanção não encontrada.');
    if (s.appeal) throw bad('Esta sanção já foi contestada.');
    if (!text || String(text).trim().length < 10) throw bad('Explique a contestação (mínimo 10 caracteres).');
    s.appeal = { text: String(text).slice(0, 2000), at: now(), status: 'pending' };
    let r = s.reportId && D().reports[s.reportId];
    if (!r) {
      r = { id: uid(), protocol: `CT-${Date.now().toString(36).toUpperCase()}`, targetId: user.id, category: 'outro', reporterIds: [], descriptions: [], tableId: null, matchId: null, context: {}, createdAt: now(), system: true };
      D().reports[r.id] = r;
    }
    r.status = 'appeal';
    r.appealOf = s.id;
    r.excludeModerator = s.moderatorId;
    r.descriptions.push({ by: user.id, text: `CONTESTAÇÃO: ${s.appeal.text}`, at: now() });
    store.audit({ actor: user.id, action: 'sanction.appeal', target: user.id, sanctionId: s.id });
    store.save();
    ctx.hub?.notifyRole('moderator', { kind: 'reports_changed' });
    return s;
  }

  function resolveAppeal(mod, r, action, reason) {
    const s = D().sanctions[r.appealOf];
    if (r.excludeModerator === mod.id && mod.role !== 'admin') throw forbidden('A contestação deve ser analisada por outro moderador.');
    const revoke = action === 'archive';
    s.appeal.status = revoke ? 'accepted' : 'rejected';
    s.appeal.decidedBy = mod.id;
    if (revoke) s.revoked = true;
    r.status = 'resolved';
    r.resolution = { action: revoke ? 'appeal_accepted' : 'appeal_rejected', reason: reason || '', by: mod.id, at: now() };
    store.audit({ actor: mod.id, actorRole: mod.role, action: revoke ? 'appeal.accept' : 'appeal.reject', target: s.userId, sanctionId: s.id, reason: reason || '' });
    if (revoke && s.type === 'ban') {
      const u = D().users[s.userId];
      if (u?.email) D().bannedEmails = D().bannedEmails.filter((h) => h !== sha256(u.email));
    }
    store.save();
    ctx.social.notify(s.userId, { type: 'sanction', text: revoke ? 'Sua contestação foi aceita e a sanção foi revogada.' : 'Sua contestação foi analisada e a sanção foi mantida.' });
    ctx.hub?.refreshUser(s.userId);
    return r;
  }

  /** Ação em lote (UC-25 A2). */
  function bulkSanction(mod, userIds, opts) {
    return userIds.map((id) => applySanction(mod, id, opts));
  }

  return {
    activeSanctions, activeSanctionsPublic, createReport, systemFlag, listReports, getReport, resolve, appeal,
    applySanction, bulkSanction,
  };
}
