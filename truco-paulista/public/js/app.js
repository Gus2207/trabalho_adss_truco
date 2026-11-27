// Inicialização da SPA: roteador por hash, cabeçalho, avisos globais, fila e notificações.
import { h, mount, toast, modal, fmtAgo, fmtSecs, navigate } from './ui.js';
import { get, post } from './api.js';
import { socket } from './socket.js';
import { state, set, subscribe, applyPrefsToBody } from './state.js';
import { play } from './sound.js';
import { lobbyView } from './views/lobby.js';
import { loginView, registerView, forgotView, resetView, noticeView } from './views/auth.js';
import { tableView } from './views/table.js';
import { rankingView } from './views/ranking.js';
import { profileView, myProfileView } from './views/profile.js';
import { historyView, replayView } from './views/history.js';
import { friendsView, notificationsView, openNotification } from './views/social.js';
import { moderationView, reportView } from './views/moderation.js';
import { adminView } from './views/admin.js';
import { rulesView, conductView, termsView, privacyView, helpView } from './views/rules.js';

const ROUTES = [
  [/^\/?$/, lobbyView, 'lobby'],
  [/^\/entrar$/, loginView], [/^\/cadastro$/, registerView], [/^\/esqueci$/, forgotView],
  [/^\/redefinir-senha$/, resetView], [/^\/aviso$/, noticeView],
  [/^\/mesa\/([\w-]+)$/, (root, [id], q) => tableView(root, { id }, q), 'mesa'],
  [/^\/m\/(\w+)$/, (root, [code], q) => tableView(root, { code }, q), 'mesa'],
  [/^\/ranking$/, rankingView, 'ranking'],
  [/^\/perfil$/, myProfileView], [/^\/perfil\/([\w-]+)$/, (root, [id]) => profileView(root, id)],
  [/^\/historico$/, historyView], [/^\/replay\/([\w-]+)$/, (root, [id]) => replayView(root, id)],
  [/^\/amigos$/, friendsView], [/^\/notificacoes$/, notificationsView],
  [/^\/moderacao$/, moderationView], [/^\/moderacao\/([\w-]+)$/, (root, [id]) => reportView(root, id)],
  [/^\/admin$/, adminView],
  [/^\/regras$/, rulesView, 'regras'], [/^\/conduta$/, conductView], [/^\/termos$/, termsView], [/^\/privacidade$/, privacyView], [/^\/ajuda$/, helpView],
];

let cleanup = null;

export { navigate };

function route() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  const query = new URLSearchParams(qs || '');
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  const app = document.getElementById('app');
  app.className = '';
  for (const [re, view, nav] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === nav));
    mount(app);
    cleanup = view(app, m.slice(1), query) || null;
    app.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    renderBanners();
    return;
  }
  mount(app, h('section.page', h('h1', 'Página não encontrada'), h('p', h('a', { href: '#/' }, 'Voltar ao lobby'))));
}

