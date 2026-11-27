// Ponto de entrada: servidor HTTP (API REST + arquivos estáticos) e WebSocket.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { Store } from './lib/db.js';
import {
  Router, HttpError, sendJson, readJson, parseCookies, cookie, securityHeaders, serveStatic, RateLimiter, clientIp,
  bad, unauthorized, forbidden, notFound,
} from './lib/http.js';
import { acceptUpgrade, rejectUpgrade } from './lib/ws.js';
import { makeMailer, log, now, uid } from './lib/util.js';
import { makeSettings } from './settings.js';
import { makeAuth, SESSION_COOKIE, AVATARS, TERMS_VERSION } from './auth.js';
import { makeModeration, REPORT_CATEGORIES } from './moderation.js';
import { makeSocial } from './social.js';
import { makeTables, QUICK_MESSAGES } from './tables.js';
import { makeMatchmaking } from './matchmaking.js';
import { makeHub } from './hub.js';
import { BOT_LEVELS } from './engine/bot.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = resolve(process.env.TRUCO_DATA_DIR || join(ROOT, 'data'));
const BASE_URL = process.env.TRUCO_BASE_URL || `http://localhost:${PORT}`;
const SECURE = BASE_URL.startsWith('https://');

// ---------------------------------------------------------------------------
// Composição dos módulos
// ---------------------------------------------------------------------------
const ctx = { baseUrl: BASE_URL };
ctx.store = new Store(DATA_DIR);
ctx.settings = makeSettings(ctx.store);
ctx.mail = makeMailer(DATA_DIR);
ctx.auth = makeAuth(ctx);
ctx.mod = makeModeration(ctx);
ctx.social = makeSocial(ctx);
ctx.chatFilter = ctx.social.chatFilter;
const s0 = ctx.settings.get();
ctx.chatLimiter = new RateLimiter(s0.chatMaxMessages, s0.chatWindowSeconds * 1000);
ctx.tables = makeTables(ctx);
ctx.mm = makeMatchmaking(ctx);
ctx.hub = makeHub(ctx);
ctx.tables.restore();

const { store, auth, mod, social, tables, mm, hub } = ctx;
const D = () => store.d;

const authLimiter = new RateLimiter(20, 10 * 60 * 1000);
const apiLimiter = new RateLimiter(300, 60 * 1000);

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
const r = new Router();

const requireUser = (req) => { if (!req.user) throw unauthorized(); return req.user; };
const requireRole = (req, ...roles) => {
  const u = requireUser(req);
  if (!roles.includes(u.role)) throw forbidden();
  return u;
};

r.get('/api/health', () => ({ ok: true, time: new Date().toISOString() }));

r.get('/api/config', () => ({
  avatars: AVATARS, quickMessages: QUICK_MESSAGES, botLevels: BOT_LEVELS.filter((l) => l !== 'conservador'),
  reportCategories: Object.fromEntries(Object.entries(REPORT_CATEGORIES).map(([k, v]) => [k, v.label])),
  termsVersion: TERMS_VERSION, turnSeconds: ctx.settings.get().turnSeconds,
}));

// --- Conta e autenticação ---
function limitAuth(req) {
  if (!authLimiter.take(req.ip)) throw new HttpError(429, `Muitas tentativas. Tente de novo em ${authLimiter.retryAfter(req.ip)} s.`, 'rate_limited');
}

r.post('/api/auth/register', async (req) => {
  limitAuth(req);
  const user = await auth.register(await readJson(req), req.ip);
  return { ok: true, pendingConsent: user.status === 'pending_consent', message: user.status === 'pending_consent'
    ? 'Conta criada! Pedimos o consentimento do seu responsável por e-mail; a conta será liberada após a confirmação.'
    : 'Conta criada! Enviamos um e-mail de verificação. Você já pode entrar e jogar partidas amistosas.' };
});

r.get('/api/auth/captcha', () => auth.newCaptcha());

r.post('/api/auth/login', async (req, _p, res) => {
  limitAuth(req);
  const { user, sid } = await auth.login(await readJson(req), req.ip, req.headers['user-agent']);
  res.setHeader('Set-Cookie', cookie(SESSION_COOKIE, sid, { maxAge: 30 * 86400, secure: SECURE }));
  return { user: auth.meUser(user), activeTableId: tables.tableOfUser(user.id)?.id || null };
});

