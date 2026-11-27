import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyAction, decideHand, viewFor, replay, weakestCardIndex } from '../server/engine/engine.js';
import { strength, manilhaFor, createDeck, RANKS } from '../server/engine/cards.js';
import { shuffledDeck } from '../server/engine/rng.js';

/** Monta uma mão controlada: cartas por assento, vira e jogador "mão". */
function setup({ cards, vira = '4O', dealer = 3, score = [0, 0], config = {} }) {
  const s = createMatch({ seed: 'teste', config });
  s.score = [...score];
  s.dealer = dealer;
  const mao = (dealer + 1) % 4;
  Object.assign(s.hand, {
    dealer, mao, cards, played: cards.map(() => [false, false, false]), vira, manilha: manilhaFor(vira),
    tricks: [{ leader: mao, plays: [], result: null, winnerSeat: null }], results: [], turn: mao,
  });
  return s;
}
const ok = (s, a) => { const r = applyAction(s, a); assert.equal(r.ok, true, r.error?.message); return r; };
const no = (s, a, code) => { const r = applyAction(s, a); assert.equal(r.ok, false); if (code) assert.equal(r.error.code, code); };
/** Joga uma carta (por id) de cada assento, a partir de quem está na vez. */
function playTrick(s, ...ids) {
  for (const id of ids) {
    const seat = s.hand.turn;
    const index = s.hand.cards[seat].indexOf(id);
    ok(s, { type: 'play', seat, index });
  }
}

test('baralho de 40 cartas e ordem de força (RN-010, RN-012)', () => {
  const d = createDeck();
  assert.equal(d.length, 40);
  assert.equal(new Set(d).size, 40);
  assert.ok(!d.some((c) => /^(8|9|10)/.test(c)));
  for (let i = 1; i < RANKS.length; i++) assert.ok(strength(RANKS[i] + 'O', 'X') > strength(RANKS[i - 1] + 'P', 'X'));
});

test('manilha cíclica e ordem dos naipes (RN-014, RN-016, RN-018)', () => {
  assert.equal(manilhaFor('3P'), '4');
  assert.equal(manilhaFor('7C'), 'Q');
  const m = '5';
  assert.ok(strength('5P', m) > strength('5C', m));
  assert.ok(strength('5C', m) > strength('5E', m));
  assert.ok(strength('5E', m) > strength('5O', m));
  assert.ok(strength('5O', m) > strength('3P', m));
  // a carta do mesmo valor da vira é comum
  assert.equal(strength('4P', m), 0);
});

test('tabela de resolução da mão (RN-038a–g)', () => {
  assert.equal(decideHand([0, 0], 0, 'mao'), 0); // a
  assert.equal(decideHand(['T', 1], 0, 'mao'), 1); // b
  assert.equal(decideHand(['T', 'T'], 0, 'mao'), null); // c (indefinida)
  assert.equal(decideHand(['T', 'T', 1], 0, 'mao'), 1); // c
  assert.equal(decideHand([0, 'T'], 1, 'mao'), 0); // d
  assert.equal(decideHand([0, 1], 0, 'mao'), null); // e (indefinida)
  assert.equal(decideHand([0, 1, 1], 0, 'mao'), 1); // e
  assert.equal(decideHand([1, 0, 'T'], 0, 'mao'), 1); // f
  assert.equal(decideHand(['T', 'T', 'T'], 1, 'mao'), 1); // g padrão
  assert.equal(decideHand(['T', 'T', 'T'], 1, 'none'), 'none'); // g alternativa
  assert.equal(decideHand([0], 0, 'mao'), null);
});

