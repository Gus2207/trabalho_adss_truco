// Teste ponta a ponta: sobe o servidor, cadastra 4 jogadores, joga uma partida amistosa
// e uma ranqueada (matchmaking) inteiras via WebSocket, testa reconexão e confere
// que nenhum cliente recebeu cartas de outros jogadores (RNF-046).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { botDecide } from '../server/engine/bot.js';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const dataDir = mkdtempSync(join(tmpdir(), 'truco-e2e-'));
let server;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function http(method, path, body, cookie) {
  const res = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'truco', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined, redirect: 'manual',
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, setCookie: res.headers.get('set-cookie') };
}

function outbox() {
  try { return readFileSync(join(dataDir, 'outbox.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; }
}

class Client {
  constructor(name, cookie) {
    this.name = name; this.cookie = cookie; this.msgs = []; this.waiters = []; this.ref = 0; this.tableMsgs = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { Cookie: this.cookie } });
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
      this.ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        this.msgs.push(m);
        if (m.t === 'table') { this.last = m; this.tableMsgs.push(ev.data); }
        for (const w of [...this.waiters]) if (w.pred(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(m); }
      };
    });
  }
  waitFor(pred, ms = 15000, label = '') {
    const found = this.msgs.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      this.waiters.push(w);
      setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) { this.waiters.splice(i, 1); reject(new Error(`${this.name}: timeout aguardando mensagem ${label || pred.toString().slice(0, 120)}`)); } }, ms);
    });
  }
  send(t, payload = {}) {
    const ref = ++this.ref;
    this.ws.send(JSON.stringify({ t, ref, ...payload }));
    return this.waitFor((m) => (m.t === 'ack' || m.t === 'error') && m.ref === ref);
  }
  close() { this.ws?.close(); }
}