r.post('/api/auth/logout', (req, _p, res) => {
  if (req.session) auth.logout(req.session.key);
  res.setHeader('Set-Cookie', cookie(SESSION_COOKIE, '', { maxAge: 0, secure: SECURE }));
  return { ok: true };
});

r.post('/api/auth/logout-all', (req) => { // RF-006
  const u = requireUser(req);
  auth.logoutAll(u.id, req.session.key);
  return { ok: true };
});

r.get('/api/auth/verify', (req, _p, res) => {
  try { auth.verifyEmail(req.query.get('token')); redirect(res, '/#/aviso?tipo=verificado'); } catch (e) { redirect(res, `/#/aviso?tipo=erro&msg=${encodeURIComponent(e.message)}`); }
});

r.post('/api/auth/resend-verification', (req) => {
  const u = requireUser(req);
  if (u.emailVerified) throw bad('Seu e-mail já está verificado.');
  limitAuth(req);
  auth.sendVerification(u);
  return { ok: true };
});

r.get('/api/auth/consent', (req, _p, res) => {
  const t = String(req.query.get('token') || '').replace(/[^\w-]/g, '');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Consentimento do responsável</title><link rel="stylesheet" href="/css/style.css"></head>
<body class="plain"><main class="card narrow"><h1>Consentimento do responsável</h1>
<p>Ao confirmar, você autoriza o menor a usar a plataforma Truco Paulista conforme os Termos de Uso e a Política de Privacidade (LGPD, art. 14). Não há dinheiro real nem publicidade direcionada.</p>
<form method="post" action="/api/auth/consent"><input type="hidden" name="token" value="${t}"><button class="btn primary" type="submit">Autorizo o uso da conta</button></form></main></body></html>`);
});

r.post('/api/auth/consent', async (req, _p, res) => {
  const raw = await readBody(req);
  const tokenValue = new URLSearchParams(raw).get('token');
  try { auth.consent(tokenValue); redirect(res, '/#/aviso?tipo=consentimento'); } catch (e) { redirect(res, `/#/aviso?tipo=erro&msg=${encodeURIComponent(e.message)}`); }
});

r.post('/api/auth/forgot', async (req) => {
  limitAuth(req);
  auth.forgot((await readJson(req)).email);
  return { ok: true, message: 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.' };
});

r.post('/api/auth/reset', async (req) => {
  limitAuth(req);
  const b = await readJson(req);
  await auth.reset(b.token, b.password);
  return { ok: true };
});

r.get('/api/me', (req) => {
  if (!req.user) return { user: null };
  return { user: auth.meUser(req.user), activeTableId: tables.tableOfUser(req.user.id)?.id || null, queue: mm.status(req.user.id) };
});

r.patch('/api/me', async (req) => ({ user: auth.meUser(auth.updateProfile(requireUser(req), await readJson(req))) }));

r.post('/api/me/password', async (req) => {
  const b = await readJson(req);
  await auth.changePassword(requireUser(req), b.current, b.next);
  auth.logoutAll(req.user.id, req.session.key);
  return { ok: true };
});

r.post('/api/me/export', async (req, _p, res) => { // RF-009, RNF-057
  const u = requireUser(req);
  await auth.requireReauth(u, (await readJson(req)).password);
  const data = auth.exportData(u);
  ctx.mail(u.email, 'Exportação dos seus dados — Truco Paulista', 'A exportação dos seus dados foi gerada e baixada pela plataforma.');
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="meus-dados-truco.json"', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data, null, 2));
});

r.post('/api/me/delete', async (req) => {
  await auth.requestDeletion(requireUser(req), (await readJson(req)).password);
  return { ok: true, message: 'Exclusão agendada para daqui a 7 dias. Você pode cancelar até lá.' };
});
r.post('/api/me/delete/cancel', (req) => { auth.cancelDeletion(requireUser(req)); return { ok: true }; });

r.get('/api/me/sanctions', (req) => ({ sanctions: mod.activeSanctionsPublic(requireUser(req).id) }));
r.post('/api/sanctions/:id/appeal', async (req, p) => {
  mod.appeal(requireUser(req), p.id, (await readJson(req)).text);
  return { ok: true, message: 'Contestação enviada. Um moderador diferente vai analisar.' };
});

// --- Usuários, ranking e histórico ---
r.get('/api/users', (req) => {
  requireUser(req);
  const q = String(req.query.get('q') || '').trim().toLowerCase();
  if (q.length < 2) return { users: [] };
  const users = Object.values(D().users).filter((u) => u.status === 'active' && u.nickname.toLowerCase().includes(q)).slice(0, 10).map(auth.publicUser);
  return { users };
});

r.get('/api/users/:id', (req, p) => {
  const u = D().users[p.id];
  if (!u) throw notFound('Jogador não encontrado.');
  const s = u.stats;
  const partners = Object.entries(s?.partners || {}).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id, n]) => ({ ...auth.publicUser(D().users[id]), games: n })).filter((x) => x.id);
  const viewer = req.user;
  return {
    user: auth.publicUser(u),
    stats: { ...s, partners: undefined, winRate: s?.games ? Math.round((s.wins / s.games) * 100) : 0 },
    partners,
    achievements: achievements(u),
    presence: hub.presence(u.id),
    relation: viewer ? {
      self: viewer.id === u.id,
      friend: social.areFriends(viewer.id, u.id),
      pending: D().friendships[[viewer.id, u.id].sort().join('|')]?.status === 'pending' ? D().friendships[[viewer.id, u.id].sort().join('|')].requestedBy === viewer.id ? 'outgoing' : 'incoming' : null,
      muted: (D().blocks[viewer.id]?.mute || []).includes(u.id),
      blocked: (D().blocks[viewer.id]?.block || []).includes(u.id),
    } : null,
  };
});

