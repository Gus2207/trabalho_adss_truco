// Contas, autenticação, sessões e direitos do titular (RF-001 a RF-013, UC-01 a UC-05).
import {
  uid, token, sha256, now, hashPassword, verifyPassword, passwordProblems, normalizeEmail, validEmail,
  nicknameProblem, ageFrom, maskEmail, log,
} from './lib/util.js';
import { bad, unauthorized, forbidden, HttpError } from './lib/http.js';

export const TERMS_VERSION = '2026-11-01';
export const AVATARS = ['🃏', '♣️', '♥️', '♠️', '♦️', '🐓', '🐂', '🦜', '🐆', '🦉', '🐢', '🦊', '🐺', '🐸', '🌵', '☕', '🎩', '👑', '🔥', '⚡'];
const SESSION_IDLE_MS = 7 * 24 * 3600 * 1000;
const SESSION_MAX_MS = 30 * 24 * 3600 * 1000;
const DELETION_GRACE_MS = 7 * 24 * 3600 * 1000; // UC-05: arrependimento de 7 dias
export const SESSION_COOKIE = 'truco_sid';

export const DEFAULT_PREFS = {
  sound: true, animations: true, confirmPlay: 'auto', highContrast: false, fourColor: false,
  notifyInvites: true, notifyFriends: true, notifyMatch: true, conductAccepted: false,
};

export function emptyStats() {
  return {
    games: 0, wins: 0, losses: 0, rankedGames: 0, trucosPedidos: 0, trucosCorridos: 0,
    onzeJogadas: 0, streak: 0, bestStreak: 0, timeouts: 0, abandons: 0, partners: {}, handsWon: 0,
  };
}

