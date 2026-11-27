// Bots (RN-102, RN-103, RF-118, RF-119).
// O bot recebe APENAS a visão do seu assento (viewFor), portanto não tem acesso
// às cartas dos adversários nem ao baralho: joga com as mesmas informações de um humano.
import { strength, rankOf, COVERED, teamOf, partnerOf } from './cards.js';

export const BOT_LEVELS = ['conservador', 'facil', 'medio', 'dificil'];

const BOT_NAMES = ['Zé do Zap', 'Dona Copas', 'Seu Espadilha', 'Tio Ourinho', 'Manilheiro', 'Vira-Lata', 'Dona Sete', 'Mestre Gato'];
export const botName = (i) => BOT_NAMES[i % BOT_NAMES.length];
export const BOT_NAME_LIST = BOT_NAMES;

function cardValue(card, manilha) {
  const s = strength(card, manilha);
  if (s >= 100) return 3 + (s - 100) * 0.4; // ouros 3 … zap 4,2
  const r = rankOf(card);
  return { '3': 2, '2': 1.6, A: 1.3, K: 0.8, J: 0.6, Q: 0.5 }[r] ?? 0.25;
}

/** Avaliação heurística da força da mão do ponto de vista da dupla do bot. */
function handScore(view) {
  const h = view.hand;
  const mine = h.myCards.filter((c) => !c.played && c.card).map((c) => c.card);
  let score = mine.reduce((acc, c) => acc + cardValue(c, h.manilha), 0);
  for (const r of h.results) {
    if (r === view.team) score += 1.6;
    else if (r !== 'T') score -= 1.6;
  }
  // Na mão em curso, a carta já na mesa do parceiro também conta.
  const trick = h.tricks[h.tricks.length - 1];
  const partnerPlay = trick.plays.find((p) => p.seat === partnerOf(view.seat) && p.card);
  if (partnerPlay) score += cardValue(partnerPlay.card, h.manilha) * 0.5;
  return score;
}

function choosePlay(view, level) {
  const h = view.hand;
  const mine = h.myCards.filter((c) => !c.played);
  if (h.kind === 'ferro') return { index: mine[0].index };
  const pw = (c) => strength(c.card, h.manilha);
  const sorted = [...mine].sort((a, b) => pw(a) - pw(b));
  const weakest = sorted[0];
  if (level === 'conservador') return { index: weakest.index };
  if (level === 'facil') return { index: mine[Math.floor(Math.random() * mine.length)].index };

  const trick = h.tricks[h.tricks.length - 1];
  if (trick.plays.length === 0) {
    // Abrindo a vaza: na 1ª vaza, abre com a carta mais forte que não seja manilha;
    // nas seguintes, se já ganhou uma vaza, tenta fechar com a mais forte.
    const wonOne = h.results.includes(view.team);
    if (wonOne) return { index: sorted[sorted.length - 1].index };
    const nonManilha = sorted.filter((c) => pw(c) < 100);
    const pick = nonManilha.length ? nonManilha[nonManilha.length - 1] : sorted[0];
    return { index: pick.index };
  }
  let best = -2; let bestTeam = null;
  for (const p of trick.plays) {
    const s = p.covered || !p.card ? COVERED : strength(p.card, h.manilha);
    if (s > best) { best = s; bestTeam = teamOf(p.seat); } else if (s === best && teamOf(p.seat) !== bestTeam) bestTeam = 'T';
  }
  const isLast = trick.plays.length === 3;
  const partnerWinning = bestTeam === view.team;
  if (partnerWinning && (isLast || best >= 8)) return discard(view, weakest, level);
  const winners = sorted.filter((c) => pw(c) > best);
  if (winners.length) return { index: winners[0].index };
  // Não dá para ganhar: tenta empatar se a 1ª vaza foi nossa (empate garante a mão, RN-038d).
  const tie = sorted.find((c) => pw(c) === best && pw(c) < 100);
  if (tie && h.results[0] === view.team) return { index: tie.index };
  return discard(view, weakest, level);
}

function discard(view, card, level) {
  if (level === 'dificil' && view.allowed.cover) return { index: card.index, covered: true };
  return { index: card.index };
}

/** Decide a próxima ação do bot para a visão recebida, ou `null` se não houver nada a fazer. */
export function botDecide(view, level = 'medio') {
  const a = view.allowed;
  const seat = view.seat;
  const rnd = Math.random();

  if (a.onzeVote) {
    if (level === 'conservador') return { type: 'onze_vote', seat, vote: 'run' };
    const h = view.hand;
    const all = [...h.myCards.map((c) => c.card), ...(h.partnerCards || [])].filter(Boolean);
    const total = all.reduce((acc, c) => acc + cardValue(c, h.manilha), 0);
    const threshold = level === 'facil' ? 4 : 6;
    return { type: 'onze_vote', seat, vote: total >= threshold ? 'play' : 'run' };
  }

  if (a.respond) {
    if (level === 'conservador') return { type: 'respond', seat, answer: 'run' }; // RN-102: recusa pedidos
    if (level === 'facil') return { type: 'respond', seat, answer: rnd < 0.6 ? 'accept' : 'run' };
    const score = handScore(view);
    const proposed = view.hand.pending.proposed;
    const need = 2.2 + proposed * 0.12;
    if (a.respond.raise && score >= need + 2.4 && (level === 'dificil' || rnd < 0.7)) return { type: 'respond', seat, answer: 'raise' };
    if (score >= need || (level === 'dificil' && rnd < 0.08)) return { type: 'respond', seat, answer: 'accept' };
    return { type: 'respond', seat, answer: 'run' };
  }

  if (a.play) {
    if (a.raise && level !== 'conservador') {
      const score = handScore(view);
      const bluff = level === 'dificil' ? 0.07 : level === 'facil' ? 0.04 : 0.03;
      const need = level === 'facil' ? 6 : 4.2 + a.raise * 0.08;
      if (score >= need || rnd < bluff) return { type: 'raise', seat };
    }
    return { type: 'play', seat, ...choosePlay(view, level) };
  }
  return null;
}