function achievements(u) { // RF-138
  const s = u.stats || {};
  const list = [];
  if (s.wins >= 1) list.push({ id: 'primeira', label: 'Primeira vitória', icon: '🏅' });
  if (s.bestStreak >= 10) list.push({ id: 'dez', label: '10 vitórias seguidas', icon: '🔥' });
  else if (s.bestStreak >= 3) list.push({ id: 'tres', label: '3 vitórias seguidas', icon: '✨' });
  if (s.trucosPedidos >= 50) list.push({ id: 'trucador', label: 'Trucador (50 pedidos)', icon: '📣' });
  if (s.onzeJogadas >= 10) list.push({ id: 'onze', label: 'Coragem na mão de onze', icon: '🦁' });
  if (s.games >= 100) list.push({ id: 'cem', label: '100 partidas', icon: '💯' });
  return list;
}

r.get('/api/ranking', (req) => { // RF-132, RN-126
  const scope = req.query.get('scope') || 'global';
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  let pool = Object.values(D().users).filter((u) => u.status === 'active' && (u.stats?.rankedGames || 0) > 0);
  if (scope === 'friends') {
    const me = requireUser(req);
    const ids = new Set([...social.friendIds(me.id), me.id]);
    pool = Object.values(D().users).filter((u) => ids.has(u.id) && u.status === 'active');
  }
  pool.sort((a, b) => b.rating - a.rating || (b.stats?.wins || 0) - (a.stats?.wins || 0));
  const rows = pool.map((u, i) => ({ position: i + 1, id: u.id, nickname: u.nickname, avatar: u.avatar, rating: u.rating, provisional: auth.isProvisional(u), wins: u.stats?.wins || 0, games: u.stats?.rankedGames || 0 }));
  const per = 25;
  const meRow = req.user ? rows.find((x) => x.id === req.user.id) || null : null;
  return { season: currentSeason(), rows: rows.slice((page - 1) * per, page * per), total: rows.length, page, pages: Math.max(1, Math.ceil(rows.length / per)), me: meRow };
});

r.get('/api/ranking/seasons', () => ({ seasons: (D().seasons || []).map(({ id, name, endedAt, top }) => ({ id, name, endedAt, top: top.slice(0, 10) })) }));

function currentSeason() {
  return D().seasonInfo || { name: 'Temporada 1', startedAt: D().seasonStartedAt || new Date().toISOString() };
}

