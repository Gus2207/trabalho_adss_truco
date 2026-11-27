// Baralho, vira e manilhas (RN-010 a RN-018).
// Módulo puro e compartilhado: é servido também ao navegador em /shared/cards.js.

/** Ordem de força das cartas comuns, da mais fraca para a mais forte (RN-012). */
export const RANKS = ['4', '5', '6', '7', 'Q', 'J', 'K', 'A', '2', '3'];

/** Naipes em ordem crescente de força como manilha (RN-016): ♦ < ♠ < ♥ < ♣ (zap). */
export const SUITS = ['O', 'E', 'C', 'P'];

export const SUIT_INFO = {
  P: { name: 'Paus', symbol: '♣', red: false },
  C: { name: 'Copas', symbol: '♥', red: true },
  E: { name: 'Espadas', symbol: '♠', red: false },
  O: { name: 'Ouros', symbol: '♦', red: true },
};

export const RANK_NAMES = {
  '4': 'Quatro', '5': 'Cinco', '6': 'Seis', '7': 'Sete', Q: 'Dama',
  J: 'Valete', K: 'Rei', A: 'Ás', '2': 'Dois', '3': 'Três',
};

/** Escada de valores da mão (RN-040, RN-041). */
export const LADDER = [1, 3, 6, 9, 12];
export const RAISE_NAMES = { 3: 'Truco', 6: 'Seis', 9: 'Nove', 12: 'Doze' };

export const COVERED = -1;

/** Cria o baralho de 40 cartas em ordem canônica. Identificador: rank + naipe (ex.: "AP"). */
export function createDeck() {
  const deck = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  return deck;
}

export const rankOf = (card) => card.slice(0, -1);
export const suitOf = (card) => card.slice(-1);

/** Manilha = valor imediatamente superior ao da vira, de forma cíclica (RN-014). */
export function manilhaFor(vira) {
  const i = RANKS.indexOf(rankOf(vira));
  return RANKS[(i + 1) % RANKS.length];
}

/**
 * Força numérica de uma carta dada a manilha da mão.
 * Comuns: 0..9 (mesmo valor empata, RN-017). Manilhas: 100..103, nunca empatam (RN-016).
 */
export function strength(card, manilha) {
  const r = rankOf(card);
  if (r === manilha) return 100 + SUITS.indexOf(suitOf(card));
  return RANKS.indexOf(r);
}

export function nextValue(value) {
  const i = LADDER.indexOf(value);
  return i >= 0 && i < LADDER.length - 1 ? LADDER[i + 1] : null;
}

export function cardLabel(card) {
  if (!card) return 'carta coberta';
  return `${RANK_NAMES[rankOf(card)]} de ${SUIT_INFO[suitOf(card)].name}`;
}

export const teamOf = (seat) => seat % 2; // 0 e 2 = Dupla A (0); 1 e 3 = Dupla B (1) — RN-002
export const partnerOf = (seat) => (seat + 2) % 4;
export const nextSeat = (seat) => (seat + 1) % 4; // RN-003
