// Promove um usuário existente a administrador (ou moderador).
// Uso: npm run make-admin -- email@exemplo.com [admin|moderator]
// Pare o servidor antes de rodar, para não haver escrita concorrente no banco.
import { Store } from '../server/lib/db.js';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [email, role = 'admin'] = process.argv.slice(2);
if (!email || !['admin', 'moderator', 'player'].includes(role)) {
  console.error('Uso: npm run make-admin -- email@exemplo.com [admin|moderator|player]');
  process.exit(1);
}
const store = new Store(resolve(process.env.TRUCO_DATA_DIR || join(ROOT, 'data')));
const user = Object.values(store.d.users).find((u) => u.email === email.trim().toLowerCase());
if (!user) { console.error(`Usuário com e-mail ${email} não encontrado. Cadastre-se primeiro.`); process.exit(1); }
const before = user.role;
user.role = role;
store.saveNow();
store.audit({ actor: 'cli', action: 'user.role', target: user.id, before, after: role });
console.log(`✔ ${user.nickname} agora é ${role}.`);