r.get('/api/matches', (req) => { // RF-135, UC-23
  const me = requireUser(req);
  const userId = req.query.get('user') && req.query.get('user') !== 'me' ? req.query.get('user') : me.id;
  const page = Math.max(1, Number(req.query.get('page')) || 1);
  const list = Object.values(D().matchIndex).filter((m) => m.seats.some((s) => s.userId === userId)).sort((a, b) => b.endedAt - a.endedAt);
  return { matches: list.slice((page - 1) * 20, page * 20).map((m) => ({ ...m, mySeat: m.seats.find((s) => s.userId === userId)?.seat ?? null })), total: list.length, page };
});

r.get('/api/matches/:id/replay', (req, p) => {
  const me = requireUser(req);
  const m = D().matchIndex[p.id];
  if (!m) throw notFound('Partida não encontrada.');
  const participant = m.seats.some((s) => s.userId === me.id);
  if (!participant && !['moderator', 'admin'].includes(me.role) && !m.public) throw forbidden('O replay está disponível para os participantes da partida.');
  return tables.replayFrames(p.id);
});

r.post('/api/matches/:id/share', (req, p) => { // RF-137
  const me = requireUser(req);
  const m = D().matchIndex[p.id];
  if (!m || !m.seats.some((s) => s.userId === me.id)) throw notFound();
  m.public = true;
  store.save();
  return { ok: true, url: `${BASE_URL}/#/replay/${m.id}` };
});

// --- Mesas ---
r.get('/api/tables', () => ({ tables: tables.listPublic() }));
r.post('/api/tables', async (req) => {
  const t = tables.create(requireUser(req), await readJson(req), req.ip);
  return { id: t.id, code: t.code };
});

// --- Social ---
r.get('/api/friends', (req) => social.listFriends(requireUser(req)));
r.post('/api/friends/request', async (req) => social.request(requireUser(req), await readJson(req)));
r.post('/api/friends/respond', async (req) => { const b = await readJson(req); return social.respond(requireUser(req), b.userId, Boolean(b.accept)); });
r.delete('/api/friends/:id', (req, p) => social.removeFriend(requireUser(req), p.id));
r.get('/api/blocks', (req) => social.listBlocks(requireUser(req)));
r.post('/api/blocks', async (req) => { const b = await readJson(req); return social.setBlock(requireUser(req), b.userId, b.kind, b.on !== false); });
r.get('/api/notifications', (req) => ({ notifications: social.listNotifications(requireUser(req)) }));
r.post('/api/notifications/read', async (req) => { social.markRead(requireUser(req), (await readJson(req)).ids); return { ok: true }; });
r.post('/api/reports', async (req) => mod.createReport(requireUser(req), await readJson(req)));

// --- Moderação (UC-25) ---
r.get('/api/mod/reports', (req) => {
  requireRole(req, 'moderator', 'admin');
  return { reports: mod.listReports({ status: req.query.get('status') || 'open', category: req.query.get('category') || undefined }) };
});
r.get('/api/mod/reports/:id', (req, p) => mod.getReport(requireRole(req, 'moderator', 'admin'), p.id));
r.post('/api/mod/reports/:id/resolve', async (req, p) => mod.resolve(requireRole(req, 'moderator', 'admin'), p.id, await readJson(req)));
r.post('/api/mod/users/:id/sanction', async (req, p) => mod.applySanction(requireRole(req, 'moderator', 'admin'), p.id, await readJson(req)));
r.post('/api/mod/bulk', async (req) => { const b = await readJson(req); return { sanctions: mod.bulkSanction(requireRole(req, 'moderator', 'admin'), b.userIds || [], b) }; });
r.get('/api/mod/audit', (req) => { requireRole(req, 'moderator', 'admin'); return store.readAudit(300); });

