// Amigos, silenciar/bloquear, notificações e filtro de chat (RF-120 a RF-129, RF-170 a RF-172, RN-085).
import { uid, now, containsForbidden, censor } from './lib/util.js';
import { bad, notFound } from './lib/http.js';

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function makeSocial(ctx) {
  const { store } = ctx;
  const D = () => store.d;

  // --- Bloqueios e silenciamento ---
  const blocksOf = (id) => (D().blocks[id] ||= { mute: [], block: [] });
  const hasMuted = (a, b) => (D().blocks[a]?.mute || []).includes(b) || (D().blocks[a]?.block || []).includes(b);
  const blocked = (a, b) => (D().blocks[a]?.block || []).includes(b) || (D().blocks[b]?.block || []).includes(a);

  function setBlock(user, targetId, kind, on) {
    if (!['mute', 'block'].includes(kind)) throw bad('Tipo inválido.');
    if (targetId === user.id) throw bad('Operação inválida.');
    if (!D().users[targetId]) throw notFound('Jogador não encontrado.');
    const b = blocksOf(user.id);
    b[kind] = b[kind].filter((x) => x !== targetId);
    if (on) b[kind].push(targetId);
    if (on && kind === 'block') removeFriend(user, targetId, true);
    store.save();
    return listBlocks(user);
  }
  function listBlocks(user) {
    const b = blocksOf(user.id);
    const map = (ids) => ids.map((id) => ctx.auth.publicUser(D().users[id])).filter(Boolean);
    return { mute: map(b.mute), block: map(b.block) };
  }

  // --- Amizades (UC-20) ---
  function request(user, { userId, nickname }) {
    const target = userId ? D().users[userId] : ctx.auth.byNick(String(nickname || ''));
    if (!target || target.status !== 'active') throw notFound('Jogador não encontrado.');
    if (target.id === user.id) throw bad('Você não pode adicionar a si mesmo.');
    if (blocked(user.id, target.id)) throw bad('Não é possível enviar pedido para este jogador.');
    const k = pairKey(user.id, target.id);
    const f = D().friendships[k];
    if (f?.status === 'accepted') throw bad('Vocês já são amigos.');
    if (f?.status === 'pending' && f.requestedBy === target.id) return respond(user, target.id, true);
    D().friendships[k] = { a: user.id < target.id ? user.id : target.id, b: user.id < target.id ? target.id : user.id, status: 'pending', requestedBy: user.id, at: now() };
    store.save();
    if (target.prefs?.notifyFriends !== false) notify(target.id, { type: 'friend_request', text: `${user.nickname} enviou um pedido de amizade.`, data: { userId: user.id } });
    return { ok: true };
  }
  function respond(user, otherId, accept) {
    const k = pairKey(user.id, otherId);
    const f = D().friendships[k];
    if (!f || f.status !== 'pending' || f.requestedBy === user.id) throw notFound('Pedido não encontrado.');
    if (accept) {
      f.status = 'accepted'; f.at = now();
      notify(otherId, { type: 'friend_accept', text: `${user.nickname} aceitou seu pedido de amizade.`, data: { userId: user.id } });
    } else delete D().friendships[k];
    store.save();
    return { ok: true };
  }
  function removeFriend(user, otherId, silent = false) {
    const k = pairKey(user.id, otherId);
    if (!D().friendships[k] && !silent) throw notFound('Amizade não encontrada.');
    delete D().friendships[k];
    store.save();
    return { ok: true };
  }
  const areFriends = (a, b) => D().friendships[pairKey(a, b)]?.status === 'accepted';
  function friendIds(userId) {
    return Object.values(D().friendships).filter((f) => f.status === 'accepted' && (f.a === userId || f.b === userId)).map((f) => (f.a === userId ? f.b : f.a));
  }
  function listFriends(user) {
    const out = { friends: [], incoming: [], outgoing: [] };
    for (const f of Object.values(D().friendships)) {
      if (f.a !== user.id && f.b !== user.id) continue;
      const otherId = f.a === user.id ? f.b : f.a;
      const other = D().users[otherId];
      if (!other) continue;
      const pu = { ...ctx.auth.publicUser(other), presence: ctx.hub.presence(otherId) };
      if (f.status === 'accepted') out.friends.push(pu);
      else if (f.requestedBy === user.id) out.outgoing.push(pu);
      else out.incoming.push(pu);
    }
    const order = { em_partida: 0, online: 1, offline: 2 };
    out.friends.sort((x, y) => order[x.presence] - order[y.presence] || x.nickname.localeCompare(y.nickname));
    return out;
  }

  // --- Notificações (RF-170) ---
  function notify(userId, { type, text, data = {} }) {
    const u = D().users[userId];
    if (!u || u.status === 'deleted') return null;
    const n = { id: uid(), type, text, data, at: now(), read: false };
    const list = (D().notifications[userId] ||= []);
    list.unshift(n);
    if (list.length > 100) list.length = 100;
    store.save();
    ctx.hub?.sendToUser(userId, { t: 'notify', notification: n });
    return n;
  }
  const listNotifications = (user) => D().notifications[user.id] || [];
  function markRead(user, ids) {
    for (const n of listNotifications(user)) if (!ids || ids.includes(n.id)) n.read = true;
    store.save();
  }

  // --- Filtro de chat ---
  const chatFilter = {
    isForbidden: (text) => containsForbidden(text, ctx.settings.get().forbiddenTerms),
    clean: (text) => censor(text, ctx.settings.get().forbiddenTerms),
  };

  return {
    setBlock, listBlocks, hasMuted, blocked, request, respond, removeFriend, areFriends, friendIds, listFriends,
    notify, listNotifications, markRead, chatFilter,
  };
}
