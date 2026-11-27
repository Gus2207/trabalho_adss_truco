// Administração: métricas, papéis, parâmetros globais, mesas, comunicados e temporadas (UC-26, RF-160 a RF-164).
import { h, mount, toast, confirmDialog, modal, navigate } from '../ui.js';
import { get, post, put } from '../api.js';
import { state } from '../state.js';

const LABELS = {
  turnSeconds: 'Tempo padrão por jogada (s)', responseSeconds: 'Tempo para responder truco (s)', onzeSeconds: 'Tempo da mão de onze (s)',
  reconnectSeconds: 'Janela de reconexão (s)', abandonSeconds: 'Abandono após (s)', maxConsecutiveTimeouts: 'Timeouts seguidos até ausência',
  confirmSeconds: 'Confirmação do matchmaking (s)', rematchSeconds: 'Janela de revanche (s)', idleTableMinutes: 'Mesa ociosa encerra após (min)',
  startCountdownSeconds: 'Contagem de início (s)', nextHandDelayMs: 'Pausa entre mãos (ms)', kFactor: 'K do Elo', kProvisional: 'K provisório',
  provisionalGames: 'Partidas provisórias', initialRating: 'Rating inicial', abandonPenalty: 'Penalidade por abandono', chatMaxMessages: 'Chat: máx. mensagens',
  chatWindowSeconds: 'Chat: janela (s)', maxSpectators: 'Máx. espectadores por mesa', chatRequiresVerified: 'Chat livre só para contas verificadas', forbiddenTerms: 'Termos proibidos (um por linha)',
};

