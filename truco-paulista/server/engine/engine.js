// Motor de regras do Truco Paulista em duplas.
// Módulo puro e determinístico (RNF-050, RNF-090): sem rede, banco ou relógio.
// Dados a semente e a sequência de ações, o estado final é sempre o mesmo.
import {
  strength, manilhaFor, nextValue, teamOf, partnerOf, nextSeat, COVERED,
} from './cards.js';
import { shuffledDeck, firstDealer } from './rng.js';

export const DEFAULT_CONFIG = Object.freeze({
  allTieRule: 'mao', // RN-038g: 'mao' (dupla do jogador mão) | 'none' (ninguém pontua)
  coveredCard: false, // RN-039
});

const fail = (code, message) => ({ ok: false, error: { code, message } });

// ---------------------------------------------------------------------------
// Criação da partida e distribuição
// ---------------------------------------------------------------------------

export function createMatch({ seed, config = {} }) {
  const state = {
    config: { ...DEFAULT_CONFIG, ...config },
    seed,
    score: [0, 0],
    handNumber: 0,
    dealer: firstDealer(seed), // RN-020
    status: 'playing',
    winnerTeam: null,
    endReason: null,
    hand: null,
    version: 0,
  };
  dealHand(state, []);
  return state;
}

function dealHand(state, events) {
  state.handNumber += 1;
  const deck = shuffledDeck(state.seed, state.handNumber);
  const dealer = state.dealer;
  const mao = nextSeat(dealer); // RN-022
  const cards = [[], [], [], []];
  // Distribui uma carta por vez a partir do jogador seguinte ao carteador.
  let p = 0;
  for (let round = 0; round < 3; round++) {
    for (let k = 1; k <= 4; k++) cards[(dealer + k) % 4].push(deck[p++]);
  }
  const vira = deck[p]; // RN-013
  const [a, b] = state.score;
  let kind = 'normal';
  let onzeTeam = null;
  if (a === 11 && b === 11) kind = 'ferro'; // RN-065
  else if (a === 11 || b === 11) { kind = 'onze'; onzeTeam = a === 11 ? 0 : 1; } // RN-060

  state.hand = {
    number: state.handNumber,
    dealer,
    mao,
    cards,
    played: cards.map(() => [false, false, false]),
    vira,
    manilha: manilhaFor(vira), // RN-014
    kind,
    onzeTeam,
    onzeVotes: {},
    phase: kind === 'onze' ? 'onze_decision' : 'playing',
    value: 1, // RN-040; mão de onze passa a 3 se a dupla jogar (RN-064)
    pending: null,
    lastRaiseTeam: null,
    tricks: [{ leader: mao, plays: [], result: null, winnerSeat: null }],
    results: [],
    turn: mao,
    winnerTeam: null,
    points: 0,
    endReason: null,
    history: [],
  };
  events.push({ type: 'new_hand', handNumber: state.handNumber, dealer, mao, kind, onzeTeam });
}

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

const currentTrick = (hand) => hand.tricks[hand.tricks.length - 1];

export function allowedActions(state, seat) {
  const none = { play: false, cover: false, raise: null, respond: null, onzeVote: false, nextHand: false };
  if (state.status !== 'playing' || seat == null) return none;
  const h = state.hand;
  const team = teamOf(seat);
  const out = { ...none };
  if (h.phase === 'playing' && h.turn === seat) {
    out.play = true;
    out.cover = state.config.coveredCard && h.tricks.length >= 2; // RN-039: só a partir da 2ª vaza
    if (h.kind === 'normal' && h.value < 12 && h.lastRaiseTeam !== team) out.raise = nextValue(h.value);
  }
  if (h.phase === 'awaiting_response' && team !== h.pending.byTeam) {
    out.respond = { accept: true, run: true, raise: nextValue(h.pending.proposed) };
  }
  if (h.phase === 'onze_decision' && team === h.onzeTeam) out.onzeVote = true;
  return out;
}

/** Índice da carta de menor força ainda na mão (jogada automática por timeout, RN-100). */
export function weakestCardIndex(state, seat) {
  const h = state.hand;
  const idx = [0, 1, 2].filter((i) => !h.played[seat][i]);
  if (!idx.length) return null;
  if (h.kind === 'ferro') return idx[0]; // UC-16 E1: primeira posição não jogada
  return idx.reduce((best, i) =>
    (strength(h.cards[seat][i], h.manilha) < strength(h.cards[seat][best], h.manilha) ? i : best), idx[0]);
}