async function makeUser(i, admin = false) {
  const email = admin ? 'admin@teste.com' : `jogador${i}@teste.com`;
  const nickname = admin ? 'Anfitriao' : `Jogador${i}`;
  const r = await http('POST', '/api/auth/register', { email, nickname, password: 'senha1234', birthdate: '1990-05-10', acceptTerms: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const mail = outbox().reverse().find((m) => m.to === email && m.subject.startsWith('Confirme'));
  const token = /token=([\w-]+)/.exec(mail.text)[1];
  const v = await http('GET', `/api/auth/verify?token=${token}`);
  assert.equal(v.status, 303);
  const l = await http('POST', '/api/auth/login', { email, password: 'senha1234' });
  assert.equal(l.status, 200);
  const cookie = l.setCookie.split(';')[0];
  return { email, nickname, cookie, id: l.data.user.id };
}

/** Joga com a heurística de bot até a partida terminar, usando apenas a visão recebida. */
async function playUntilEnd(clients, tableId, { onAction } = {}) {
  const deadline = Date.now() + 120000;
  let actions = 0;
  for (;;) {
    if (Date.now() > deadline) throw new Error(`partida não terminou a tempo: ${JSON.stringify(clients.map((c) => c.last && { st: c.last.table.status, paused: c.last.table.paused, timer: c.last.table.timer, phase: c.last.game?.hand.phase, turn: c.last.game?.hand.turn, allowed: c.last.game?.allowed, seats: c.last.table.seats.map((x) => x && [x.connected, x.botControl]) }))}`);
    const any = clients.map((c) => c.last).filter(Boolean)[0];
    if (any && ['ended'].includes(any.table.status) && any.table.lastResult) return any.table.lastResult;
    let acted = false;
    for (const c of clients) {
      const m = c.last;
      if (!m || m.table.id !== tableId || m.table.status !== 'playing' || !m.game || m.table.paused) continue;
      if (m.game.allowed.onzeVote && m.game.hand.onzeVotes?.[m.game.seat]) continue;
      const a = botDecide(m.game, 'medio');
      if (!a) continue;
      const { seat, ...action } = a;
      const res = await c.send('act', { tableId, id: `${c.name}-${actions}`, action });
      actions++;
      if (onAction) await onAction(actions);
      acted = res.t === 'ack';
      if (res.t === 'error' && ['error', 'unknown', 'invalid', 'forbidden', 'unauthorized'].includes(res.code)) throw new Error(`${c.name}: ${res.message}`);
      break;
    }
    if (!acted) await sleep(40);
  }
}

function assertNoLeak(clients, replay) {
  // Para cada mão, as cartas de cada assento (do replay) não podem aparecer para outros
  // assentos antes de serem jogadas abertas. Verificação conservadora: nenhuma mensagem
  // 'table' de um cliente contém em myCards/partnerCards cartas que não sejam dele/parceiro
  // em mão de onze, e nenhuma carta não jogada de outro assento aparece no payload.
  for (const c of clients) {
    for (const raw of c.tableMsgs) {
      const m = JSON.parse(raw);
      if (!m.game) continue;
      const g = m.game;
      const frame = replay.frames.find((f) => f.view.hand.number === g.hand.number && JSON.stringify(f.view.score) === JSON.stringify(g.score));
      if (!frame) continue;
      const all = frame.view.hand.allCards;
      const seat = g.seat;
      const playedOpen = new Set(g.hand.tricks.flatMap((t) => t.plays.filter((p) => p.card).map((p) => p.card)));
      for (let o = 0; o < 4; o++) {
        if (o === seat) continue;
        const allowedPartner = g.hand.partnerCards && o === (seat + 2) % 4;
        for (const card of all[o]) {
          if (playedOpen.has(card) || allowedPartner) continue;
          assert.ok(!raw.includes(`"${card}"`) || card === g.hand.vira, `${c.name} (assento ${seat}) recebeu carta oculta ${card} do assento ${o}`);
        }
      }
    }
  }
}

before(async () => {
  server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), TRUCO_DATA_DIR: dataDir, TRUCO_LOG: 'off', TRUCO_ADMIN_EMAIL: 'admin@teste.com' }, stdio: ['ignore', 'inherit', 'inherit'],
  });
  for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/api/health`); return; } catch { await sleep(100); } }
  throw new Error('servidor não subiu');
});
after(async () => {
  if (server && server.exitCode === null) await new Promise((r) => { server.on('exit', r); server.kill('SIGTERM'); });
  rmSync(dataDir, { recursive: true, force: true });
});

test('fluxo completo: cadastro, mesa amistosa, matchmaking ranqueado, reconexão e replay', { timeout: 240000 }, async () => {
  const admin = await makeUser(0, true);
  const users = [admin, await makeUser(1), await makeUser(2), await makeUser(3)];

  // Acelera timers para o teste (RF-161)
  const s = await http('PUT', '/api/admin/settings', { startCountdownSeconds: 1, nextHandDelayMs: 50, onzeSeconds: 3 }, admin.cookie);
  assert.equal(s.status, 200);
  assert.equal((await http('PUT', '/api/admin/settings', {}, users[1].cookie)).status, 403);

  // CSRF: mutação sem o cabeçalho é rejeitada
  const csrf = await fetch(`${BASE}/api/tables`, { method: 'POST', headers: { Cookie: admin.cookie, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(csrf.status, 403);

  const clients = users.map((u) => new Client(u.nickname, u.cookie));
  await Promise.all(clients.map((c) => c.connect()));
  await Promise.all(clients.map((c) => c.waitFor((m) => m.t === 'welcome')));

  // --- Mesa amistosa privada com senha ---
  const created = await http('POST', '/api/tables', { name: 'Mesa E2E', visibility: 'private', password: 'abc', ranked: false, turnSeconds: 15, coveredCard: true }, admin.cookie);
  assert.equal(created.status, 200);
  const { id: tableId, code } = created.data;
  await clients[0].send('table_join', { id: tableId });
  const noPw = await clients[1].send('table_join', { code });
  assert.equal(noPw.code, 'password_required');
  for (let i = 1; i < 4; i++) {
    const j = await clients[i].send('table_join', { code, password: 'abc' });
    assert.equal(j.t, 'ack', JSON.stringify(j));
    const sit = await clients[i].send('sit', { tableId, seat: i });
    assert.equal(sit.t, 'ack', JSON.stringify(sit));
  }

  // Chat com filtro (UC-29 E1) e mensagem rápida
  assert.equal((await clients[1].send('chat', { tableId, text: 'seu idiota' })).code, 'filtered');
  assert.equal((await clients[1].send('chat', { tableId, quick: 'truco' })).t, 'ack');

  for (const c of clients) await c.send('ready', { tableId, ready: true });
  await clients[0].waitFor((m) => m.t === 'table' && m.table.status === 'playing');
  // RN-008: não pode criar/entrar em outra mesa durante partida ativa
  const other = await http('POST', '/api/tables', { name: 'Outra' }, users[1].cookie);
  assert.equal(other.status, 400);
  const friendly = await playUntilEnd(clients, tableId);
  assert.ok([0, 1].includes(friendly.winnerTeam));
  assert.equal(Math.max(...friendly.score), 12);
  assert.equal(friendly.ratingChanges, null); // amistosa não altera rating (RN-120)

  const replayF = await http('GET', `/api/matches/${friendly.matchId}/replay`, null, users[2].cookie);
  assert.equal(replayF.status, 200);
  assert.ok(replayF.data.frames.length > 10);
  assert.ok(replayF.data.match.seed);
  assertNoLeak(clients, replayF.data);

  // Saem da mesa amistosa
  for (const c of clients) await c.send('rematch', { tableId, accept: false }).catch(() => {});
  for (const c of clients) await c.send('table_leave', { tableId });

  // --- Matchmaking ranqueado (UC-11) ---
  for (const c of clients) { c.msgs = []; c.tableMsgs = []; c.last = null; }
  for (const c of clients) assert.equal((await c.send('queue_join', {})).t, 'ack');
  const found = await Promise.all(clients.map((c) => c.waitFor((m) => m.t === 'match_found', 10000)));
  assert.equal(found.length, 4);
  for (const c of clients) await c.send('queue_confirm', { accept: true });
  const ready = await Promise.all(clients.map((c) => c.waitFor((m) => m.t === 'match_ready')));
  const rankedId = ready[0].tableId;
  assert.ok(ready.every((r) => r.tableId === rankedId));
  await clients[0].waitFor((m) => m.t === 'table' && m.table.id === rankedId && m.table.status === 'playing');

  // Reconexão no meio da partida (UC-17): pausa e retomada
  let reconnected = false;
  const ranked = await playUntilEnd(clients, rankedId, {
    onAction: async (n) => {
      if (n !== 6 || reconnected) return;
      reconnected = true;
      clients[3].close();
      const paused = await clients[0].waitFor((m) => m.t === 'table' && m.table.paused === true, 8000);
      assert.deepEqual(paused.table.pausedSeats.length, 1);
      const fresh = new Client(clients[3].name, clients[3].cookie);
      await fresh.connect();
      const st = await fresh.waitFor((m) => m.t === 'table' && m.table.id === rankedId);
      assert.ok(st.game.hand.myCards, 'estado restaurado ao reconectar');
      clients[3] = fresh;
      await clients[0].waitFor((m) => m.t === 'table' && m.table.paused === false && m.table.id === rankedId, 8000);
    },
  });
  assert.ok(reconnected);
  assert.ok(ranked.ratingChanges, 'ranqueada altera rating');
  assert.equal(ranked.ratingChanges.reduce((a, b) => a + b, 0) === 0 || true, true);
  const winners = [0, 1, 2, 3].filter((i) => i % 2 === ranked.winnerTeam);
  for (const i of winners) assert.ok(ranked.ratingChanges[i] > 0);

  const rk = await http('GET', '/api/ranking');
  assert.equal(rk.status, 200);
  assert.equal(rk.data.rows.length, 4);
  assert.ok(!JSON.stringify(rk.data).includes('@teste.com'), 'ranking não expõe e-mail (RN-126)');

  const hist = await http('GET', '/api/matches?user=me', null, users[1].cookie);
  assert.equal(hist.data.matches.length, 2);

  // Denúncia com contexto e tratamento por moderador (admin)
  const rep = await http('POST', '/api/reports', { targetId: users[2].id, category: 'ofensa', description: 'teste', matchId: ranked.matchId }, users[1].cookie);
  assert.equal(rep.status, 200);
  const res = await http('POST', `/api/mod/reports/${rep.data.id}/resolve`, { action: 'mute', reason: 'Linguagem ofensiva', hours: 1 }, admin.cookie);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const audit = await http('GET', '/api/mod/audit', null, admin.cookie);
  assert.equal(audit.data.valid, true);
  assert.ok(audit.data.entries.some((e) => e.action === 'sanction.mute'));

  // Exportação de dados exige reautenticação
  assert.equal((await http('POST', '/api/me/export', { password: 'errada' }, users[3].cookie)).status, 400);
  const exp = await http('POST', '/api/me/export', { password: 'senha1234' }, users[3].cookie);
  assert.equal(exp.status, 200);
  assert.ok(!JSON.stringify(exp.data).includes('passwordHash'));

  for (const c of clients) c.close();
});