test('vaza: mais forte vence, empate entre duplas embucha, parceiros vencem (RN-032, RN-033)', () => {
  // vira 4 → manilha 5. mão = assento 0.
  const s = setup({ cards: [['KP', '3P', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  playTrick(s, 'KP', 'KC', '7E', 'QO'); // K x K entre duplas diferentes → empate
  assert.equal(s.hand.results[0], 'T');
  assert.equal(s.hand.turn, 0); // RN-034: quem iniciou a vaza empatada
  playTrick(s, '6P', '7C', 'QE', 'JO'); // J (assento 3) vence
  assert.equal(s.hand.phase, 'ended'); // 038b
  assert.equal(s.hand.winnerTeam, 1);
  assert.deepEqual(s.score, [0, 1]);

  const p = setup({ cards: [['3P', 'KP', '6P'], ['KC', '7C', '6C'], ['3E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  playTrick(p, '3P', 'KC', '3E', 'QO'); // 3 x 3 entre parceiros → dupla A vence
  assert.equal(p.hand.results[0], 0);
  assert.equal(p.hand.tricks[0].winnerSeat, 0);
});

test('encerramento antecipado e cartas não reveladas (RN-036)', () => {
  const s = setup({ cards: [['5P', '5C', '4P'], ['4C', '6C', '7C'], ['4E', '6E', '7E'], ['4O', '6O', '7O']] });
  playTrick(s, '5P', '4C', '4E', '4O');
  playTrick(s, '5C', '6C', '6E', '6O');
  assert.equal(s.hand.phase, 'ended');
  assert.equal(s.hand.tricks.length, 2);
  const v = viewFor(s, 1);
  assert.ok(!JSON.stringify(v).includes('7O'));
});

test('validações de jogada (RN-037)', () => {
  const s = setup({ cards: [['KP', '3P', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  no(s, { type: 'play', seat: 1, index: 0 }, 'turn');
  no(s, { type: 'play', seat: 0, index: 5 }, 'card');
  ok(s, { type: 'play', seat: 0, index: 0 });
  no(s, { type: 'play', seat: 1, index: 9 }, 'card');
  ok(s, { type: 'raise', seat: 1 });
  no(s, { type: 'play', seat: 1, index: 0 }, 'pending');
});

test('escada de truco com contra-aumento e corrida (RN-041 a RN-047)', () => {
  const s = setup({ cards: [['KP', '3P', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  // Exemplo do documento: A pede truco, B pede seis, A pede nove, B corre → A ganha 6.
  ok(s, { type: 'raise', seat: 0 });
  no(s, { type: 'respond', seat: 2, answer: 'accept' }, 'own_request');
  ok(s, { type: 'respond', seat: 3, answer: 'raise' });
  assert.equal(s.hand.value, 3);
  ok(s, { type: 'respond', seat: 2, answer: 'raise' });
  assert.equal(s.hand.value, 6);
  assert.equal(s.hand.pending.proposed, 9);
  ok(s, { type: 'respond', seat: 1, answer: 'run' });
  assert.deepEqual(s.score, [6, 0]);
});

test('truco recusado vale 1; mesma dupla não pede duas vezes; só na vez (RN-042, RN-043, RN-046)', () => {
  const s = setup({ cards: [['KP', '3P', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  no(s, { type: 'raise', seat: 1 }, 'turn');
  ok(s, { type: 'raise', seat: 0 });
  ok(s, { type: 'respond', seat: 1, answer: 'accept' });
  assert.equal(s.hand.value, 3);
  assert.equal(s.hand.turn, 0); // a vez volta a quem a detinha
  no(s, { type: 'raise', seat: 0 }, 'same_team');
  ok(s, { type: 'play', seat: 0, index: 0 });
  ok(s, { type: 'raise', seat: 1 });
  ok(s, { type: 'respond', seat: 0, answer: 'run' });
  assert.deepEqual(s.score, [0, 3]);

  const t = setup({ cards: [['KP', '3P', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  ok(t, { type: 'raise', seat: 0 });
  ok(t, { type: 'respond', seat: 3, answer: 'run' });
  assert.deepEqual(t.score, [1, 0]);
});

test('não há aumento acima de 12 (RN-050) e placar limitado a 12 (RN-053)', () => {
  const s = setup({ score: [10, 0], cards: [['5P', '5C', '4P'], ['4C', '6C', '7C'], ['4E', '6E', '7E'], ['4O', '6O', '7O']] });
  ok(s, { type: 'raise', seat: 0 });
  ok(s, { type: 'respond', seat: 1, answer: 'raise' });
  ok(s, { type: 'respond', seat: 0, answer: 'raise' });
  const r = applyAction(s, { type: 'respond', seat: 1, answer: 'raise' });
  assert.equal(r.ok, true);
  assert.equal(s.hand.pending.proposed, 12);
  no(s, { type: 'respond', seat: 0, answer: 'raise' }, 'max');
  ok(s, { type: 'respond', seat: 2, answer: 'accept' });
  assert.equal(s.hand.value, 12);
  playTrick(s, '5P', '4C', '4E', '4O');
  playTrick(s, '5C', '6C', '6E', '6O');
  assert.deepEqual(s.score, [12, 0]);
  assert.equal(s.status, 'finished');
  assert.equal(s.winnerTeam, 0);
});

test('mão de onze: só a dupla de 11 vê as cartas do parceiro e decide por consenso (RN-060 a RN-064)', () => {
  const s = createMatch({ seed: 'onze' });
  s.score = [11, 4];
  s.hand.phase = 'ended';
  ok(s, { type: 'next_hand' });
  assert.equal(s.hand.kind, 'onze');
  assert.equal(s.hand.phase, 'onze_decision');
  const p0 = viewFor(s, 0);
  assert.deepEqual(p0.hand.partnerCards, s.hand.cards[2]);
  assert.equal(viewFor(s, 1).hand.partnerCards, null);
  no(s, { type: 'onze_vote', seat: 1, vote: 'play' }, 'team');
  ok(s, { type: 'onze_vote', seat: 0, vote: 'play' });
  ok(s, { type: 'onze_vote', seat: 2, vote: 'run' });
  assert.equal(s.hand.phase, 'onze_decision'); // divergentes: aguarda
  ok(s, { type: 'onze_vote', seat: 2, vote: 'play' });
  assert.equal(s.hand.value, 3);
  assert.equal(viewFor(s, 0).hand.partnerCards, null); // oculta ao iniciar
  no(s, { type: 'raise', seat: s.hand.turn }, 'fixed');

  const r = createMatch({ seed: 'onze2' });
  r.score = [3, 11];
  r.hand.phase = 'ended';
  ok(r, { type: 'next_hand' });
  ok(r, { type: 'onze_timeout' });
  assert.deepEqual(r.score, [4, 11]);
});

test('mão de ferro: cartas ocultas ao próprio jogador, vale 1 e decide a partida (RN-065, RN-066)', () => {
  const s = createMatch({ seed: 'ferro' });
  s.score = [11, 11];
  s.hand.phase = 'ended';
  ok(s, { type: 'next_hand' });
  assert.equal(s.hand.kind, 'ferro');
  const v = viewFor(s, s.hand.turn);
  assert.ok(v.hand.myCards.every((c) => c.card === null));
  assert.ok(v.hand.vira);
  no(s, { type: 'raise', seat: s.hand.turn }, 'fixed');
  let guard = 0;
  while (s.status === 'playing' && guard++ < 20) {
    if (s.hand.phase === 'ended') { ok(s, { type: 'next_hand' }); continue; }
    const seat = s.hand.turn;
    ok(s, { type: 'play', seat, index: weakestCardIndex(s, seat) });
  }
  assert.equal(s.status, 'finished');
  assert.equal(Math.max(...s.score), 12);
});

test('carta coberta: proibida na 1ª vaza, sem força depois (RN-039)', () => {
  const s = setup({ config: { coveredCard: true }, cards: [['3P', 'KP', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  no(s, { type: 'play', seat: 0, index: 0, covered: true }, 'covered');
  playTrick(s, '3P', 'KC', '7E', 'QO'); // A vence
  ok(s, { type: 'play', seat: 0, index: 1, covered: true });
  assert.equal(viewFor(s, 1).hand.tricks[1].plays[0].card, null);
  assert.equal(viewFor(s, 0).hand.tricks[1].plays[0].card, 'KP');
  ok(s, { type: 'play', seat: 1, index: 2 }); // 6C aberta vence a coberta
  ok(s, { type: 'play', seat: 2, index: 2, covered: true });
  ok(s, { type: 'play', seat: 3, index: 2, covered: true });
  assert.equal(s.hand.results[1], 1);
  const off = setup({ cards: [['3P', 'KP', '6P'], ['KC', '7C', '6C'], ['7E', '2E', 'QE'], ['QO', 'JO', '6O']] });
  playTrick(off, '3P', 'KC', '7E', 'QO');
  no(off, { type: 'play', seat: 0, index: 1, covered: true }, 'covered');
});

test('visão do jogador não vaza cartas alheias (RN-021, RN-023, RNF-046)', () => {
  const s = createMatch({ seed: 'vazamento' });
  for (let seat = 0; seat < 4; seat++) {
    const json = JSON.stringify(viewFor(s, seat));
    for (let o = 0; o < 4; o++) {
      if (o === seat) continue;
      for (const c of s.hand.cards[o]) assert.ok(!json.includes(`"${c}"`), `assento ${seat} viu ${c}`);
    }
  }
  const spec = JSON.stringify(viewFor(s, null));
  for (const hand of s.hand.cards) for (const c of hand) assert.ok(!spec.includes(`"${c}"`));
});

test('motor determinístico: replay reproduz o estado (RNF-050)', () => {
  const s = createMatch({ seed: 'det' });
  const log = [];
  let n = 0;
  while (s.status === 'playing' && n++ < 2000) {
    let a;
    if (s.hand.phase === 'ended') a = { type: 'next_hand' };
    else if (s.hand.phase === 'onze_decision') a = { type: 'onze_timeout' };
    else a = { type: 'play', seat: s.hand.turn, index: weakestCardIndex(s, s.hand.turn) };
    ok(s, a);
    log.push(a);
  }
  const r = replay('det', {}, log);
  assert.deepEqual(r, s);
});

test('distribuição uniforme do embaralhamento (qui-quadrado, RNF-048)', () => {
  // Conta em que posição cada carta cai; 40×40 células.
  const N = 100000;
  const counts = Array.from({ length: 40 }, () => new Array(40).fill(0));
  const deck = createDeck();
  const idx = Object.fromEntries(deck.map((c, i) => [c, i]));
  for (let h = 1; h <= N; h++) shuffledDeck('qui', h).forEach((c, pos) => counts[idx[c]][pos]++);
  const expected = N / 40;
  let chi = 0;
  for (const row of counts) for (const o of row) chi += (o - expected) ** 2 / expected;
  // gl = 39*39 = 1521; limite p=0,001 ≈ 1702
  assert.ok(chi < 1702, `qui-quadrado alto: ${chi.toFixed(1)}`);
});