export function makeAuth(ctx) {
  const { store } = ctx;
  const D = () => store.d;
  const captchas = new Map();

  const byEmail = (email) => Object.values(D().users).find((u) => u.email === email && u.status !== 'deleted');
  const byNick = (nick) => {
    const n = nick.trim().toLowerCase();
    return Object.values(D().users).find((u) => u.nickname.toLowerCase() === n && u.status !== 'deleted');
  };

  function issueToken(type, userId, ttlMs, extra = {}) {
    const raw = token();
    D().tokens[sha256(raw)] = { type, userId, expiresAt: now() + ttlMs, used: false, ...extra };
    store.save();
    return raw;
  }
  function consumeToken(type, raw) {
    const key = sha256(String(raw || ''));
    const t = D().tokens[key];
    if (!t || t.type !== type) throw bad('Link inválido.', 'invalid_token');
    if (t.used) throw bad('Este link já foi usado.', 'used_token');
    if (t.expiresAt < now()) throw bad('Este link expirou. Solicite um novo.', 'expired_token');
    t.used = true;
    store.save();
    return t;
  }

  function sendVerification(user) {
    const raw = issueToken('verify', user.id, 48 * 3600 * 1000);
    ctx.mail(user.email, 'Confirme seu e-mail — Truco Paulista',
      `Olá, ${user.nickname}! Confirme seu e-mail para liberar as partidas ranqueadas:\n${ctx.baseUrl}/api/auth/verify?token=${raw}`);
  }

  function sendConsent(user) {
    const raw = issueToken('consent', user.id, 7 * 24 * 3600 * 1000);
    ctx.mail(user.parentEmail, 'Consentimento do responsável — Truco Paulista',
      `Um menor de idade (apelido "${user.nickname}") criou uma conta no Truco Paulista e indicou você como responsável.\n`
      + 'A plataforma não usa dinheiro real e não faz perfilamento publicitário.\n'
      + `Para autorizar, acesse: ${ctx.baseUrl}/api/auth/consent?token=${raw}\nSe você não reconhece este pedido, ignore este e-mail.`);
  }

  async function register(body, ip) {
    const email = normalizeEmail(body.email);
    const nickname = String(body.nickname || '').trim();
    const { password, birthdate } = body;
    const errors = {};
    if (!validEmail(email)) errors.email = 'Informe um e-mail válido.';
    else if (byEmail(email)) errors.email = 'Este e-mail já está em uso.';
    else if (D().bannedEmails.includes(sha256(email))) errors.email = 'Este e-mail não pode ser usado.'; // RN-137
    const np = nicknameProblem(nickname, ctx.settings.get().forbiddenTerms);
    if (np) errors.nickname = np;
    else if (byNick(nickname)) errors.nickname = 'Este apelido já está em uso.';
    const pp = passwordProblems(password);
    if (pp.length) errors.password = `A senha deve ${pp.join(', ')}.`;
    const age = ageFrom(birthdate);
    if (age === null || age > 120) errors.birthdate = 'Informe uma data de nascimento válida.';
    else if (age < 13) errors.birthdate = 'A idade mínima para cadastro é 13 anos.'; // RN-132
    const minor = age !== null && age < 18;
    const parentEmail = normalizeEmail(body.parentEmail);
    if (minor && !validEmail(parentEmail)) errors.parentEmail = 'Menores de 18 anos precisam informar o e-mail do responsável.';
    if (minor && parentEmail === email) errors.parentEmail = 'O e-mail do responsável deve ser diferente do seu.';
    if (!body.acceptTerms) errors.acceptTerms = 'É preciso aceitar os Termos de Uso e a Política de Privacidade.';
    if (Object.keys(errors).length) throw bad('Verifique os campos destacados.', 'validation', { fields: errors });

    const s = ctx.settings.get();
    const user = {
      id: uid(), email, emailVerified: false, nickname, passwordHash: await hashPassword(password),
      birthdate, minor, parentEmail: minor ? parentEmail : null, consentAt: null,
      status: minor ? 'pending_consent' : 'active', role: 'player',
      avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], country: 'BR', state: '', bio: '',
      prefs: { ...DEFAULT_PREFS }, rating: s.initialRating, ratedGames: 0, stats: emptyStats(),
      termsAccepted: { version: TERMS_VERSION, at: new Date().toISOString() }, // RF-011
      createdAt: new Date().toISOString(), failedLogins: 0, lockedUntil: 0, lastIp: ip,
      deletionRequestedAt: null,
    };
    if (process.env.TRUCO_ADMIN_EMAIL && normalizeEmail(process.env.TRUCO_ADMIN_EMAIL) === email) user.role = 'admin';
    D().users[user.id] = user;
    store.save();
    sendVerification(user);
    if (minor) sendConsent(user);
    log('info', 'user.registered', { userId: user.id, email: maskEmail(email) });
    return user;
  }

  function newCaptcha() {
    const a = 2 + Math.floor(Math.random() * 9);
    const b = 2 + Math.floor(Math.random() * 9);
    const id = token(12);
    captchas.set(id, { answer: a + b, expires: now() + 5 * 60 * 1000 });
    return { id, question: `Quanto é ${a} + ${b}?` };
  }
  function checkCaptcha(c) {
    const rec = c && captchas.get(c.id);
    if (!rec) return false;
    captchas.delete(c.id);
    return rec.expires > now() && Number(c.answer) === rec.answer;
  }

  async function login(body, ip, userAgent) {
    const email = normalizeEmail(body.email);
    const user = byEmail(email);
    const generic = () => new HttpError(401, 'E-mail ou senha incorretos.', 'invalid_credentials');
    if (!user) { await hashPassword('timing-equalizer'); throw generic(); }
    if (user.lockedUntil > now()) {
      throw new HttpError(429, `Muitas tentativas. Tente novamente em ${Math.ceil((user.lockedUntil - now()) / 60000)} min.`, 'locked');
    }
    if (user.failedLogins >= 3 && !checkCaptcha(body.captcha)) { // RNF-032: CAPTCHA após falhas
      throw new HttpError(401, 'Confirme que você é humano.', 'captcha_required', { captcha: newCaptcha() });
    }
    if (!(await verifyPassword(String(body.password || ''), user.passwordHash))) {
      user.failedLogins += 1;
      if (user.failedLogins >= 6) user.lockedUntil = now() + Math.min(60, 2 ** (user.failedLogins - 6) * 5) * 60000; // bloqueio progressivo
      store.save();
      const e = generic();
      if (user.failedLogins >= 3) { e.code = 'captcha_required'; e.extra = { captcha: newCaptcha() }; }
      throw e;
    }
    if (user.status === 'pending_consent') throw forbidden('Sua conta aguarda o consentimento do responsável. Verifique o e-mail dele.');
    const sanction = ctx.mod.activeSanctions(user.id);
    if (sanction.ban) { // UC-02 E2
      throw new HttpError(403, `Conta banida. Motivo: ${sanction.ban.reason}.`, 'banned', { sanctionId: sanction.ban.id });
    }
    user.failedLogins = 0;
    user.lockedUntil = 0;
    user.lastLoginAt = new Date().toISOString();
    user.lastIp = ip;
    const sid = createSession(user, ip, userAgent);
    log('info', 'user.login', { userId: user.id });
    return { user, sid };
  }

  function createSession(user, ip, userAgent) {
    const raw = token();
    D().sessions[sha256(raw)] = {
      userId: user.id, createdAt: now(), lastSeenAt: now(), expiresAt: now() + SESSION_MAX_MS,
      ua: String(userAgent || '').slice(0, 160), ip,
    };
    store.save();
    return raw;
  }

  function sessionFromCookie(raw) {
    if (!raw) return null;
    const key = sha256(raw);
    const s = D().sessions[key];
    if (!s) return null;
    if (s.expiresAt < now() || now() - s.lastSeenAt > SESSION_IDLE_MS) { delete D().sessions[key]; store.save(); return null; }
    const user = D().users[s.userId];
    if (!user || user.status !== 'active') return null;
    if (now() - s.lastSeenAt > 60000) { s.lastSeenAt = now(); store.save(); }
    return { key, session: s, user };
  }

  function logout(key) { delete D().sessions[key]; store.save(); }
  function logoutAll(userId, exceptKey = null) {
    for (const [k, s] of Object.entries(D().sessions)) if (s.userId === userId && k !== exceptKey) delete D().sessions[k];
    store.save();
    ctx.hub?.disconnectUser(userId, exceptKey);
  }

  function verifyEmail(raw) {
    const t = consumeToken('verify', raw);
    const u = D().users[t.userId];
    if (!u) throw bad('Conta não encontrada.');
    u.emailVerified = true;
    store.save();
    ctx.hub?.refreshUser(u.id);
    return u;
  }

  function consent(raw) {
    const t = consumeToken('consent', raw);
    const u = D().users[t.userId];
    if (!u) throw bad('Conta não encontrada.');
    u.status = 'active';
    u.consentAt = new Date().toISOString();
    store.save();
    return u;
  }

  function forgot(emailRaw) {
    const u = byEmail(normalizeEmail(emailRaw));
    if (!u) return; // resposta idêntica para não revelar contas
    const raw = issueToken('reset', u.id, 30 * 60 * 1000); // RF-005: validade limitada
    ctx.mail(u.email, 'Recuperação de senha — Truco Paulista',
      `Para definir uma nova senha, acesse (válido por 30 minutos):\n${ctx.baseUrl}/#/redefinir-senha?token=${raw}\nSe você não pediu, ignore este e-mail.`);
  }

  async function reset(raw, password) {
    const pp = passwordProblems(password);
    if (pp.length) throw bad(`A senha deve ${pp.join(', ')}.`, 'validation', { fields: { password: pp.join(', ') } });
    const t = consumeToken('reset', raw);
    const u = D().users[t.userId];
    if (!u) throw bad('Conta não encontrada.');
    u.passwordHash = await hashPassword(password);
    u.failedLogins = 0; u.lockedUntil = 0;
    logoutAll(u.id); // UC-03: sessões anteriores encerradas
    store.save();
  }

  async function changePassword(user, current, next) {
    if (!(await verifyPassword(String(current || ''), user.passwordHash))) throw bad('Senha atual incorreta.', 'wrong_password');
    const pp = passwordProblems(next);
    if (pp.length) throw bad(`A senha deve ${pp.join(', ')}.`);
    user.passwordHash = await hashPassword(next);
    store.save();
  }

  function updateProfile(user, patch) {
    if (patch.nickname !== undefined && patch.nickname.trim() !== user.nickname) {
      const nick = String(patch.nickname).trim();
      const np = nicknameProblem(nick, ctx.settings.get().forbiddenTerms);
      if (np) throw bad(np, 'validation', { fields: { nickname: np } });
      const other = byNick(nick);
      if (other && other.id !== user.id) throw bad('Este apelido já está em uso.', 'validation', { fields: { nickname: 'Este apelido já está em uso.' } });
      user.nickname = nick;
    }
    if (patch.avatar !== undefined) {
      if (!AVATARS.includes(patch.avatar)) throw bad('Avatar inválido.');
      user.avatar = patch.avatar;
    }
    if (patch.country !== undefined) user.country = String(patch.country).slice(0, 2).toUpperCase();
    if (patch.state !== undefined) user.state = String(patch.state).slice(0, 2).toUpperCase();
    if (patch.bio !== undefined) {
      const bio = String(patch.bio).slice(0, 160);
      if (bio && ctx.chatFilter.isForbidden(bio)) throw bad('A bio contém termos não permitidos.');
      user.bio = bio;
    }
    if (patch.prefs && typeof patch.prefs === 'object') {
      for (const k of Object.keys(DEFAULT_PREFS)) {
        if (k in patch.prefs) user.prefs[k] = k === 'confirmPlay' ? (['auto', 'on', 'off'].includes(patch.prefs[k]) ? patch.prefs[k] : 'auto') : Boolean(patch.prefs[k]);
      }
    }
    store.save();
    ctx.hub?.refreshUser(user.id);
    return user;
  }

  /** Exportação de dados do titular (RNF-057, RF-009). */
  function exportData(user) {
    const matches = Object.values(D().matchIndex).filter((m) => m.seats.some((s) => s.userId === user.id));
    const friends = Object.values(D().friendships).filter((f) => f.a === user.id || f.b === user.id);
    const { passwordHash, failedLogins, lockedUntil, ...profile } = user;
    return {
      exportedAt: new Date().toISOString(),
      profile,
      sessions: Object.values(D().sessions).filter((s) => s.userId === user.id).map(({ ua, createdAt, lastSeenAt }) => ({ ua, createdAt, lastSeenAt })),
      matches,
      friends,
      blocks: D().blocks[user.id] || { mute: [], block: [] },
      reportsFiled: Object.values(D().reports).filter((r) => r.reporterId === user.id).map(({ id, category, description, createdAt, status }) => ({ id, category, description, createdAt, status })),
      sanctions: Object.values(D().sanctions).filter((s) => s.userId === user.id),
      notifications: D().notifications[user.id] || [],
    };
  }

  async function requireReauth(user, password) {
    if (!(await verifyPassword(String(password || ''), user.passwordHash))) throw bad('Senha incorreta.', 'wrong_password');
  }

  async function requestDeletion(user, password) {
    await requireReauth(user, password);
    if (ctx.tables.activeMatchFor(user.id)) throw bad('Não é possível excluir a conta durante uma partida em andamento.');
    user.deletionRequestedAt = now();
    store.save();
    ctx.mail(user.email, 'Exclusão de conta agendada — Truco Paulista',
      'Sua conta será excluída em 7 dias. Para desistir, entre na plataforma e cancele a exclusão no seu perfil.');
  }

  function cancelDeletion(user) { user.deletionRequestedAt = null; store.save(); }

  /** Anonimiza contas cujo prazo de arrependimento terminou (RN-134). */
  function purgeDue() {
    for (const u of Object.values(D().users)) {
      if (u.status === 'deleted' || !u.deletionRequestedAt || now() - u.deletionRequestedAt < DELETION_GRACE_MS) continue;
      anonymize(u);
    }
  }

  function anonymize(u) {
    const keepRole = u.role;
    for (const k of Object.keys(u)) if (!['id', 'createdAt'].includes(k)) delete u[k];
    Object.assign(u, {
      status: 'deleted', email: null, nickname: 'Jogador removido', avatar: '👤', role: keepRole === 'admin' ? 'player' : 'player',
      rating: 0, stats: emptyStats(), prefs: { ...DEFAULT_PREFS }, deletedAt: new Date().toISOString(),
    });
    for (const [k, s] of Object.entries(D().sessions)) if (s.userId === u.id) delete D().sessions[k];
    delete D().blocks[u.id];
    delete D().notifications[u.id];
    for (const [k, f] of Object.entries(D().friendships)) if (f.a === u.id || f.b === u.id) delete D().friendships[k];
    // Resultados de partidas de terceiros são preservados; o apelido nos registros é anonimizado.
    for (const m of Object.values(D().matchIndex)) for (const s of m.seats) if (s.userId === u.id) s.nickname = 'Jogador removido';
    store.save();
    log('info', 'user.anonymized', { userId: u.id });
  }

  const isProvisional = (u) => (u.ratedGames || 0) < ctx.settings.get().provisionalGames;

  function publicUser(u) {
    if (!u) return null;
    return {
      id: u.id, nickname: u.nickname, avatar: u.avatar, rating: u.rating, provisional: isProvisional(u),
      country: u.country, state: u.state, bio: u.bio, createdAt: u.createdAt, deleted: u.status === 'deleted',
    };
  }

  function meUser(u) {
    return {
      ...publicUser(u), email: u.email, emailVerified: u.emailVerified, role: u.role, prefs: u.prefs,
      minor: u.minor, deletionRequestedAt: u.deletionRequestedAt, stats: u.stats,
      sanctions: ctx.mod.activeSanctionsPublic(u.id),
    };
  }

  return {
    register, login, sessionFromCookie, logout, logoutAll, verifyEmail, consent, forgot, reset, changePassword,
    updateProfile, exportData, requestDeletion, cancelDeletion, purgeDue, publicUser, meUser, sendVerification,
    newCaptcha, byNick, isProvisional, requireReauth,
  };
}
