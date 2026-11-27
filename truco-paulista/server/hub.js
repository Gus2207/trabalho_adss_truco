// Conexões WebSocket: presença, heartbeat, roteamento de mensagens e difusão (RNF-001, RF-110).
import { RateLimiter, HttpError } from './lib/http.js';
import { now, log } from './lib/util.js';

export function makeHub(ctx) {
  const conns = new Set();
  const byUser = new Map();
  const msgLimiter = new RateLimiter(60, 5000);
  const seenActionIds = new Map(); // idempotência (RF-063): userId → Set de ids recentes

  const connsOf = (userId) => [...(byUser.get(userId) || [])];
  const isOnline = (userId) => (byUser.get(userId)?.size || 0) > 0;

  function presence(userId) {
    if (ctx.tables.activeMatchFor(userId)) return 'em_partida';
    return isOnline(userId) ? 'online' : 'offline';
  }

  function sendToUser(userId, msg) {
    const set = byUser.get(userId);
    if (!set) return;
    const data = JSON.stringify(msg);
    for (const c of set) c.send(data);
  }

  function refreshUser(userId) {
    const u = ctx.store.d.users[userId];
    if (u) sendToUser(userId, { t: 'me', user: ctx.auth.meUser(u) });
  }

  function refreshPresence(userId) {
    const p = presence(userId);
    for (const fid of ctx.social.friendIds(userId)) sendToUser(fid, { t: 'presence', userId, presence: p });
  }

  function notifyRole(role, msg) {
    for (const c of conns) {
      const u = c.userId && ctx.store.d.users[c.userId];
      if (u && (u.role === role || u.role === 'admin')) c.send({ t: 'role_event', ...msg });
    }
  }

  function broadcastLobby(list) {
    const data = JSON.stringify({ t: 'lobby', tables: list });
    for (const c of conns) if (c.lobby) c.send(data);
  }

  function broadcastAll(msg) {
    const data = JSON.stringify(msg);
    for (const c of conns) c.send(data);
  }

  function disconnectUser(userId, exceptSessionKey = null) {
    for (const c of [...(byUser.get(userId) || [])]) if (c.sessionKey !== exceptSessionKey) c.close(4001, 'sessão encerrada');
  }

  function attach(conn, auth, ip) {
    conn.userId = auth?.user.id || null;
    conn.sessionKey = auth?.key || null;
    conn.ip = ip;
    conn.tables = new Set();
    conn.lobby = false;
    conns.add(conn);
    if (conn.userId) {
      const wasOnline = isOnline(conn.userId);
      if (!byUser.has(conn.userId)) byUser.set(conn.userId, new Set());
      byUser.get(conn.userId).add(conn);
      if (!wasOnline) refreshPresence(conn.userId);
    }
    const me = conn.userId ? ctx.auth.meUser(ctx.store.d.users[conn.userId]) : null;
    const active = conn.userId ? ctx.tables.tableOfUser(conn.userId) : null;
    conn.send({
      t: 'welcome', serverNow: now(), user: me, activeTableId: active?.id || null,
      queue: conn.userId ? ctx.mm.status(conn.userId) : { status: 'idle' }, announcements: ctx.store.d.announcements.slice(-3),
    });
    if (conn.userId) ctx.tables.onUserOnline(conn.userId, conn); // RF-111: restaura a partida

    conn.on('message', (raw) => onMessage(conn, raw));
    conn.on('close', () => {
      conns.delete(conn);
      ctx.tables.onConnClosed(conn);
      if (!conn.userId) return;
      const set = byUser.get(conn.userId);
      set?.delete(conn);
      if (set && !set.size) {
        byUser.delete(conn.userId);
        // Pequena tolerância para recarregamentos de página antes de considerar desconexão.
        setTimeout(() => {
          if (!isOnline(conn.userId)) {
            ctx.tables.onUserOffline(conn.userId);
            ctx.mm.onUserOffline(conn.userId);
            refreshPresence(conn.userId);
          }
        }, 2500).unref();
      }
    });
  }

  function onMessage(conn, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return undefined; }
    if (!msg || typeof msg.t !== 'string') return undefined;
    if (!msgLimiter.take(conn.ip + (conn.userId || ''))) return conn.send({ t: 'error', ref: msg.ref, code: 'rate_limited', message: 'Muitas mensagens. Aguarde um instante.' });
    if (msg.t === 'ping') return conn.send({ t: 'pong', serverNow: now(), c: msg.c });
    const reply = (extra) => conn.send({ t: 'ack', ref: msg.ref, ok: true, ...extra });
    try {
      if (msg.t === 'sub_lobby') { conn.lobby = true; conn.send({ t: 'lobby', tables: ctx.tables.listPublic() }); return reply(); }
      if (msg.t === 'unsub_lobby') { conn.lobby = false; return reply(); }
      if (!conn.userId) throw new HttpError(401, 'Faça login para continuar.', 'unauthorized');
      const user = ctx.store.d.users[conn.userId];
      if (!user || user.status !== 'active') throw new HttpError(401, 'Sessão inválida.', 'unauthorized');
      const T = () => ctx.tables.get(msg.tableId);
      switch (msg.t) {
        case 'table_join': ctx.tables.join(user, conn, msg); break;
        case 'table_leave': ctx.tables.leave(user, conn, msg.tableId, { abandon: Boolean(msg.abandon) }); break;
        case 'sit': T().sit(user, Number(msg.seat), conn.ip); break;
        case 'stand': T().stand(user); break;
        case 'swap_answer': T().answerSwap(user, Number(msg.fromSeat), Boolean(msg.accept)); break;
        case 'ready': T().setReady(user, Boolean(msg.ready)); break;
        case 'add_bot': T().addBot(user, Number(msg.seat), msg.level); break;
        case 'remove_bot': T().removeBot(user, Number(msg.seat)); break;
        case 'kick': T().kick(user, msg.userId); break;
        case 'config': T().updateConfig(user, msg.config || {}); break;
        case 'act': {
          // Idempotência: ids de ação repetidos são ignorados (RF-063, UC-12 E2).
          const seen = seenActionIds.get(user.id) || new Set();
          if (msg.id && seen.has(msg.id)) return reply({ duplicate: true });
          T().act(user, msg.action);
          if (msg.id) { seen.add(msg.id); if (seen.size > 200) seen.delete(seen.values().next().value); seenActionIds.set(user.id, seen); }
          break;
        }
        case 'reclaim': T().reclaim(user); break;
        case 'rematch': T().voteRematch(user, Boolean(msg.accept)); break;
        case 'chat': T().chatMessage(user, { text: msg.text, quick: msg.quick }); break;
        case 'queue_join': return reply(ctx.mm.join(user, { partnerId: msg.partnerId }));
        case 'queue_duo_accept': return reply(ctx.mm.acceptDuo(user, msg.from));
        case 'queue_leave': ctx.mm.leave(user); break;
        case 'queue_confirm': ctx.mm.respond(user, Boolean(msg.accept)); break;
        case 'invite': ctx.tables.invite(user, msg.tableId, msg.userId); break;
        default: throw new HttpError(400, 'Mensagem desconhecida.', 'unknown');
      }
      return reply();
    } catch (e) {
      if (!(e instanceof HttpError)) log('error', 'ws.handler_error', { t: msg.t, userId: conn.userId, error: e.stack });
      const out = { t: 'error', ref: msg.ref, code: e.code || 'error', message: e instanceof HttpError ? e.message : 'Erro interno. Tente novamente.' };
      // Em jogada rejeitada, devolve o estado atual (UC-12 E1).
      if (msg.t === 'act' && msg.tableId) {
        try { const t = ctx.tables.get(msg.tableId); conn.send(t.stateFor(conn.userId)); } catch { /* mesa encerrada */ }
      }
      return conn.send(out);
    }
  }

  // Heartbeat de protocolo: fecha conexões mortas (RF-110).
  setInterval(() => {
    for (const c of conns) {
      if (now() - c.lastSeen > 30000) c.close(4000, 'heartbeat');
      else c.ping();
    }
  }, 10000).unref();

  const metrics = () => ({ connections: conns.size, onlineUsers: byUser.size });

  return {
    attach, connsOf, isOnline, presence, sendToUser, refreshUser, refreshPresence, notifyRole, broadcastLobby, broadcastAll,
    disconnectUser, metrics,
  };
}
