// Renderização de cartas. Símbolo de naipe sempre visível (não depende só de cor — RNF-068).
import { SUIT_INFO, rankOf, suitOf, cardLabel, strength, RANKS, SUITS, manilhaFor, RANK_NAMES } from '/shared/cards.js';
import { h } from './ui.js';

export { cardLabel, strength, RANKS, SUITS, manilhaFor, SUIT_INFO, RANK_NAMES, rankOf, suitOf };

export function cardEl(card, { manilha, tag = 'div', small = false, onclick, disabled, selected, label, covered, extraClass = '' } = {}) {
  const sizeCls = small ? '.small' : '';
  if (!card) {
    return h(`${tag}.pc.back${sizeCls}${covered ? '.covered' : ''}${extraClass ? `.${extraClass}` : ''}`, {
      'aria-label': label || (covered ? 'Carta coberta' : 'Carta virada para baixo'), onclick, disabled, type: tag === 'button' ? 'button' : undefined,
    }, h('span.back-pattern', { 'aria-hidden': 'true' }), label && tag === 'button' ? h('span.pos-label', label) : null);
  }
  const r = rankOf(card);
  const s = suitOf(card);
  const info = SUIT_INFO[s];
  const isManilha = manilha && r === manilha;
  const cls = [`suit-${s}`, info.red ? 'red' : 'black', isManilha ? 'manilha' : '', selected ? 'selected' : '', covered ? 'was-covered' : '', extraClass].filter(Boolean).join('.');
  return h(`${tag}.pc${sizeCls}.${cls}`, {
    'aria-label': `${cardLabel(card)}${isManilha ? ' (manilha)' : ''}${covered ? ' (jogada coberta)' : ''}`,
    onclick, disabled, type: tag === 'button' ? 'button' : undefined,
  },
  h('span.corner.tl', { 'aria-hidden': 'true' }, h('b', r === 'Q' ? 'Q' : r), h('i', info.symbol)),
  h('span.pc-pip', { 'aria-hidden': 'true' }, info.symbol),
  h('span.corner.br', { 'aria-hidden': 'true' }, h('b', r), h('i', info.symbol)),
  isManilha ? h('span.manilha-tag', { 'aria-hidden': 'true' }, s === 'P' ? 'ZAP' : 'M') : null);
}

/** Tabela de força das cartas e manilhas (RF-081). */
export function strengthReference(currentManilha) {
  return h('div.strength-ref',
    h('h3', 'Ordem das cartas comuns'),
    h('p.muted', 'Da mais fraca para a mais forte. Cartas comuns de mesmo valor empatam.'),
    h('div.rank-row', RANKS.map((r) => h(`span.rank-chip${r === currentManilha ? '.is-manilha' : ''}`, r))),
    h('h3', 'Manilhas (naipe decide)'),
    h('div.rank-row', ['P', 'C', 'E', 'O'].map((s, i) => h('span.suit-chip', `${i + 1}º ${SUIT_INFO[s].symbol} ${SUIT_INFO[s].name}${s === 'P' ? ' (zap)' : ''}`))),
    h('h3', 'Vira → manilha'),
    h('table.mini', h('tbody',
      h('tr', h('th', 'Vira'), RANKS.map((r) => h('td', r))),
      h('tr', h('th', 'Manilha'), RANKS.map((r) => h(`td${manilhaFor(`${r}O`) === currentManilha ? '.is-manilha' : ''}`, manilhaFor(`${r}O`)))))));
}