// ---------------------------------------------------------------------------
// Cabeçalho e avisos
// ---------------------------------------------------------------------------
function renderUserArea() {
  const area = document.getElementById('user-area');
  const me = state.me;
  if (!me) {
    mount(area, h('a.btn.small.ghost', { href: '#/entrar' }, 'Entrar'), h('a.btn.small.primary', { href: '#/cadastro' }, 'Criar conta'));
    return;
  }
  const unread = state.notifications.filter((n) => !n.read).length;
  const bell = h('button.icon-btn.bell', { 'aria-label': `Notificações${unread ? ` (${unread} novas)` : ''}`, onclick: toggleNotifPanel },
    '🔔', unread ? h('span.badge', unread > 9 ? '9+' : unread) : null);
  const menu = h('details.user-menu',
    h('summary', { 'aria-label': 'Menu do usuário' }, h('span.avatar', me.avatar), h('span.nick', me.nickname), h('span.rating', me.rating)),
    h('nav.dropdown',
      h('a', { href: '#/perfil' }, 'Meu perfil'),
      h('a', { href: '#/amigos' }, 'Amigos'),
      h('a', { href: '#/historico' }, 'Histórico e replays'),
      h('a', { href: '#/notificacoes' }, 'Notificações'),
      ['moderator', 'admin'].includes(me.role) ? h('a', { href: '#/moderacao' }, 'Moderação') : null,
      me.role === 'admin' ? h('a', { href: '#/admin' }, 'Administração') : null,
      h('a', { href: '#/ajuda' }, 'Ajuda'),
      h('button.linklike', { onclick: logout }, 'Sair')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a,button')) menu.open = false; });
  const conn = h(`span.conn-dot.${state.connection}`, { title: state.connection === 'open' ? `Conectado${state.latency ? ` · ${state.latency} ms` : ''}` : 'Reconectando…', 'aria-label': state.connection === 'open' ? 'Conectado' : 'Reconectando' });
  mount(area, conn, bell, menu);
}

let notifPanel = null;
function toggleNotifPanel() {
  if (notifPanel) { notifPanel.remove(); notifPanel = null; return; }
  const list = state.notifications.slice(0, 8);
  notifPanel = h('div.notif-panel', { role: 'dialog', 'aria-label': 'Notificações' },
    h('div.notif-head', h('strong', 'Notificações'), h('a', { href: '#/notificacoes', onclick: () => toggleNotifPanel() }, 'Ver todas')),
    list.length ? list.map((n) => h(`button.notif${n.read ? '' : '.unread'}`, { onclick: () => { toggleNotifPanel(); openNotification(n); } },
      h('span', n.text), h('small', fmtAgo(n.at)))) : h('p.muted', 'Nada por aqui.'));
  document.body.append(notifPanel);
  post('/api/notifications/read', {}).then(() => set({ notifications: state.notifications.map((n) => ({ ...n, read: true })) })).catch(() => {});
  setTimeout(() => document.addEventListener('click', function off(e) {
    if (notifPanel && !notifPanel.contains(e.target) && !e.target.closest('.bell')) { notifPanel.remove(); notifPanel = null; document.removeEventListener('click', off); }
  }), 0);
}

async function logout() {
  await post('/api/auth/logout').catch(() => {});
  set({ me: null, notifications: [], activeTableId: null, queue: { status: 'idle' } });
  socket.connect();
  navigate('/');
}

function renderBanners() {
  const root = document.getElementById('banners');
  const items = [];
  const onTable = /^#\/(mesa|m)\//.test(location.hash);
  for (const a of state.announcements.slice(-1)) {
    if (sessionStorage.getItem(`ann-${a.id}`)) continue;
    items.push(h('div.banner.info', h('span', `📢 ${a.text}`), h('button.icon-btn', { 'aria-label': 'Dispensar', onclick: () => { sessionStorage.setItem(`ann-${a.id}`, '1'); renderBanners(); } }, '✕')));
  }
  if (state.me && !state.me.emailVerified && !onTable) {
    items.push(h('div.banner.warn', h('span', 'Confirme seu e-mail para jogar partidas ranqueadas e usar o chat livre.'),
      h('button.btn.small', { onclick: () => post('/api/auth/resend-verification').then(() => toast('E-mail reenviado.', 'ok')).catch((e) => toast(e.message, 'error')) }, 'Reenviar e-mail')));
  }
  if (state.me?.deletionRequestedAt && !onTable) items.push(h('div.banner.warn', 'Sua conta está agendada para exclusão. ', h('a', { href: '#/perfil' }, 'Cancelar')));
  if (state.activeTableId && !location.hash.includes(state.activeTableId)) {
    items.push(h('div.banner.action', h('span', '🃏 Você está em uma mesa.'), h('a.btn.small.primary', { href: `#/mesa/${state.activeTableId}` }, 'Voltar à mesa')));
  }
  for (const s of state.me?.sanctions || []) {
    if (s.type === 'mute') items.push(h('div.banner.warn', `Você está silenciado até ${new Date(s.until).toLocaleString('pt-BR')}: só mensagens rápidas.`));
  }
  if (state.connection !== 'open' && state.me) items.push(h('div.banner.error', 'Sem conexão com o servidor. Reconectando…'));
  mount(root, items);
}

// ---------------------------------------------------------------------------
// Fila de partida rápida (UC-11)
// ---------------------------------------------------------------------------
let queueTick = null;
let foundClose = null;
function renderQueue() {
  const root = document.getElementById('queue-widget');
  clearInterval(queueTick);
  const q = state.queue;
  if (!q || q.status === 'idle' || q.status === 'found') { mount(root); return; }
  if (q.status === 'waiting_partner') {
    mount(root, h('div.queue-box', h('span', `Aguardando ${q.partner || 'seu amigo'} aceitar a dupla…`), h('button.btn.small.ghost', { onclick: () => socket.send('queue_leave') }, 'Cancelar')));
    return;
  }
  const timeEl = h('strong', '0:00');
  const upd = () => { timeEl.textContent = fmtSecs(Math.floor((socket.serverNow() - q.since) / 1000)); };
  upd();
  queueTick = setInterval(upd, 1000);
  mount(root, h('div.queue-box',
    h('span.spinner', { 'aria-hidden': 'true' }),
    h('div', h('div', q.duo ? 'Procurando partida em dupla' : 'Procurando partida', ' · ', timeEl), h('small', `Estimativa: ~${q.estimate || 30} s${q.size ? ` · ${q.size} na fila` : ''}`)),
    h('button.btn.small.ghost', { onclick: () => socket.send('queue_leave') }, 'Cancelar')));
}

function onMatchFound(msg) {
  play('alert');
  foundClose?.();
  const left = h('strong', '15');
  const timer = setInterval(() => {
    const s = Math.max(0, Math.ceil((msg.deadline - socket.serverNow()) / 1000));
    left.textContent = s;
    if (s <= 0) { clearInterval(timer); foundClose?.(); }
  }, 250);
  const status = h('p.muted', 'Confirme sua presença.');
  foundClose = modal('Partida encontrada!', h('div.center', h('p.big', '🃏 4 jogadores prontos para o truco.'), h('p', 'Tempo para confirmar: ', left, ' s'), status), {
    dismissable: false,
    onClose: () => { clearInterval(timer); foundClose = null; },
    actions: [
      { label: 'Recusar', onClick: () => { socket.send('queue_confirm', { accept: false }).catch(() => {}); } },
      { label: 'Aceitar', kind: 'primary', onClick: () => { socket.send('queue_confirm', { accept: true }).catch((e) => toast(e.message, 'error')); status.textContent = 'Aguardando os outros jogadores…'; return true; } },
    ],
  });
  const off = socket.on('match_confirm', (m) => { status.textContent = `Confirmados: ${m.accepted}/4`; });
  const prevClose = foundClose;
  foundClose = () => { off(); prevClose(); };
}

// ---------------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------------
async function loadNotifications() {
  if (!state.me) return;
  try { const { notifications } = await get('/api/notifications'); set({ notifications }); } catch { /* offline */ }
}

async function boot() {
  try {
    const [cfg, me] = await Promise.all([get('/api/config'), get('/api/me')]);
    set({ config: cfg, me: me.user, activeTableId: me.activeTableId || null, queue: me.queue || { status: 'idle' } });
  } catch { set({ config: { avatars: [], quickMessages: {}, reportCategories: {} } }); }
  applyPrefsToBody();
  subscribe((_s, patch) => {
    if ('me' in patch || 'notifications' in patch || 'connection' in patch || 'latency' in patch) renderUserArea();
    if ('me' in patch) applyPrefsToBody();
    if ('queue' in patch) renderQueue();
    if ('me' in patch || 'activeTableId' in patch || 'announcements' in patch || 'connection' in patch) renderBanners();
  });

  socket.on('state', (s) => set({ connection: s }));
  socket.on('latency', (l) => { if (Math.abs((state.latency || 0) - l) > 20) set({ latency: l }); });
  socket.on('welcome', (m) => {
    set({ me: m.user ?? state.me, activeTableId: m.activeTableId, queue: m.queue || { status: 'idle' }, announcements: m.announcements || [] });
  });
  socket.on('me', (m) => set({ me: m.user }));
  socket.on('notify', (m) => {
    set({ notifications: [m.notification, ...state.notifications].slice(0, 100) });
    toast(m.notification.text, 'info', 5000);
    play('alert');
  });
  socket.on('queue', (m) => { set({ queue: m }); if (m.reason) toast(m.reason, 'warn'); });
  socket.on('match_found', onMatchFound);
  socket.on('match_ready', (m) => { foundClose?.(); set({ queue: { status: 'idle' }, activeTableId: m.tableId }); navigate(`/mesa/${m.tableId}`); });
  socket.on('announcement', (m) => { set({ announcements: [...state.announcements, m.announcement] }); toast(`📢 ${m.announcement.text}`, 'info', 8000); });
  socket.on('table', (m) => {
    const seated = m.table.you.seat !== null && !m.table.seats[m.table.you.seat]?.abandoned;
    if (seated && state.activeTableId !== m.table.id) set({ activeTableId: m.table.id });
    if (!seated && state.activeTableId === m.table.id) set({ activeTableId: null });
  });
  socket.on('table_closed', (m) => { if (state.activeTableId === m.tableId) set({ activeTableId: null }); });
  socket.on('role_event', () => window.dispatchEvent(new CustomEvent('role-event')));

  renderUserArea();
  renderQueue();
  socket.connect();
  await loadNotifications();
  window.addEventListener('hashchange', route);
  route();
}

window.addEventListener('auth-changed', async () => {
  const me = await get('/api/me');
  set({ me: me.user, activeTableId: me.activeTableId || null });
  socket.connect();
  loadNotifications();
});

boot();
