// Embaralhamento imprevisível e auditável (RN-011, RNF-047, RNF-050).
// A semente da partida vem de um CSPRNG; cada mão deriva um fluxo determinístico
// (SHA-256 em modo contador) a partir de semente + número da mão. Assim a mesma
// semente e a mesma sequência de ações reproduzem a partida inteira (replay).
import { createHash, randomBytes } from 'node:crypto';
import { createDeck } from './cards.js';

export function newSeed() {
  return randomBytes(32).toString('hex');
}

class Drbg {
  constructor(seed, label) {
    this.key = `${seed}:${label}`;
    this.counter = 0;
    this.buf = Buffer.alloc(0);
    this.pos = 0;
  }
  #refill() {
    this.buf = createHash('sha256').update(`${this.key}:${this.counter++}`).digest();
    this.pos = 0;
  }
  uint32() {
    if (this.pos + 4 > this.buf.length) this.#refill();
    const v = this.buf.readUInt32BE(this.pos);
    this.pos += 4;
    return v;
  }
  /** Inteiro uniforme em [0, n) por amostragem com rejeição (sem viés de módulo). */
  int(n) {
    const limit = Math.floor(0x100000000 / n) * n;
    let v;
    do v = this.uint32(); while (v >= limit);
    return v % n;
  }
}

/** Fisher-Yates determinístico para a mão `handNumber` da partida com `seed`. */
export function shuffledDeck(seed, handNumber) {
  const rng = new Drbg(seed, `hand-${handNumber}`);
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Sorteio determinístico do primeiro carteador (RN-020). */
export function firstDealer(seed) {
  return new Drbg(seed, 'dealer').int(4);
}
