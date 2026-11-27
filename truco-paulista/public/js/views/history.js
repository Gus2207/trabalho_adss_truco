// Histórico de partidas e replay com todas as cartas reveladas (UC-23, RF-135 a RF-137).
import { h, mount, toast, fmtDate, copyText, navigate } from '../ui.js';
import { get, post } from '../api.js';
import { state } from '../state.js';
import { cardEl, cardLabel } from '../cards.js';

const REASON = { score: '', forfeit: 'abandono', void: 'anulada' };
const POS = ['bottom', 'right', 'top', 'left'];
const RAISE = { 3: 'Truco', 6: 'Seis', 9: 'Nove', 12: 'Doze' };

export async function historyView(root) {
  if (!state.me) { navigate('/entrar?next=/historico'); return; }
  mount(root, h('div.loading', h('span.spinner'), ' Carregando…'));
  try {
    const { matches, total } = await get('/api/matches?user=me');
    mount(root, h('section.page',
      h('h1', 'Histórico de partidas'),
      h('p.muted', `${total} partidas`),
      matches.length ? h('div.match-list', matches.map((m) => {
        const my = m.mySeat;
        const myTeam = my % 2;
        const won = m.winnerTeam === myTeam;
        const partner = m.seats[(my + 2) % 4];
        const opps = [m.seats[(my + 1) % 4], m.seats[(my + 3) % 4]];
        const delta = m.seats[my].ratingChange;
        return h(`article.match-row.${m.winnerTeam === null ? 'void' : won ? 'won' : 'lost'}`,
          h('div.mr-result', h('strong', m.winnerTeam === null ? 'Anulada' : won ? 'Vitória' : 'Derrota'), h('span', `${m.score[myTeam]} × ${m.score[1 - myTeam]}`)),
          h('div.mr-info',
            h('div', h('span.tag', m.ranked ? 'Ranqueada' : 'Amistosa'), ' ', fmtDate(m.endedAt), REASON[m.endReason] ? ` · ${REASON[m.endReason]}` : ''),
            h('div.muted', 'Parceiro: ', partner.nickname, ' · Adversários: ', opps.map((o) => o.nickname).join(' e '))),
          h('div.mr-rating', delta !== null && delta !== undefined ? h(`span.delta.${delta >= 0 ? 'up' : 'down'}`, `${delta >= 0 ? '+' : ''}${delta}`) : ''),
          h('a.btn.small', { href: `#/replay/${m.id}` }, '▶ Replay'));
      })) : h('div.empty', h('p', 'Você ainda não terminou nenhuma partida.'), h('a.btn.primary', { href: '#/' }, 'Ir jogar'))));
  } catch (e) { mount(root, h('section.page', h('p', e.message))); }
}

