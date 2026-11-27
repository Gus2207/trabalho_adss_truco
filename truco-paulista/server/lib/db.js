// Persistência em arquivos JSON com escrita atômica (tmp + rename).
// Adequada à v1 de demonstração/desenvolvimento; em produção, substituir por banco
// relacional mantendo a mesma interface (ver README → "Caminho para produção").
import { mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const EMPTY = () => ({
  users: {},
  sessions: {},
  tokens: {}, // verificação de e-mail, recuperação de senha, consentimento parental
  tables: {}, // snapshots de mesas ativas (recuperação após reinício, RNF-023)
  matchIndex: {}, // resumo de partidas concluídas; o log completo fica em matches/<id>.json
  reports: {},
  sanctions: {},
  friendships: {}, // chave "idA|idB" (ordenada) → { a, b, status, requestedBy, at }
  blocks: {}, // userId → { mute: [ids], block: [ids] }
  notifications: {}, // userId → [ ... ]
  settings: {},
  announcements: [],
  bannedEmails: [], // hashes de e-mails banidos (RN-137)
  counters: { matchesFinished: 0, matchesStarted: 0, abandons: 0 },
});

export class Store {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.matchesDir = join(dir, 'matches');
    mkdirSync(this.matchesDir, { recursive: true });
    this.file = join(dir, 'db.json');
    this.auditFile = join(dir, 'audit.log.jsonl');
    this.data = EMPTY();
    if (existsSync(this.file)) {
      const loaded = JSON.parse(readFileSync(this.file, 'utf8'));
      this.data = { ...EMPTY(), ...loaded };
    }
    this.timer = null;
    this.lastAuditHash = this.#lastHash();
  }

  get d() { return this.data; }

  /** Agenda gravação (debounce curto; RPO ≤ 5 s — RNF-024). */
  save() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.saveNow(); }, 150);
  }

  saveNow() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data));
    renameSync(tmp, this.file);
  }

  // --- Log imutável de moderação/administração (RNF-033): append-only com encadeamento de hash ---
  #lastHash() {
    if (!existsSync(this.auditFile)) return 'genesis';
    const lines = readFileSync(this.auditFile, 'utf8').trim().split('\n').filter(Boolean);
    if (!lines.length) return 'genesis';
    return JSON.parse(lines[lines.length - 1]).hash;
  }

  audit(entry) {
    const rec = { at: new Date().toISOString(), ...entry, prev: this.lastAuditHash };
    rec.hash = createHash('sha256').update(JSON.stringify(rec)).digest('hex');
    appendFileSync(this.auditFile, JSON.stringify(rec) + '\n');
    this.lastAuditHash = rec.hash;
    return rec;
  }

  readAudit(limit = 200) {
    if (!existsSync(this.auditFile)) return { entries: [], valid: true };
    const lines = readFileSync(this.auditFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    let prev = 'genesis';
    let valid = true;
    for (const rec of lines) {
      const { hash, ...rest } = rec;
      if (rec.prev !== prev || createHash('sha256').update(JSON.stringify(rest)).digest('hex') !== hash) valid = false;
      prev = hash;
    }
    return { entries: lines.slice(-limit).reverse(), valid };
  }

  // --- Partidas concluídas ---
  saveMatch(record) {
    writeFileSync(join(this.matchesDir, `${record.id}.json`), JSON.stringify(record));
  }

  loadMatch(id) {
    if (!/^[\w-]+$/.test(id)) return null;
    const f = join(this.matchesDir, `${id}.json`);
    if (!existsSync(f)) return null;
    return JSON.parse(readFileSync(f, 'utf8'));
  }

  listMatchFiles() {
    return readdirSync(this.matchesDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  }
}
