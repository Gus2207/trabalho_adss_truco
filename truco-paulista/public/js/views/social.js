// Amigos, bloqueios e notificações (UC-19, UC-20, RF-170).
import { h, mount, toast, fmtAgo, navigate } from '../ui.js';
import { get, post, del } from '../api.js';
import { socket } from '../socket.js';
import { state, set } from '../state.js';

const PRESENCE = { online: '🟢 online', em_partida: '🃏 em partida', offline: '⚪ offline' };

export function friendsView(root) {
  if (!state.me) { navigate('/entrar?next=/amigos'); return undefined; }
  const body = h('div');
  const search = h('input', { type: 'search', placeholder: 'Buscar jogador pelo apelido…', 'aria-label': 'Buscar jogador', oninput: debounce(doSearch, 300) });
  const results = h('div.list');
  async function doSearch() {
    const q = search.value.trim();
    if (q.length < 2) { mount(results); return; }
    const { users } = await get(`/api/users?q=${encodeURIComponent(q)}`);
    mount(results, users.filter((u) => u.id !== state.me.id).map((u) => h('div.list-item', h('span.avatar', u.avatar), h('a', { href: `#/perfil/${u.id}` }, u.nickname), h('small.muted', u.rating),
      h('button.btn.small', { onclick: () => post('/api/friends/request', { userId: u.id }).then(() => { toast('Pedido enviado.', 'ok'); load(); }).catch((e) => toast(e.message, 'error')) }, '+ Adicionar'))));
  }
  async function load() {
    const [f, b] = await Promise.all([get('/api/friends'), get('/api/blocks')]);
    mount(body,
      f.incoming.length ? h('div.card', h('h2', 'Pedidos recebidos'), h('div.list', f.incoming.map((u) => h('div.list-item', h('span.avatar', u.avatar), h('a', { href: `#/perfil/${u.id}` }, u.nickname),
        h('button.btn.small.primary', { onclick: () => respond(u.id, true) }, 'Aceitar'), h('button.btn.small.ghost', { onclick: () => respond(u.id, false) }, 'Recusar'))))) : null,
      h('div.card', h('h2', `Amigos (${f.friends.length})`), f.friends.length ? h('div.list', f.friends.map((u) => h('div.list-item', h('span.avatar', u.avatar), h('a', { href: `#/perfil/${u.id}` }, u.nickname),
        h('small', PRESENCE[u.presence]), h('small.muted', `${u.rating} pts`),
        u.presence === 'online' ? h('button.btn.small', { onclick: () => socket.send('queue_join', { partnerId: u.id }).then(() => toast('Convite de dupla enviado.', 'ok')).catch((e) => toast(e.message, 'error')) }, 'Fila em dupla') : null,
        h('button.btn.small.ghost', { onclick: () => del(`/api/friends/${u.id}`).then(load) }, 'Remover')))) : h('p.muted', 'Busque jogadores acima para adicionar.')),
      f.outgoing.length ? h('div.card', h('h2', 'Pedidos enviados'), h('ul.plain', f.outgoing.map((u) => h('li', u.nickname)))) : null,
      (b.block.length || b.mute.length) ? h('div.card', h('h2', 'Silenciados e bloqueados'), h('div.list',
        [...b.mute.map((u) => ['mute', u]), ...b.block.map((u) => ['block', u])].map(([kind, u]) => h('div.list-item', h('span.avatar', u.avatar), u.nickname, h('small.muted', kind === 'mute' ? 'silenciado' : 'bloqueado'),
          h('button.btn.small.ghost', { onclick: () => post('/api/blocks', { userId: u.id, kind, on: false }).then(load) }, 'Desfazer'))))) : null);
  }
  const respond = (userId, accept) => post('/api/friends/respond', { userId, accept }).then(load).catch((e) => toast(e.message, 'error'));
  const off = socket.on('presence', () => load());
  mount(root, h('section.page', h('h1', 'Amigos'), h('div.card', h('h2', 'Adicionar amigo'), search, results), body));
  load().catch((e) => toast(e.message, 'error'));
  return off;
}

export function notificationsView(root) {
  if (!state.me) { navigate('/entrar'); return; }
  const list = state.notifications;
  mount(root, h('section.page', h('h1', 'Notificações'),
    list.length ? h('div.list', list.map((n) => h(`button.list-item.notif-row${n.read ? '' : '.unread'}`, { onclick: () => openNotification(n) }, h('span', n.text), h('small.muted', fmtAgo(n.at)))))
      : h('p.muted', 'Nenhuma notificação.')));
  post('/api/notifications/read', {}).then(() => set({ notifications: list.map((n) => ({ ...n, read: true })) })).catch(() => {});
}

export function openNotification(n) {
  switch (n.type) {
    case 'table_invite': navigate(`/m/${n.data.code}`); break;
    case 'friend_request': case 'friend_accept': navigate('/amigos'); break;
    case 'duo_invite':
      socket.send('queue_duo_accept', { from: n.data.from }).then(() => toast('Vocês entraram na fila em dupla!', 'ok')).catch((e) => toast(e.message, 'error'));
      break;
    case 'sanction': navigate('/perfil'); break;
    default: break;
  }
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