export async function replayView(root, id) {
  mount(root, h('div.loading', h('span.spinner'), ' Carregando replay…'));
  let data;
  try { data = await get(`/api/matches/${id}/replay`); } catch (e) { mount(root, h('section.page', h('h1', 'Replay'), h('p', e.message))); return undefined; }
  const { match, frames } = data;
  const mySeat = match.seats.find((s) => s.userId === state.me?.id)?.seat ?? 0;
  let i = 0;
  let timer = null;
  const stage = h('div.replay-stage');
  const slider = h('input', { type: 'range', min: 0, max: frames.length - 1, value: 0, 'aria-label': 'Posição no replay', oninput: () => { i = Number(slider.value); draw(); } });
  const playBtn = h('button.btn.small', { onclick: togglePlay }, '▶ Reproduzir');
  const handStarts = frames.map((f, k) => (k === 0 || f.events?.some((e) => e.type === 'new_hand') ? k : -1)).filter((k) => k >= 0);

  function togglePlay() {
    if (timer) { clearInterval(timer); timer = null; playBtn.textContent = '▶ Reproduzir'; return; }
    playBtn.textContent = '⏸ Pausar';
    timer = setInterval(() => { if (i >= frames.length - 1) return togglePlay(); i++; draw(); return undefined; }, 900);
  }
  const jump = (dir) => {
    if (dir < 0) i = [...handStarts].reverse().find((k) => k < i) ?? 0;
    else i = handStarts.find((k) => k > i) ?? frames.length - 1;
    draw();
  };

  function describe(f) {
    const a = f.action;
    const n = (s) => match.seats[s]?.nickname;
    if (!a) return 'Início da partida.';
    switch (a.type) {
      case 'play': return `${n(a.seat)} jogou ${f.view.hand.tricks.flatMap((t) => t.plays).find((p) => p.seat === a.seat && p.index === a.index)?.card ? cardLabel(f.view.hand.allCards[a.seat][a.index]) : 'uma carta'}${a.covered ? ' (coberta)' : ''}${a.auto ? ' — tempo esgotado' : ''}${a.bot ? ' 🤖' : ''}`;
      case 'raise': return `${n(a.seat)} pediu ${RAISE[f.events.find((e) => e.type === 'raise')?.value] || 'aumento'}!`;
      case 'respond': return a.answer === 'accept' ? `${n(a.seat)} aceitou.` : a.answer === 'run' ? `${n(a.seat)} correu.${a.auto ? ' (tempo esgotado)' : ''}` : `${n(a.seat)} aumentou para ${RAISE[f.events.find((e) => e.type === 'raise')?.value]}!`;
      case 'onze_vote': return `${n(a.seat)} votou ${a.vote === 'play' ? 'jogar' : 'correr'} na mão de onze.`;
      case 'onze_timeout': return 'Mão de onze: tempo esgotado, a dupla correu.';
      case 'next_hand': return `Nova mão (${f.view.hand.kind === 'normal' ? 'normal' : f.view.hand.kind === 'onze' ? 'mão de onze' : 'mão de ferro'}).`;
      case 'forfeit': return 'Partida encerrada por abandono.';
      default: return a.type;
    }
  }

  function draw() {
    slider.value = i;
    const f = frames[i];
    const v = f.view;
    const hand = v.hand;
    const trick = hand.tricks[hand.tricks.length - 1];
    const seats = [0, 1, 2, 3].map((off) => {
      const seat = (mySeat + off) % 4;
      const s = match.seats[seat];
      const cards = hand.allCards[seat].map((c, k) => (hand.played[seat][k] ? null : cardEl(c, { small: true, manilha: hand.manilha }))).filter(Boolean);
      return h(`div.replay-seat.pos-${POS[off]}.team-${seat % 2}${hand.turn === seat ? '.turn' : ''}`,
        h('div.rs-name', h('span.avatar', s.avatar), s.nickname, hand.dealer === seat ? h('span.flag.dealer', 'C') : null), h('div.rs-cards', cards));
    });
    const slots = [0, 1, 2, 3].map((off) => {
      const seat = (mySeat + off) % 4;
      const p = trick.plays.find((x) => x.seat === seat);
      return h(`div.trick-slot.pos-${POS[off]}${trick.winnerSeat === seat ? '.winner' : ''}`, p ? cardEl(p.card, { manilha: hand.manilha, covered: p.covered }) : null);
    });
    const myTeam = mySeat % 2;
    mount(stage,
      h('div.scorebar.compact', h('div.score', h('span.label', 'Dupla A'), h('strong', v.score[0])), h('div.hand-value', h('span.label', `Mão ${hand.number} vale`), h('strong', hand.value)), h('div.score', h('span.label', 'Dupla B'), h('strong', v.score[1]))),
      h('div.felt.replay', seats, h('div.felt-center', h('div.vira-box', h('span.label', 'Vira'), cardEl(hand.vira, { small: true }), h('span.manilha-label', 'Manilha: ', h('strong', hand.manilha))),
        h('div.trick', slots),
        h('div.pips', [0, 1, 2].map((k) => { const r = hand.results[k]; return h(`span.pip.${r === undefined ? 'pend' : r === 'T' ? 'tie' : r === myTeam ? 'us' : 'them'}`, r === 'T' ? '=' : ''); })))),
      h('p.replay-caption', { 'aria-live': 'polite' }, `${i}/${frames.length - 1} · ${describe(f)}`));
  }

  const share = match.seats.some((s) => s.userId === state.me?.id)
    ? h('button.btn.small.ghost', { onclick: () => post(`/api/matches/${id}/share`).then((r) => copyText(r.url)).catch((e) => toast(e.message, 'error')) }, '🔗 Compartilhar replay') : null;
  mount(root, h('section.page.replay',
    h('h1', 'Replay'),
    h('p.muted', `${match.tableName} · ${fmtDate(match.endedAt)} · ${match.ranked ? 'ranqueada' : 'amistosa'} · placar ${match.score[0]} × ${match.score[1]}`),
    stage,
    h('div.replay-controls',
      h('button.btn.small', { onclick: () => jump(-1), 'aria-label': 'Mão anterior' }, '⏮'),
      h('button.btn.small', { onclick: () => { i = Math.max(0, i - 1); draw(); }, 'aria-label': 'Passo anterior' }, '◀'),
      playBtn,
      h('button.btn.small', { onclick: () => { i = Math.min(frames.length - 1, i + 1); draw(); }, 'aria-label': 'Próximo passo' }, '▶'),
      h('button.btn.small', { onclick: () => jump(1), 'aria-label': 'Próxima mão' }, '⏭'),
      share),
    slider,
    h('details.audit', h('summary', 'Auditoria do embaralhamento'), h('p.small', 'Semente (revelada após o fim da partida): ', h('code', match.seed || '—')),
      h('p.small.muted', 'Com a semente e o log de ações, o motor determinístico reproduz exatamente esta partida.'))));
  draw();
  return () => clearInterval(timer);
}