// --- Administração (UC-26) ---
r.get('/api/admin/users', (req) => {
  requireRole(req, 'admin');
  const q = String(req.query.get('q') || '').toLowerCase();
  const users = Object.values(D().users).filter((u) => u.status !== 'deleted' && (!q || u.nickname.toLowerCase().includes(q) || (u.email || '').includes(q)))
    .slice(0, 50).map((u) => ({ ...auth.publicUser(u), email: u.email, role: u.role, status: u.status, emailVerified: u.emailVerified, sanctions: mod.activeSanctionsPublic(u.id) }));
  return { users };
});
r.post('/api/admin/users/:id/role', async (req, p) => {
  const admin = requireRole(req, 'admin');
  const { role } = await readJson(req);
  if (!['player', 'moderator', 'admin'].includes(role)) throw bad('Papel inválido.');
  const u = D().users[p.id];
  if (!u || u.status === 'deleted') throw notFound();
  if (u.id === admin.id && role !== 'admin') throw bad('Você não pode remover o próprio papel de administrador.');
  const before = u.role;
  u.role = role;
  store.save();
  store.audit({ actor: admin.id, actorRole: 'admin', action: 'user.role', target: u.id, before, after: role });
  hub.refreshUser(u.id);
  return { ok: true };
});
r.get('/api/admin/settings', (req) => { requireRole(req, 'admin'); return ctx.settings.get(); });
r.put('/api/admin/settings', async (req) => {
  const admin = requireRole(req, 'admin');
  const { before, after } = ctx.settings.update(await readJson(req));
  const changed = Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changed.length) store.audit({ actor: admin.id, actorRole: 'admin', action: 'settings.update', changed });
  ctx.chatLimiter.max = after.chatMaxMessages;
  ctx.chatLimiter.windowMs = after.chatWindowSeconds * 1000;
  return after;
});
r.get('/api/admin/metrics', (req) => { // RF-162
  requireRole(req, 'admin');
  const hourAgo = now() - 3600000;
  const recent = Object.values(D().matchIndex).filter((m) => m.endedAt > hourAgo);
  const total = D().counters.matchesFinished || 0;
  return {
    ...hub.metrics(), ...tables.metrics(), ...mm.metrics(), matchesLastHour: recent.length, matchesTotal: total,
    abandonRate: D().counters.matchesStarted ? Math.round(((D().counters.abandons || 0) / D().counters.matchesStarted) * 1000) / 10 : 0,
    users: Object.values(D().users).filter((u) => u.status === 'active').length,
    openReports: Object.values(D().reports).filter((x) => x.status !== 'resolved').length,
    memoryMb: Math.round(process.memoryUsage().rss / 1048576),
  };
});
r.get('/api/admin/tables', (req) => { requireRole(req, 'admin'); return { tables: tables.adminList() }; });
r.post('/api/admin/tables/:id/close', async (req, p) => {
  const admin = requireRole(req, 'admin');
  const { treatment } = await readJson(req);
  tables.adminClose(p.id, treatment === 'leader' ? 'leader' : 'void');
  store.audit({ actor: admin.id, actorRole: 'admin', action: 'table.close', target: p.id, treatment });
  return { ok: true };
});
r.post('/api/admin/announce', async (req) => { // RF-164
  const admin = requireRole(req, 'admin');
  const text = String((await readJson(req)).text || '').trim().slice(0, 300);
  if (!text) throw bad('Escreva o comunicado.');
  const a = { id: uid(), text, at: now(), by: admin.nickname };
  D().announcements.push(a);
  D().announcements = D().announcements.slice(-20);
  store.save();
  store.audit({ actor: admin.id, actorRole: 'admin', action: 'announce', text });
  hub.broadcastAll({ t: 'announcement', announcement: a });
  return a;
});
r.post('/api/admin/season/end', async (req) => { // RF-139, RN-124: arquiva e aplica soft reset
  const admin = requireRole(req, 'admin');
  const season = currentSeason();
  const ranked = Object.values(D().users).filter((u) => u.status === 'active' && (u.stats?.rankedGames || 0) > 0).sort((a, b) => b.rating - a.rating);
  D().seasons ||= [];
  D().seasons.push({ id: uid(), name: season.name, startedAt: season.startedAt, endedAt: new Date().toISOString(), top: ranked.slice(0, 100).map((u, i) => ({ position: i + 1, id: u.id, nickname: u.nickname, avatar: u.avatar, rating: u.rating })) });
  const base = ctx.settings.get().initialRating;
  for (const u of Object.values(D().users)) if (u.status === 'active') u.rating = Math.round(base + (u.rating - base) / 2);
  const n = (D().seasons.length + 1);
  D().seasonInfo = { name: `Temporada ${n}`, startedAt: new Date().toISOString() };
  store.save();
  store.audit({ actor: admin.id, actorRole: 'admin', action: 'season.end', season: season.name });
  return { ok: true, newSeason: D().seasonInfo };
});

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
function redirect(res, to) { res.writeHead(303, { Location: to }); res.end(); }
function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 8192) { reject(bad('Requisição grande demais.')); req.destroy(); } });
    req.on('end', () => resolveBody(s));
  });
}