/** Tabela de resolução da mão (RN-038a–g). Retorna 0, 1, 'none' ou null (indefinida). */
export function decideHand(results, maoTeam, allTieRule) {
  const [r1, r2, r3] = results;
  if (results.length < 2) return null;
  if (results.length === 2) {
    if (r1 !== 'T' && r1 === r2) return r1; // 038a
    if (r1 === 'T' && r2 !== 'T') return r2; // 038b
    if (r1 !== 'T' && r2 === 'T') return r1; // 038d
    return null; // 038c (duas empatadas) ou 038e (uma para cada)
  }
  if (r1 === 'T' && r2 === 'T') {
    if (r3 !== 'T') return r3; // 038c
    return allTieRule === 'none' ? 'none' : maoTeam; // 038g
  }
  if (r3 !== 'T') return r3; // 038e
  return r1; // 038f
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------

/**
 * Aplica uma ação ao estado (mutando-o) se for válida.
 * Ações: play {seat,index,covered?} · raise {seat} · respond {seat,answer:'accept'|'run'|'raise'}
 *        onze_vote {seat,vote:'play'|'run'} · onze_timeout · next_hand · forfeit {team}
 */
export function applyAction(state, action) {
  if (!action || typeof action.type !== 'string') return fail('invalid', 'Ação inválida.');
  if (state.status !== 'playing') return fail('finished', 'A partida já terminou.');
  const handler = HANDLERS[action.type];
  if (!handler) return fail('invalid', 'Ação desconhecida.');
  const events = [];
  const res = handler(state, action, events);
  if (res) return res;
  state.version += 1;
  return { ok: true, events };
}

const validSeat = (s) => Number.isInteger(s) && s >= 0 && s <= 3;

const HANDLERS = {
  play(state, { seat, index, covered = false }, events) {
    if (!validSeat(seat)) return fail('invalid', 'Assento inválido.');
    const h = state.hand;
    if (h.phase === 'awaiting_response') return fail('pending', 'Há um pedido de truco aguardando resposta.'); // RN-037/048
    if (h.phase !== 'playing') return fail('phase', 'Não é possível jogar agora.');
    if (h.turn !== seat) return fail('turn', 'Não é a sua vez.');
    if (!Number.isInteger(index) || index < 0 || index > 2 || h.played[seat][index]) {
      return fail('card', 'Essa carta não está na sua mão.');
    }
    covered = Boolean(covered);
    if (covered && !(state.config.coveredCard && h.tricks.length >= 2)) {
      return fail('covered', 'Carta coberta não é permitida agora.');
    }
    h.played[seat][index] = true; // RN-035: não pode ser retirada
    const card = h.cards[seat][index];
    const trick = currentTrick(h);
    trick.plays.push({ seat, index, card, covered });
    events.push({ type: 'card_played', seat, index, card, covered });
    if (trick.plays.length < 4) {
      h.turn = nextSeat(seat);
      return null;
    }
    resolveTrick(state, events);
    return null;
  },

  raise(state, { seat }, events) {
    if (!validSeat(seat)) return fail('invalid', 'Assento inválido.');
    const h = state.hand;
    if (h.kind !== 'normal') return fail('fixed', h.kind === 'onze' ? 'Não há truco na mão de onze.' : 'Não há truco na mão de ferro.'); // RN-049
    if (h.phase === 'awaiting_response') return fail('pending', 'Já existe um pedido aguardando resposta.');
    if (h.phase !== 'playing') return fail('phase', 'Não é possível pedir agora.');
    if (h.turn !== seat) return fail('turn', 'Só é possível pedir truco na sua vez.'); // RN-042
    const team = teamOf(seat);
    if (h.lastRaiseTeam === team) return fail('same_team', 'Sua dupla já fez o último pedido.'); // RN-043
    const proposed = nextValue(h.value);
    if (!proposed) return fail('max', 'A mão já vale 12 pontos.'); // RN-050
    h.pending = { proposed, byTeam: team, bySeat: seat, previous: h.value, resumeTurn: h.turn };
    h.lastRaiseTeam = team;
    h.phase = 'awaiting_response';
    h.history.push({ type: 'raise', seat, value: proposed });
    events.push({ type: 'raise', seat, team, value: proposed });
    return null;
  },

  respond(state, { seat, answer }, events) {
    if (!validSeat(seat)) return fail('invalid', 'Assento inválido.');
    const h = state.hand;
    if (h.phase !== 'awaiting_response') return fail('no_pending', 'Não há pedido para responder.');
    const team = teamOf(seat);
    if (team === h.pending.byTeam) return fail('own_request', 'O pedido é da sua dupla; aguarde a resposta.');
    const p = h.pending;
    if (answer === 'accept') { // RN-045
      h.value = p.proposed;
      h.pending = null;
      h.phase = 'playing';
      h.turn = p.resumeTurn;
      h.history.push({ type: 'accept', seat, value: h.value });
      events.push({ type: 'accept', seat, value: h.value });
      return null;
    }
    if (answer === 'run') { // RN-046
      h.history.push({ type: 'run', seat, value: p.previous });
      events.push({ type: 'run', seat, value: p.previous });
      h.pending = null;
      endHand(state, p.byTeam, p.previous, 'run', events);
      return null;
    }
    if (answer === 'raise') { // RN-047: aceita e propõe o degrau seguinte
      const next = nextValue(p.proposed);
      if (!next) return fail('max', 'Não há aumento acima de 12.');
      h.value = p.proposed;
      h.pending = { proposed: next, byTeam: team, bySeat: seat, previous: h.value, resumeTurn: p.resumeTurn };
      h.lastRaiseTeam = team;
      h.history.push({ type: 'raise', seat, value: next });
      events.push({ type: 'raise', seat, team, value: next, counter: true });
      return null;
    }
    return fail('invalid', 'Resposta inválida.');
  },

  onze_vote(state, { seat, vote }, events) {
    if (!validSeat(seat)) return fail('invalid', 'Assento inválido.');
    const h = state.hand;
    if (h.phase !== 'onze_decision') return fail('phase', 'Não há decisão de mão de onze.');
    if (teamOf(seat) !== h.onzeTeam) return fail('team', 'Apenas a dupla com 11 pontos decide.');
    if (vote !== 'play' && vote !== 'run') return fail('invalid', 'Voto inválido.');
    h.onzeVotes[seat] = vote;
    events.push({ type: 'onze_vote', seat, vote });
    const v1 = h.onzeVotes[seat];
    const v2 = h.onzeVotes[partnerOf(seat)];
    if (v2 && v1 === v2) decideOnze(state, v1, events); // RN-062: exige consenso
    return null;
  },

  onze_timeout(state, _a, events) {
    if (state.hand.phase !== 'onze_decision') return fail('phase', 'Não há decisão de mão de onze.');
    decideOnze(state, 'run', events, true); // RN-062: sem consenso em 30 s = correr
    return null;
  },

  next_hand(state, _a, events) {
    if (state.hand.phase !== 'ended') return fail('phase', 'A mão ainda não terminou.');
    state.dealer = nextSeat(state.dealer); // RN-020
    dealHand(state, events);
    return null;
  },

  forfeit(state, { team }, events) { // abandono em ranqueada (RN-106) ou encerramento administrativo
    if (team !== 0 && team !== 1) return fail('invalid', 'Dupla inválida.');
    state.status = 'finished';
    state.winnerTeam = 1 - team;
    state.endReason = 'forfeit';
    events.push({ type: 'match_end', winnerTeam: state.winnerTeam, reason: 'forfeit' });
    return null;
  },
};

function decideOnze(state, decision, events, timeout = false) {
  const h = state.hand;
  h.history.push({ type: 'onze_decision', decision, timeout });
  events.push({ type: 'onze_decision', decision, team: h.onzeTeam, timeout });
  if (decision === 'play') {
    h.value = 3; // RN-064
    h.phase = 'playing';
  } else {
    endHand(state, 1 - h.onzeTeam, 1, 'onze_run', events); // RN-063
  }
}

function resolveTrick(state, events) {
  const h = state.hand;
  const trick = currentTrick(h);
  const powers = trick.plays.map((p) => (p.covered ? COVERED : strength(p.card, h.manilha)));
  const max = Math.max(...powers);
  let result;
  let winnerSeat = null;
  if (max === COVERED) {
    result = 'T'; // RN-039: nenhuma carta aberta, a vaza empata
  } else {
    const top = trick.plays.filter((_, i) => powers[i] === max);
    const teams = new Set(top.map((p) => teamOf(p.seat)));
    if (teams.size > 1) result = 'T'; // RN-033: embuchou
    else { result = teamOf(top[0].seat); winnerSeat = top[0].seat; } // RN-032 / parceiros empatados
  }
  trick.result = result;
  trick.winnerSeat = winnerSeat;
  h.results.push(result);
  events.push({ type: 'trick_end', trick: h.tricks.length, result, winnerSeat });

  const decided = decideHand(h.results, teamOf(h.mao), state.config.allTieRule);
  if (decided !== null) {
    endHand(state, decided === 'none' ? null : decided, h.value, 'tricks', events);
    return;
  }
  const leader = winnerSeat ?? trick.leader; // RN-034
  h.tricks.push({ leader, plays: [], result: null, winnerSeat: null });
  h.turn = leader;
}

function endHand(state, winnerTeam, points, reason, events) {
  const h = state.hand;
  h.phase = 'ended';
  h.turn = null;
  h.winnerTeam = winnerTeam;
  h.points = winnerTeam === null ? 0 : points;
  h.endReason = reason;
  if (winnerTeam !== null) state.score[winnerTeam] = Math.min(12, state.score[winnerTeam] + points); // RN-052/053
  events.push({ type: 'hand_end', winnerTeam, points: h.points, reason, score: [...state.score] });
  if (winnerTeam !== null && state.score[winnerTeam] >= 12) { // RN-070
    state.status = 'finished';
    state.winnerTeam = winnerTeam;
    state.endReason = 'score';
    events.push({ type: 'match_end', winnerTeam, reason: 'score' });
  }
}

// ---------------------------------------------------------------------------
// Visões (RN-021, RN-023, RN-061, RN-065, RN-086)
// ---------------------------------------------------------------------------

/**
 * Estado visível para um assento (ou `null` para espectador).
 * Nunca inclui cartas de terceiros nem o baralho restante.
 */
export function viewFor(state, seat) {
  const h = state.hand;
  const isPlayer = seat !== null && seat !== undefined;
  const team = isPlayer ? teamOf(seat) : null;
  const showPartner = isPlayer && h.kind === 'onze' && h.phase === 'onze_decision' && team === h.onzeTeam;
  const view = {
    seat: isPlayer ? seat : null,
    team,
    score: [...state.score],
    status: state.status,
    winnerTeam: state.winnerTeam,
    endReason: state.endReason,
    config: { ...state.config },
    hand: {
      number: h.number,
      dealer: h.dealer,
      mao: h.mao,
      kind: h.kind,
      phase: h.phase,
      value: h.value,
      vira: h.vira,
      manilha: h.manilha,
      turn: h.turn,
      pending: h.pending ? { proposed: h.pending.proposed, byTeam: h.pending.byTeam, bySeat: h.pending.bySeat } : null,
      lastRaiseTeam: h.lastRaiseTeam,
      onzeTeam: h.onzeTeam,
      onzeVotes: isPlayer && team === h.onzeTeam ? { ...h.onzeVotes } : null,
      tricks: h.tricks.map((t) => ({
        leader: t.leader,
        result: t.result,
        winnerSeat: t.winnerSeat,
        plays: t.plays.map((p) => ({
          seat: p.seat,
          covered: p.covered,
          card: p.covered && p.seat !== seat ? null : p.card,
        })),
      })),
      results: [...h.results],
      remaining: h.played.map((arr) => arr.filter((x) => !x).length),
      myCards: isPlayer
        ? h.cards[seat].map((c, i) => ({ index: i, played: h.played[seat][i], card: h.kind === 'ferro' && !h.played[seat][i] ? null : c }))
        : null,
      partnerCards: showPartner ? h.cards[partnerOf(seat)].map((c) => c) : null,
      winnerTeam: h.winnerTeam,
      points: h.points,
      endReason: h.endReason,
      history: h.history.map((x) => ({ ...x })),
    },
    allowed: allowedActions(state, isPlayer ? seat : null),
  };
  return view;
}

/** Visão completa (todas as cartas). Uso restrito: replay após o fim da partida e auditoria. */
export function fullView(state) {
  const v = viewFor(state, null);
  v.hand.allCards = state.hand.cards.map((c) => [...c]);
  v.hand.played = state.hand.played.map((p) => [...p]);
  v.hand.tricks = state.hand.tricks.map((t) => ({ ...t, plays: t.plays.map((p) => ({ ...p })) }));
  v.seed = state.status === 'finished' ? state.seed : undefined;
  return v;
}

/** Reconstrói o estado a partir da semente e do log de ações (recuperação e replay). */
export function replay(seed, config, actions, onStep) {
  const state = createMatch({ seed, config });
  for (const a of actions) {
    const res = applyAction(state, a);
    if (!res.ok) throw new Error(`Log inconsistente na ação ${JSON.stringify(a)}: ${res.error.message}`);
    if (onStep) onStep(state, a, res.events);
  }
  return state;
}
