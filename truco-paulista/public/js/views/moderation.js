// Fila de denúncias, contexto, sanções e log imutável (UC-25, RF-150 a RF-154).
import { h, mount, toast, fmtDate, field, navigate } from '../ui.js';
import { get, post } from '../api.js';
import { state } from '../state.js';
import { cardLabel } from '../cards.js';

const ACTIONS = [['archive', 'Arquivar (sem sanção)'], ['warn', 'Advertência'], ['mute', 'Silenciar'], ['suspend', 'Suspender'], ['ban', 'Banir']];

function guard() {
  if (!state.me || !['moderator', 'admin'].includes(state.me.role)) { navigate('/'); toast('Acesso restrito à moderação.', 'error'); return false; }
  return true;
}

export function moderationView(root) {
  if (!guard()) return undefined;
  let status = 'open';
  let category = '';
  const body = h('div');
  const auditBox = h('div');
  async function load() {
    const { reports } = await get(`/api/mod/reports?status=${status}${category ? `&category=${category}` : ''}`);
    mount(body, reports.length ? h('table.data', h('thead', h('tr', h('th', 'Protocolo'), h('th', 'Categoria'), h('th', 'Denunciado'), h('th.hide-sm', 'Denúncias'), h('th', 'Status'), h('th.hide-sm', 'Data'))),
      h('tbody', reports.map((r) => h('tr.clickable', { onclick: () => navigate(`/moderacao/${r.id}`) },
        h('td', h('a', { href: `#/moderacao/${r.id}` }, r.protocol), r.system ? h('small.tag', 'auto') : null),
        h('td', h(`span.sev.s${Math.floor(r.severity / 10)}`, r.categoryLabel)),
        h('td', r.target?.nickname), h('td.hide-sm', r.reporters), h('td', r.status === 'appeal' ? 'Contestação' : r.status === 'open' ? 'Aberta' : 'Resolvida'), h('td.hide-sm', fmtDate(r.createdAt))))))
      : h('p.muted', 'Nenhuma denúncia nesta fila. 🎉'));
  }
  async function loadAudit() {
    const { entries, valid } = await get('/api/mod/audit');
    mount(auditBox, h('p', valid ? '✅ Cadeia de hashes íntegra' : '⚠ Cadeia de hashes inválida — possível adulteração do log!'),
      h('table.data.small', h('thead', h('tr', h('th', 'Data'), h('th', 'Ação'), h('th', 'Autor'), h('th', 'Alvo'), h('th', 'Detalhe'))),
        h('tbody', entries.slice(0, 100).map((e) => h('tr', h('td', fmtDate(e.at)), h('td', e.action), h('td', short(e.actor)), h('td', short(e.target)), h('td', e.reason || e.treatment || e.changed?.join(', ') || ''))))));
  }
  const filters = h('div.filters',
    h('select', { 'aria-label': 'Status', onchange: (e) => { status = e.target.value; load(); } }, [['open', 'Abertas e contestações'], ['resolved', 'Resolvidas'], ['all', 'Todas']].map(([v, t]) => h('option', { value: v }, t))),
    h('select', { 'aria-label': 'Categoria', onchange: (e) => { category = e.target.value; load(); } }, h('option', { value: '' }, 'Todas as categorias'), Object.entries(state.config?.reportCategories || {}).map(([k, v]) => h('option', { value: k }, v))));
  mount(root, h('section.page', h('h1', 'Moderação'), filters, body, h('details.card', { ontoggle: (e) => e.target.open && loadAudit() }, h('summary', h('strong', 'Log imutável de ações')), auditBox)));
  load().catch((e) => toast(e.message, 'error'));
  const onEv = () => load().catch(() => {});
  window.addEventListener('role-event', onEv);
  return () => window.removeEventListener('role-event', onEv);
}

const short = (id) => (id ? String(id).slice(0, 8) : '—');

