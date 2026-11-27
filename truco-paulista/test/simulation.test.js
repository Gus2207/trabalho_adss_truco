// Simulação de partidas completas bot contra bot (RNF-093): 10.000 partidas sem violação de regras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, applyAction, viewFor, replay } from '../server/engine/engine.js';
import { botDecide, BOT_LEVELS } from '../server/engine/bot.js';
import { newSeed } from '../server/engine/rng.js';

const MATCHES = Number(process.env.SIM_MATCHES || 10000);

function simulate(seed, config, levels) {
  const s = createMatch({ seed, config });
  const log = [];
  let steps = 0;
  while (s.status === 'playing') {
    if (++steps > 5000) throw new Error('partida não terminou');
    let action = null;
    if (s.hand.phase === 'ended') action = { type: 'next_hand' };
    else if (s.hand.phase === 'onze_decision') {
      // Cada membro vota uma vez; votos divergentes expiram como "correr" (RN-062).
      const t = s.hand.onzeTeam;
      const waiting = [t, t + 2].find((x) => !(x in s.hand.onzeVotes));
      action = waiting !== undefined ? botDecide(viewFor(s, waiting), levels[waiting]) : { type: 'onze_timeout' };
    } else {
      for (let seat = 0; seat < 4 && !action; seat++) action = botDecide(viewFor(s, seat), levels[seat]);
    }
    const before = [...s.score];
    const r = applyAction(s, action);
    assert.ok(r.ok, `ação rejeitada: ${JSON.stringify(action)} → ${r.error?.message}`);
    log.push(action);
    // Invariantes
    assert.ok(s.score[0] <= 12 && s.score[1] <= 12);
    assert.ok(s.score[0] >= before[0] && s.score[1] >= before[1]);
    const gained = s.score[0] - before[0] + s.score[1] - before[1];
    assert.ok([0, 1, 3, 6, 9, 12].includes(gained) || Math.max(...s.score) === 12, `ganho inválido ${gained}`);
    assert.ok(s.hand.tricks.length <= 3);
    for (const t of s.hand.tricks) assert.ok(t.plays.length <= 4);
    // Ilegalidades devem ser rejeitadas sem alterar o estado
    if (s.status === 'playing' && s.hand.phase === 'playing') {
      const wrong = (s.hand.turn + 1) % 4;
      const snapshot = JSON.stringify(s);
      assert.equal(applyAction(s, { type: 'play', seat: wrong, index: 0 }).ok, false);
      assert.equal(JSON.stringify(s), snapshot);
    }
  }
  return { state: s, log };
}

test(`${MATCHES} partidas simuladas sem violação de regras`, () => {
  let finished = 0;
  const wins = [0, 0];
  for (let i = 0; i < MATCHES; i++) {
    const seed = newSeed();
    const config = { coveredCard: i % 3 === 0, allTieRule: i % 2 ? 'mao' : 'none' };
    const levels = [0, 1, 2, 3].map((k) => BOT_LEVELS[(i + k) % BOT_LEVELS.length]);
    const { state, log } = simulate(seed, config, levels);
    assert.equal(state.status, 'finished');
    assert.equal(state.score[state.winnerTeam], 12);
    wins[state.winnerTeam]++;
    finished++;
    if (i % 500 === 0) assert.deepEqual(replay(seed, config, log), state); // determinismo
  }
  assert.equal(finished, MATCHES);
  assert.ok(wins[0] > 0 && wins[1] > 0);
});