export function adminView(root) {
  if (state.me?.role !== 'admin') { toast('Acesso restrito.', 'error'); navigate('/'); return undefined; }
  const metricsBox = h('div.stat-grid');
  const usersBox = h('div');
  const settingsBox = h('div');
  const tablesBox = h('div');

  async function loadMetrics() {
    const m = await get('/api/admin/metrics');
    const items = [['Usuários online', m.onlineUsers], ['Conexões', m.connections], ['Mesas ativas', m.tables], ['Em jogo', m.playing], ['Na fila', m.queued],
      ['Espera média (s)', m.avgWaitSeconds], ['Partidas/hora', m.matchesLastHour], ['Partidas no total', m.matchesTotal], ['Taxa de abandono', `${m.abandonRate}%`],
      ['Contas ativas', m.users], ['Denúncias abertas', m.openReports], ['Memória (MB)', m.memoryMb]];
    mount(metricsBox, items.map(([l, v]) => h('div.stat', h('span.label', l), h('strong', v))));
  }
  async function loadUsers(q = '') {
    const { users } = await get(`/api/admin/users?q=${encodeURIComponent(q)}`);
    mount(usersBox, h('table.data.small', h('thead', h('tr', h('th', 'Apelido'), h('th.hide-sm', 'E-mail'), h('th', 'Papel'), h('th.hide-sm', 'Situação'))),
      h('tbody', users.map((u) => h('tr',
        h('td', h('a', { href: `#/perfil/${u.id}` }, u.avatar, ' ', u.nickname)),
        h('td.hide-sm', u.email, u.emailVerified ? '' : ' ⚠'),
        h('td', h('select', { 'aria-label': `Papel de ${u.nickname}`, onchange: (e) => post(`/api/admin/users/${u.id}/role`, { role: e.target.value }).then(() => toast('Papel atualizado.', 'ok')).catch((err) => toast(err.message, 'error')) },
          [['player', 'Jogador'], ['moderator', 'Moderador'], ['admin', 'Administrador']].map(([v, t]) => h('option', { value: v, selected: u.role === v }, t)))),
        h('td.hide-sm', u.sanctions.map((s) => s.label).join(', ') || 'ok'))))));
  }
  async function loadSettings() {
    const s = await get('/api/admin/settings');
    const form = h('form.settings-grid', { onsubmit: async (e) => {
      e.preventDefault();
      const out = {};
      for (const el of form.elements) {
        if (!el.name) continue;
        out[el.name] = el.type === 'checkbox' ? el.checked : el.tagName === 'TEXTAREA' ? el.value.split('\n') : Number(el.value);
      }
      try { await put('/api/admin/settings', out); toast('Parâmetros salvos.', 'ok'); } catch (err) { toast(err.message, 'error'); }
    } },
    Object.entries(s).map(([k, v]) => h('label.field', h('span.label', LABELS[k] || k),
      Array.isArray(v) ? h('textarea', { name: k, rows: 6 }, v.join('\n')) : typeof v === 'boolean' ? h('input', { type: 'checkbox', name: k, checked: v }) : h('input', { type: 'number', name: k, value: v }))),
    h('button.btn.primary', { type: 'submit' }, 'Salvar parâmetros'));
    mount(settingsBox, form);
  }
  async function loadTables() {
    const { tables } = await get('/api/admin/tables');
    mount(tablesBox, tables.length ? h('table.data.small', h('thead', h('tr', h('th', 'Mesa'), h('th', 'Status'), h('th', 'Jogadores'), h('th', ''))),
      h('tbody', tables.map((t) => h('tr', h('td', t.name, h('small.muted', ` ${t.code}`)), h('td', t.status), h('td', t.seats.filter(Boolean).map((s) => s.nickname).join(', ')),
        h('td', h('button.btn.small.danger', { onclick: () => closeTable(t) }, 'Encerrar'))))))
      : h('p.muted', 'Nenhuma mesa ativa.'));
  }
  function closeTable(t) {
    const doClose = (treatment) => post(`/api/admin/tables/${t.id}/close`, { treatment }).then(() => { toast('Mesa encerrada.', 'ok'); loadTables(); }).catch((e) => toast(e.message, 'error'));
    modal('Encerrar mesa', h('p', `Encerrar "${t.name}"? "Anular" não altera ratings; "Vitória de quem lidera" aplica o resultado à dupla com mais pontos.`), {
      actions: [{ label: 'Cancelar' }, { label: 'Anular partida', kind: 'danger', onClick: () => doClose('void') }, { label: 'Vitória de quem lidera', kind: 'primary', onClick: () => doClose('leader') }],
    });
  }

  const announce = h('textarea', { rows: 2, maxlength: 300, placeholder: 'Ex.: Manutenção programada amanhã às 4h (horário de Brasília).' });
  const search = h('input', { type: 'search', placeholder: 'Buscar por apelido ou e-mail', oninput: (e) => loadUsers(e.target.value) });

  mount(root, h('section.page.admin',
    h('h1', 'Administração'),
    h('div.card', h('div.row-between', h('h2', 'Métricas'), h('button.btn.small', { onclick: loadMetrics }, 'Atualizar')), metricsBox),
    h('div.grid2',
      h('div.card', h('h2', 'Comunicado para todos'), announce, h('button.btn.primary', { onclick: () => post('/api/admin/announce', { text: announce.value }).then(() => { toast('Comunicado publicado.', 'ok'); announce.value = ''; }).catch((e) => toast(e.message, 'error')) }, 'Publicar')),
      h('div.card', h('h2', 'Temporada'), h('p.muted', 'Encerrar arquiva o ranking atual e aplica soft reset (rating aproxima-se de 1000).'),
        h('button.btn.danger', { onclick: async () => { if (await confirmDialog('Encerrar temporada', 'Arquivar o ranking e aplicar soft reset em todos os ratings?', { ok: 'Encerrar', danger: true })) post('/api/admin/season/end').then((r) => toast(`${r.newSeason.name} iniciada.`, 'ok')).catch((e) => toast(e.message, 'error')); } }, 'Encerrar temporada'))),
    h('div.card', h('h2', 'Usuários e papéis'), search, usersBox),
    h('div.card', h('div.row-between', h('h2', 'Mesas ativas'), h('button.btn.small', { onclick: loadTables }, 'Atualizar')), tablesBox),
    h('div.card', h('h2', 'Parâmetros globais'), settingsBox)));
  Promise.all([loadMetrics(), loadUsers(), loadSettings(), loadTables()]).catch((e) => toast(e.message, 'error'));
  const t = setInterval(() => loadMetrics().catch(() => {}), 10000);
  return () => clearInterval(t);
}