function sessionFrom(req) {
  const cookies = parseCookies(req.headers.cookie);
  return auth.sessionFromCookie(cookies[SESSION_COOKIE]);
}

const server = createServer(async (req, res) => {
  const started = process.hrtime.bigint();
  securityHeaders(res, SECURE);
  const url = new URL(req.url, BASE_URL);
  req.ip = clientIp(req);
  req.query = url.searchParams;
  try {
    if (url.pathname.startsWith('/api/')) {
      if (!apiLimiter.take(req.ip)) throw new HttpError(429, 'Muitas requisições. Aguarde um instante.', 'rate_limited'); // RNF-013
      // CSRF: mutações exigem cabeçalho personalizado (impossível em formulários de outros sites) + SameSite=Strict.
      const mutation = !['GET', 'HEAD'].includes(req.method);
      if (mutation && req.headers['x-requested-with'] !== 'truco' && url.pathname !== '/api/auth/consent') throw forbidden('Requisição bloqueada (CSRF).');
      const s = sessionFrom(req);
      req.session = s;
      req.user = s?.user || null;
      const m = r.match(req.method, url.pathname);
      if (!m) throw notFound('Rota não encontrada.');
      const out = await m.handler(req, m.params, res);
      if (!res.headersSent && out !== undefined) sendJson(res, 200, out);
      else if (!res.headersSent) sendJson(res, 204, {});
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      if (url.pathname === '/shared/cards.js') { serveStatic(req, res, join(ROOT, 'server', 'engine'), 'cards.js'); return; }
      const p = url.pathname === '/' ? '/index.html' : url.pathname;
      if (!serveStatic(req, res, PUBLIC, p)) serveStatic(req, res, PUBLIC, '/index.html'); // SPA
    } else throw notFound();
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) log('error', 'http.error', { path: url.pathname, error: e.stack });
    if (!res.headersSent) sendJson(res, status, { error: { code: e.code || 'error', message: status === 500 ? 'Erro interno. Tente novamente.' : e.message, ...(e.extra || {}) } });
  } finally {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    if (ms > 500) log('warn', 'http.slow', { path: url.pathname, ms });
  }
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, BASE_URL);
  if (url.pathname !== '/ws') return rejectUpgrade(socket, 404, 'Not Found');
  // Proteção contra Cross-Site WebSocket Hijacking: Origin deve ser o próprio host.
  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return rejectUpgrade(socket, 403, 'Forbidden'); } catch { return rejectUpgrade(socket, 403, 'Forbidden'); }
  }
  const s = sessionFrom(req);
  const conn = acceptUpgrade(req, socket, { maxPayload: 16 * 1024 });
  if (!conn) return undefined;
  hub.attach(conn, s, clientIp(req));
  return undefined;
});

setInterval(() => tables.sweep(), 60000).unref();
setInterval(() => auth.purgeDue(), 3600000).unref();
auth.purgeDue();

server.listen(PORT, HOST, () => {
  log('info', 'server.start', { port: PORT, baseUrl: BASE_URL, dataDir: DATA_DIR });
  if (process.env.TRUCO_LOG !== 'off') console.log(`\n🃏  Truco Paulista rodando em ${BASE_URL}\n`);
});

// Desligamento gracioso (RNF-022): persiste partidas em andamento para retomada.
function shutdown(signal) {
  log('info', 'server.shutdown', { signal });
  tables.shutdown();
  store.saveNow();
  server.close();
  setTimeout(() => process.exit(0), 300).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export { server, ctx };
