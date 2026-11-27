// Partida rápida ranqueada (RN-114 a RN-117, RF-040 a RF-045, UC-11).
import { uid, now } from './lib/util.js';
import { bad, forbidden, notFound } from './lib/http.js';

export function makeMatchmaking(ctx) {
  const { store } = ctx;
  const queue = new Map(); // entryId → { id, userIds, rating, joinedAt, priority }
  const userEntry = new Map(); // userId → entryId
  const parties = new Map(); // convite de dupla: inviteeId → { from, at }
  const proposals = new Map(); // id → { entries, teams, accepted:Set, deadline, timer }
  const userProposal = new Map();
  const penalties = new Map(); // userId → { count, until }
  const recentWaits = [];

  const users = () => store.d.users;

  function eligible(user) {
    if (!user.emailVerified) throw forbidden('Confirme seu e-mail para jogar partidas ranqueadas.');
    if (ctx.mod.activeSanctions(user.id).suspend) throw forbidden('Sua conta está suspensa.');
    if (ctx.tables.activeMatchFor(user.id)) throw bad('Você já está em uma partida.', 'in_match');
    if (userEntry.has(user.id) || userProposal.has(user.id)) throw bad('Você já está na fila.');
    const p = penalties.get(user.id);
    if (p && p.until > now()) throw forbidden(`Você ignorou confirmações recentes. Aguarde ${Math.ceil((p.until - now()) / 60000)} min para voltar à fila.`); // RF-045
  }

  function enqueue(userIds, { joinedAt = now(), priority = false } = {}) {
    for (const id of userIds) {
      const t = ctx.tables.tableOfUser(id);
      if (t && !t.active) ctx.tables.leave(users()[id], null, t.id);
    }
    const rating = userIds.reduce((a, id) => a + users()[id].rating, 0) / userIds.length;
    const e = { id: uid(), userIds, rating, joinedAt, priority };
    queue.set(e.id, e);
    for (const id of userIds) userEntry.set(id, e.id);
    for (const id of userIds) sendStatus(id);
    return e;
  }

  function join(user, { partnerId } = {}) {
    eligible(user);
    if (partnerId) { // RF-041: fila em dupla — convida o amigo
      const partner = users()[partnerId];
      if (!partner || !ctx.social.areFriends(user.id, partnerId)) throw bad('Você só pode entrar em dupla com um amigo.');
      if (ctx.hub.presence(partnerId) !== 'online') throw bad('Seu amigo precisa estar online e fora de partida.');
      parties.set(partnerId, { from: user.id, at: now() });
      ctx.social.notify(partnerId, { type: 'duo_invite', text: `${user.nickname} chamou você para a fila ranqueada em dupla.`, data: { from: user.id } });
      ctx.hub.sendToUser(user.id, { t: 'queue', status: 'waiting_partner', partner: partner.nickname });
      return { status: 'waiting_partner' };
    }
    enqueue([user.id]);
    return { status: 'queued' };
  }

  function acceptDuo(user, fromId) {
    const inv = parties.get(user.id);
    if (!inv || inv.from !== fromId || now() - inv.at > 120000) throw notFound('Convite expirado.');
    parties.delete(user.id);
    const from = users()[fromId];
    eligible(user);
    eligible(from);
    enqueue([fromId, user.id]);
    return { status: 'queued' };
  }

  function leave(user) {
    const eid = userEntry.get(user.id);
    if (eid) {
      const e = queue.get(eid);
      queue.delete(eid);
      for (const id of e.userIds) { userEntry.delete(id); ctx.hub.sendToUser(id, { t: 'queue', status: 'idle' }); }
      if (e.userIds.length > 1) for (const id of e.userIds) if (id !== user.id) ctx.social.notify(id, { type: 'queue', text: `${user.nickname} saiu da fila em dupla.` });
    }
    for (const [inv, p] of parties) if (p.from === user.id) parties.delete(inv);
    ctx.hub.sendToUser(user.id, { t: 'queue', status: 'idle' });
  }

  function estimateSeconds() {
    if (!recentWaits.length) return 30;
    return Math.round(recentWaits.reduce((a, b) => a + b, 0) / recentWaits.length / 1000);
  }

  function sendStatus(userId) {
    const eid = userEntry.get(userId);
    if (!eid) return;
    const e = queue.get(eid);
    ctx.hub.sendToUser(userId, { t: 'queue', status: 'queued', since: e.joinedAt, estimate: estimateSeconds(), size: [...queue.values()].reduce((a, x) => a + x.userIds.length, 0), duo: e.userIds.length > 1 });
  }

  /** Faixa de rating amplia com o tempo de espera (RN-115). */
  const band = (e) => Math.min(1500, 100 + Math.floor((now() - e.joinedAt) / 5000) * 25);

  function combos(anchor, candidates) {
    const need = 4 - anchor.userIds.length;
    const solos = candidates.filter((c) => c.userIds.length === 1);
    const duos = candidates.filter((c) => c.userIds.length === 2);
    const out = [];
    if (need === 2) {
      for (const d of duos) out.push([anchor, d]);
      for (let i = 0; i < solos.length; i++) for (let j = i + 1; j < solos.length; j++) out.push([anchor, solos[i], solos[j]]);
    } else {
      for (const d of duos) for (const s of solos) out.push([anchor, d, s]);
      for (let i = 0; i < solos.length; i++) for (let j = i + 1; j < solos.length; j++) for (let k = j + 1; k < solos.length; k++) out.push([anchor, solos[i], solos[j], solos[k]]);
    }
    return out.slice(0, 2000);
  }

  /** Forma as duplas minimizando a diferença média de rating (RN-117). */
  function makeTeams(group) {
    const r = (id) => users()[id].rating;
    const duos = group.filter((e) => e.userIds.length === 2).map((e) => e.userIds);
    const solos = group.filter((e) => e.userIds.length === 1).map((e) => e.userIds[0]);
    if (duos.length === 2) return duos;
    if (duos.length === 1) return [duos[0], solos];
    const [a, b, c, d] = [...solos].sort((x, y) => r(y) - r(x));
    return [[a, d], [b, c]];
  }

  function tick() {
    const entries = [...queue.values()].sort((a, b) => (b.priority - a.priority) || a.joinedAt - b.joinedAt);
    const used = new Set();
    for (const anchor of entries) {
      if (used.has(anchor.id)) continue;
      const cands = entries.filter((e) => e !== anchor && !used.has(e.id) && Math.abs(e.rating - anchor.rating) <= Math.max(band(anchor), band(e)));
      let best = null; let bestSpread = Infinity;
      for (const g of combos(anchor, cands)) {
        const rs = g.map((e) => e.rating);
        const spread = Math.max(...rs) - Math.min(...rs);
        if (spread < bestSpread) { best = g; bestSpread = spread; }
      }
      if (!best) continue;
      for (const e of best) used.add(e.id);
      propose(best);
    }
    for (const e of queue.values()) for (const id of e.userIds) sendStatus(id);
  }

  function propose(group) {
    for (const e of group) { queue.delete(e.id); for (const id of e.userIds) userEntry.delete(id); }
    const teams = makeTeams(group);
    const secs = ctx.settings.get().confirmSeconds;
    const p = { id: uid(), group, teams, accepted: new Set(), deadline: now() + secs * 1000 };
    p.timer = setTimeout(() => expire(p), secs * 1000);
    proposals.set(p.id, p);
    for (const id of teams.flat()) {
      userProposal.set(id, p.id);
      ctx.hub.sendToUser(id, { t: 'match_found', proposalId: p.id, deadline: p.deadline, serverNow: now() }); // RN-116
    }
  }

  function respond(user, accept) {
    const pid = userProposal.get(user.id);
    const p = pid && proposals.get(pid);
    if (!p) throw notFound('Nenhuma partida aguardando confirmação.');
    if (!accept) return expire(p, user.id);
    p.accepted.add(user.id);
    for (const id of p.teams.flat()) ctx.hub.sendToUser(id, { t: 'match_confirm', accepted: p.accepted.size });
    if (p.accepted.size === 4) {
      clearTimeout(p.timer);
      proposals.delete(p.id);
      for (const id of p.teams.flat()) userProposal.delete(id);
      for (const e of p.group) { recentWaits.push(now() - e.joinedAt); if (recentWaits.length > 20) recentWaits.shift(); }
      const t = ctx.tables.createMatchmade(p.teams);
      for (const id of p.teams.flat()) ctx.hub.sendToUser(id, { t: 'match_ready', tableId: t.id });
    }
    return { ok: true };
  }

  /** Quem não confirma é removido; os demais voltam à fila com prioridade (UC-11 E1). */
  function expire(p, declinedBy = null) {
    clearTimeout(p.timer);
    proposals.delete(p.id);
    for (const id of p.teams.flat()) userProposal.delete(id);
    for (const e of p.group) {
      const ok = e.userIds.every((id) => p.accepted.has(id) && id !== declinedBy);
      if (ok) enqueue(e.userIds, { joinedAt: e.joinedAt, priority: true });
      else {
        for (const id of e.userIds) {
          ctx.hub.sendToUser(id, { t: 'queue', status: 'idle', reason: 'Partida não confirmada.' });
          if (!p.accepted.has(id) || id === declinedBy) {
            const pen = penalties.get(id) || { count: 0, until: 0 };
            pen.count += 1;
            pen.until = pen.count >= 2 ? now() + Math.min(15, 2 ** (pen.count - 2)) * 60000 : 0;
            penalties.set(id, pen);
          }
        }
      }
    }
    return { ok: true };
  }

  function status(userId) {
    if (userProposal.has(userId)) { const p = proposals.get(userProposal.get(userId)); return { status: 'found', deadline: p.deadline, accepted: p.accepted.has(userId) }; }
    const eid = userEntry.get(userId);
    if (eid) { const e = queue.get(eid); return { status: 'queued', since: e.joinedAt, estimate: estimateSeconds(), duo: e.userIds.length > 1 }; }
    return { status: 'idle' };
  }

  function onUserOffline(userId) {
    const u = users()[userId];
    if (u && userEntry.has(userId)) leave(u);
  }

  const metrics = () => ({ queued: [...queue.values()].reduce((a, e) => a + e.userIds.length, 0), avgWaitSeconds: estimateSeconds() });

  setInterval(tick, 1000).unref();
  return { join, acceptDuo, leave, respond, status, onUserOffline, metrics, tick };
}