export async function reportView(root, id) {
  if (!guard()) return;
  let r;
  try { r = await get(`/api/mod/reports/${id}`); } catch (e) { mount(root, h('section.page', h('p', e.message))); return; }
  const actionSel = h('select', { name: 'action' }, ACTIONS.map(([v, t]) => h('option', { value: v }, r.status === 'appeal' ? (v === 'archive' ? 'Aceitar contestação (revogar)' : t === 'Advertência' ? 'Manter sanção' : t) : t)));
  const hours = h('input', { name: 'hours', type: 'number', min: 1, value: 24 });
  const reason = h('textarea', { name: 'reason', rows: 2, placeholder: 'Motivo (visível ao usuário)' });
  const form = h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    try {
      await post(`/api/mod/reports/${id}/resolve`, { action: actionSel.value, hours: Number(hours.value), reason: reason.value });
      toast('Decisão registrada.', 'ok');
      navigate('/moderacao');
    } catch (err) { toast(err.message, 'error'); }
  } }, field('Decisão', actionSel), field('Duração (horas, para silenciar/suspender)', hours), field('Motivo', reason), h('button.btn.primary', { type: 'submit', disabled: r.conflict || r.status === 'resolved' }, 'Registrar decisão'),
  r.conflict ? h('p.field-error', 'Conflito de interesse: esta denúncia envolve você.') : null);

  const ctx = r.context || {};
  mount(root, h('section.page.report',
    h('a', { href: '#/moderacao' }, '← Voltar à fila'),
    h('h1', `${r.protocol} · ${r.categoryLabel}`),
    h('p.muted', `Aberta em ${fmtDate(r.createdAt)} · ${r.reporterIds.length} denunciante(s) · status: ${r.status}`),
    h('div.grid2',
      h('div.card', h('h2', 'Denunciado'), h('p', h('span.avatar', r.target.avatar), ' ', h('a', { href: `#/perfil/${r.target.id}`, target: '_blank' }, r.target.nickname), ` · ${r.target.rating} pts`),
        h('p.small.muted', `Partidas: ${r.target.stats?.games || 0} · abandonos: ${r.target.stats?.abandons || 0}`),
        h('h3', 'Histórico'), h('ul.plain.small',
          r.history.sanctions.map((s) => h('li', `${fmtDate(s.createdAt)} — ${s.type}${s.revoked ? ' (revogada)' : ''}: ${s.reason}`)),
          r.history.reports.map((x) => h('li.muted', `${fmtDate(x.createdAt)} — denúncia ${x.protocol} (${x.category}, ${x.status})`)),
          !r.history.sanctions.length && !r.history.reports.length ? h('li.muted', 'Sem histórico.') : null)),
      h('div.card', h('h2', 'Decisão'), r.resolution ? h('p', `Resolvida: ${r.resolution.action} — ${r.resolution.reason || ''}`) : form)),
    h('div.card', h('h2', 'Relatos'), h('ul.plain', r.descriptions.map((d) => h('li', h('small.muted', fmtDate(d.at)), ' ', d.text || '(sem descrição)')))),
    h('div.grid2',
      h('div.card', h('h2', 'Chat recente'), ctx.chat?.length ? h('ol.chat-log', ctx.chat.map((m) => h(`li${m.userId === r.targetId ? '.hl' : ''}`, m.system ? h('em', m.text) : [h('strong', m.nickname), ': ', m.text]))) : h('p.muted', 'Sem mensagens.')),
      h('div.card', h('h2', 'Eventos da partida'), ctx.matchId ? h('p', h('a', { href: `#/replay/${ctx.matchId}`, target: '_blank' }, '▶ Abrir replay completo')) : null,
        ctx.actions?.length ? h('ol.chat-log.small', ctx.actions.slice(-40).map((a) => h('li', `${new Date(a.at).toLocaleTimeString('pt-BR')} · assento ${a.seat ?? '—'} · ${a.type}${a.answer ? `:${a.answer}` : ''}${a.vote ? `:${a.vote}` : ''}${a.auto ? ' (auto)' : ''}${a.bot ? ' (bot)' : ''}`))) : h('p.muted', 'Sem eventos.')))));
  void cardLabel;
}
