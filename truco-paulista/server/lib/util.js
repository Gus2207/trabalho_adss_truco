import { randomBytes, randomUUID, createHash, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

const scrypt = promisify(scryptCb);

export const uid = () => randomUUID();
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
export const now = () => Date.now();

// Hash de senha: scrypt (memory-hard, nativo do Node) com salt aleatório (RNF-031).
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(password, stored) {
  if (!stored) return false;
  const [alg, N, r, p, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return timingSafeEqual(key, expected);
}

export function passwordProblems(pw) {
  const p = [];
  if (typeof pw !== 'string' || pw.length < 8) p.push('ter pelo menos 8 caracteres');
  if (typeof pw === 'string' && pw.length > 128) p.push('ter no máximo 128 caracteres');
  if (!/[a-zA-Z]/.test(pw || '')) p.push('conter letras');
  if (!/[0-9]/.test(pw || '')) p.push('conter números');
  return p;
}

export const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);

// Normaliza texto para comparação com termos proibidos (remove acentos e "leetspeak" simples).
export function foldText(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's');
}

export function containsForbidden(text, terms) {
  const f = foldText(text).replace(/[^a-z0-9]+/g, ' ');
  const compact = f.replace(/ /g, '');
  return terms.some((t) => {
    const ft = foldText(t).replace(/[^a-z0-9]+/g, '');
    if (!ft) return false;
    return new RegExp(`(^|\\s)${ft}(\\s|$)`).test(f) || (ft.length >= 5 && compact.includes(ft));
  });
}

/** Substitui termos proibidos por asteriscos (filtro do chat, RF-122). */
export function censor(text, terms) {
  let out = text;
  for (const t of terms) {
    if (!t) continue;
    const pattern = t.split('').map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\W_]*');
    out = out.replace(new RegExp(pattern, 'gi'), (m) => '*'.repeat(m.length));
  }
  return out;
}

export const RESERVED_NICK = ['admin', 'administrador', 'moderador', 'moderacao', 'suporte', 'staff', 'equipe', 'oficial', 'sistema', 'bot'];

export function nicknameProblem(nick, forbidden) {
  if (typeof nick !== 'string') return 'Apelido inválido.';
  const n = nick.trim();
  if (n.length < 3 || n.length > 20) return 'O apelido deve ter de 3 a 20 caracteres.';
  if (!/^[\p{L}\p{N}_.\- ]+$/u.test(n)) return 'Use apenas letras, números, espaço, ponto, hífen ou sublinhado.';
  const f = foldText(n).replace(/[^a-z0-9]/g, '');
  if (RESERVED_NICK.some((r) => f.includes(r))) return 'O apelido não pode se passar pela equipe da plataforma.';
  if (containsForbidden(n, forbidden)) return 'O apelido contém termos não permitidos.';
  return null;
}

export function ageFrom(birthdate, at = new Date()) {
  const d = new Date(`${birthdate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  let age = at.getFullYear() - d.getFullYear();
  const m = at.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < d.getDate())) age--;
  return age;
}

/** Mascara e-mail para logs (RNF-059). */
export const maskEmail = (e) => String(e).replace(/^(.).*?(.)?@(.).*$/, (_, a, b, c) => `${a}***${b || ''}@${c}***`);

/** Log estruturado com correlação (RNF-080). */
export function log(level, msg, fields = {}) {
  const rec = { t: new Date().toISOString(), level, msg, ...fields };
  if (process.env.TRUCO_LOG !== 'off') (level === 'error' ? console.error : console.log)(JSON.stringify(rec));
}

/** "Envio" de e-mails transacionais (RF-171): grava na caixa de saída local e exibe no console. */
export function makeMailer(dataDir) {
  const outbox = join(dataDir, 'outbox.jsonl');
  return function sendMail(to, subject, text) {
    appendFileSync(outbox, JSON.stringify({ at: new Date().toISOString(), to, subject, text }) + '\n');
    if (process.env.TRUCO_LOG !== 'off') console.log(`\n📧  E-mail para ${to}\n    Assunto: ${subject}\n    ${text.replace(/\n/g, '\n    ')}\n`);
  };
}
