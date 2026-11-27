// Rating Elo adaptado a duplas (RN-120 a RN-123) e estatísticas individuais (RN-125).
import { teamOf } from './engine/cards.js';
import { emptyStats } from './auth.js';

/**
 * Calcula a variação de rating de cada assento.
 * A dupla é avaliada pela média dos ratings dos membros; a variação usa o K de cada jogador
 * (K ampliado enquanto o rating é provisório). O abandonador recebe penalidade adicional.
 */
export function eloChanges({ ratings, provisional, winnerTeam, abandonSeat = null, settings }) {
  const teamAvg = [0, 1].map((t) => (ratings[t] + ratings[t + 2]) / 2);
  return ratings.map((_, seat) => {
    const t = teamOf(seat);
    const expected = 1 / (1 + 10 ** ((teamAvg[1 - t] - teamAvg[t]) / 400));
    const score = t === winnerTeam ? 1 : 0;
    const k = provisional[seat] ? settings.kProvisional : settings.kFactor;
    let delta = Math.round(k * (score - expected));
    if (seat === abandonSeat) delta -= settings.abandonPenalty;
    return delta;
  });
}

/** Extrai estatísticas por assento a partir do log de ações da partida. */
export function matchStatsFromLog(actions, finalHands) {
  const per = [0, 1, 2, 3].map(() => ({ trucosPedidos: 0, trucosCorridos: 0, timeouts: 0, onzeJogadas: 0 }));
  for (const a of actions) {
    if (a.type === 'raise' || (a.type === 'respond' && a.answer === 'raise')) per[a.seat].trucosPedidos++;
    if (a.type === 'respond' && a.answer === 'run') per[a.seat].trucosCorridos++;
    if (a.auto) per[a.seat].timeouts++;
  }
  for (const h of finalHands) if (h.kind === 'onze' && h.played && h.onzeTeam !== null) {
    per[h.onzeTeam].onzeJogadas++; per[h.onzeTeam + 2].onzeJogadas++;
  }
  return per;
}

export function applyUserStats(user, { won, ranked, partnerId, seatStats, abandoned }) {
  const s = (user.stats ||= emptyStats());
  s.games++;
  if (ranked) s.rankedGames++;
  if (won) { s.wins++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); } else { s.losses++; s.streak = 0; }
  s.trucosPedidos += seatStats.trucosPedidos;
  s.trucosCorridos += seatStats.trucosCorridos;
  s.timeouts += seatStats.timeouts;
  s.onzeJogadas += seatStats.onzeJogadas;
  if (abandoned) s.abandons++;
  if (partnerId) s.partners[partnerId] = (s.partners[partnerId] || 0) + 1;
}
