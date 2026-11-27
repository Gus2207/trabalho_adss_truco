// Mesas, assentos, partidas em tempo real, timers, reconexão, bots e abandono.
// RN-002…RN-009, RN-100…RN-113, RF-020…RF-035, RF-050…RF-064, RF-110…RF-119, UC-07…UC-18, UC-27, UC-28.
import {
  createMatch, applyAction, viewFor, fullView, replay, weakestCardIndex,
} from './engine/engine.js';
import { teamOf, partnerOf } from './engine/cards.js';
import { botDecide, botName, BOT_LEVELS, BOT_NAME_LIST } from './engine/bot.js';
import { newSeed } from './engine/rng.js';
import { uid, now, token, sha256, log } from './lib/util.js';
import { bad, forbidden, notFound } from './lib/http.js';
import { eloChanges, matchStatsFromLog, applyUserStats } from './rating.js';

const QUICK_MESSAGES = {
  truco: 'Truco!', bora: 'Bora!', boa: 'Boa jogada!', vixe: 'Vixe!', calma: 'Calma, parceiro…', zap: 'Tô de zap! 😎',
  gg: 'Bom jogo!', valeu: 'Valeu!', desculpa: 'Foi mal!', pensa: 'Deixa eu pensar…', ops: 'Ops!', kkk: 'Kkkkk',
};
export { QUICK_MESSAGES };

const PLAYER_ACTIONS = new Set(['play', 'raise', 'respond', 'onze_vote']);
const isLoopback = (ip) => !ip || ip === '::1' || ip.startsWith('127.') || ip === '::ffff:127.0.0.1';

function genCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

export function makeTables(ctx) {
  const { store } = ctx;
  const tables = new Map();
  const userSeat = new Map(); // userId → tableId (assento ocupado; RN-008)
  let lobbyTimer = null;

  // -------------------------------------------------------------------------
  class Table {
    constructor(opts) {
      Object.assign(this, {
        id: opts.id || uid(), code: opts.code || genCode(), name: opts.name, hostId: opts.hostId,
        visibility: opts.visibility, passwordHash: opts.passwordHash || null, ranked: opts.ranked,
        config: opts.config, origin: opts.origin || 'custom', status: opts.status || 'waiting',
        seats: opts.seats || [null, null, null, null], chat: opts.chat || [], series: opts.series || { wins: [0, 0], game: 0 },
        createdAt: opts.createdAt || now(), lastActivity: now(), botCounter: opts.botCounter || 0,
      });
      this.match = null;
      this.viewers = new Map(); // userId → Set<conn> (espectadores e jogadores)
      this.timer = null;
      this.botTimer = null;
      this.remainingFor = {};
      this.paused = false;
      this.pausedSeats = new Set();
      this.rematch = null;
      this.lastEvents = [];
      this.lastResult = opts.lastResult || null;
      this.invited = new Set(opts.invited || []);
      this.kicked = new Set(opts.kicked || []);
      this.swapRequests = [];
      this.seatTimers = [{}, {}, {}, {}];
      this.closed = false;
    }

    // ---- utilidades ----
    seatOf(userId) { return this.seats.findIndex((s) => s && s.kind === 'human' && s.userId === userId && !s.abandoned); }
    humans() { return this.seats.filter((s) => s && s.kind === 'human' && !s.abandoned); }
    isBotSeat(i) { const s = this.seats[i]; return s && (s.kind === 'bot' || s.botControl); }
    botLevel(i) { const s = this.seats[i]; return s.kind === 'bot' ? s.botLevel : 'conservador'; } // RN-102: substituto conservador
    settings() { return ctx.settings.get(); }
    touch() { this.lastActivity = now(); }
    get active() { return ['countdown', 'playing', 'between'].includes(this.status); }

    publicInfo() {
      return {
        id: this.id, name: this.name, visibility: this.visibility, ranked: this.ranked, origin: this.origin,
        config: { ...this.config }, status: this.status, hasPassword: Boolean(this.passwordHash),
        host: ctx.auth.publicUser(store.d.users[this.hostId])?.nickname || '—',
        seats: this.seats.map((s) => (s ? { kind: s.kind, nickname: s.nickname, avatar: s.avatar, rating: s.rating } : null)),
        free: this.seats.filter((s) => !s).length,
        spectators: [...this.viewers.keys()].filter((u) => this.seatOf(u) < 0).length,
        score: this.match ? [...this.match.state.score] : null,
      };
    }

    // ---- envio de estado ----
    stateFor(userId) {
      const seat = userId ? this.seatOf(userId) : -1;
      const you = seat >= 0 ? seat : null;
      const st = this.match?.state;
      const t = this.timer;
      return {
        t: 'table',
        serverNow: now(),
        table: {
          ...this.publicInfo(),
          code: you !== null || this.hostId === userId || this.visibility === 'public' || this.invited.has(userId) ? this.code : null,
          hostId: this.hostId,
          you: { seat: you, isHost: this.hostId === userId, spectator: you === null, userId },
          seats: this.seats.map((s, i) => (s ? {
            seat: i, kind: s.kind, userId: s.userId || null, nickname: s.nickname, avatar: s.avatar, rating: s.rating,
            ready: s.ready, connected: s.kind === 'bot' || s.connected, botControl: Boolean(s.botControl), absent: Boolean(s.absent),
            reclaim: Boolean(s.reclaim), abandoned: Boolean(s.abandoned), botLevel: s.botLevel || null,
          } : null)),
          timer: t ? { kind: t.kind, deadline: t.deadline, seat: t.seat ?? null, team: t.team ?? null, total: t.total } : null,
          paused: this.paused,
          pausedSeats: [...this.pausedSeats],
          pauseDeadline: this.paused && this.pausedSeats.size ? Math.max(...[...this.pausedSeats].map((i) => this.seatTimers[i].reconnectDeadline || 0)) : null,
          rematch: this.rematch ? { votes: [...this.rematch.votes], deadline: this.rematch.deadline } : null,
          swapRequests: this.swapRequests.filter((r) => r.toSeat === you).map((r) => ({ fromSeat: r.fromSeat, nickname: this.seats[r.fromSeat]?.nickname })),
          series: this.config.series ? { ...this.series } : null,
          lastResult: this.lastResult,
          matchId: this.match?.id || null,
        },
        game: st ? viewFor(st, you) : null,
        events: this.lastEvents.map((e) => (e.type === 'card_played' && e.covered && e.seat !== you ? { ...e, card: null } : e)),
      };
    }

    broadcast() {
      for (const [userId, conns] of this.viewers) {
        const msg = JSON.stringify(this.stateFor(userId));
        for (const c of conns) c.send(msg);
      }
      this.lastEvents = [];
      scheduleLobby();
    }

    addViewer(userId, conn) {
      if (!this.viewers.has(userId)) this.viewers.set(userId, new Set());
      this.viewers.get(userId).add(conn);
      conn.tables.add(this.id);
    }
    removeViewerConn(conn) {
      const set = this.viewers.get(conn.userId);
      if (!set) return;
      set.delete(conn);
      if (!set.size) this.viewers.delete(conn.userId);
    }
    sendChatHistory(userId, conn) {
      const msgs = this.chat.slice(-50).filter((m) => !m.userId || !ctx.social.hasMuted(userId, m.userId));
      conn.send({ t: 'chat_history', tableId: this.id, messages: msgs });
    }

    systemChat(text) {
      const m = { id: uid(), system: true, text, at: now() };
      this.chat.push(m);
      if (this.chat.length > 200) this.chat.splice(0, this.chat.length - 200);
      for (const conns of this.viewers.values()) for (const c of conns) c.send({ t: 'chat', tableId: this.id, message: m });
    }

    // ---- timers ----
    clearTimer() { if (this.timer) clearTimeout(this.timer.handle); this.timer = null; }
    clearBot() { if (this.botTimer) clearTimeout(this.botTimer); this.botTimer = null; }
    startTimer(spec, ms) {
      this.clearTimer();
      const handle = setTimeout(() => { if (this.timer?.handle === handle) { this.timer = null; spec.fn(); } }, ms);
      handle.unref?.();
      this.timer = { ...spec, handle, deadline: now() + ms, total: spec.ms };
    }

    /** Decide qual timer deve estar ativo conforme a fase da mão e agenda bots. */
    schedule() {
      this.clearBot();
      if (this.status !== 'playing' || this.paused || !this.match) return;
      const s = this.settings();
      const st = this.match.state;
      const h = st.hand;
      let want;
      if (h.phase === 'ended') {
        want = { kind: 'next_hand', key: `nh:${h.number}`, ms: s.nextHandDelayMs, fn: () => this.system({ type: 'next_hand' }) };
      } else if (h.phase === 'onze_decision') {
        want = { kind: 'onze', key: `onze:${h.number}`, team: h.onzeTeam, ms: s.onzeSeconds * 1000, fn: () => this.system({ type: 'onze_timeout', auto: true }) };
      } else if (h.phase === 'awaiting_response') {
        const team = 1 - h.pending.byTeam;
        want = { kind: 'response', key: `resp:${h.number}:${h.pending.proposed}`, team, ms: s.responseSeconds * 1000, fn: () => this.responseTimeout(team) };
      } else {
        const trick = h.tricks[h.tricks.length - 1];
        want = { kind: 'turn', key: `turn:${h.number}:${h.tricks.length}:${trick.plays.length}`, seat: h.turn, ms: this.config.turnSeconds * 1000, fn: () => this.turnTimeout(h.turn) };
      }
      if (!this.timer || this.timer.key !== want.key) {
        // RN-048: o timer de jogada fica suspenso durante o pedido e é retomado depois.
        if (this.timer?.kind === 'turn' && want.kind === 'response') this.remainingFor[this.timer.key] = this.timer.deadline - now();
        let ms = want.ms;
        if (this.remainingFor[want.key] !== undefined) { ms = Math.max(3000, this.remainingFor[want.key]); delete this.remainingFor[want.key]; }
        if (want.kind === 'next_hand') this.remainingFor = {};
        this.startTimer(want, ms);
      }
      this.scheduleBot();
    }

    scheduleBot() {
      const st = this.match.state;
      const h = st.hand;
      if (h.phase === 'ended') return;
      const version = st.version;
      for (let i = 0; i < 4; i++) {
        if (!this.isBotSeat(i)) continue;
        const view = viewFor(st, i);
        if (view.allowed.respond) {
          // O bot só responde se não houver humano ativo na dupla para decidir.
          const partner = this.seats[partnerOf(i)];
          if (partner && partner.kind === 'human' && !partner.botControl && !partner.abandoned) continue;
        }
        if (view.allowed.onzeVote && view.hand.onzeVotes?.[i]) continue;
        const decision = botDecide(view, this.botLevel(i));
        if (!decision) continue;
        const delay = h.phase === 'onze_decision' ? 1500 : 700 + Math.random() * 900;
        this.botTimer = setTimeout(() => {
          this.botTimer = null;
          if (this.status === 'playing' && !this.paused && this.match.state.version === version) this.system({ ...decision, bot: true });
        }, delay);
        this.botTimer.unref?.();
        return;
      }
    }

    turnTimeout(seat) {
      const s = this.seats[seat];
      if (s?.kind === 'human' && !s.botControl) {
        s.timeouts = (s.timeouts || 0) + 1;
        if (s.timeouts >= this.settings().maxConsecutiveTimeouts) { // RN-104
          s.botControl = true;
          s.absent = true;
          this.systemChat(`${s.nickname} ficou ausente; um bot assumiu o assento.`);
        }
      }
      this.system({ type: 'play', seat, index: weakestCardIndex(this.match.state, seat), auto: true }); // RN-100
    }

    responseTimeout(team) {
      const seat = [team, team + 2].find((i) => this.seats[i]?.kind === 'human') ?? team;
      this.system({ type: 'respond', seat, answer: 'run', auto: true }); // RN-101
    }

    // ---- aplicação de ações ----
    system(action) {
      if (this.status !== 'playing') return;
      this.applyAndAfter(action);
    }

    applyAndAfter(action) {
      const st = this.match.state;
      const res = applyAction(st, action);
      if (!res.ok) { log('warn', 'table.action_rejected', { tableId: this.id, matchId: this.match.id, action, error: res.error.code }); return res; }
      this.match.actions.push({ ...action, at: now() }); // RF-062: log ordenado para auditoria e replay
      this.lastEvents = res.events;
      this.touch();
      for (const e of res.events) {
        if (e.type === 'hand_end' && st.hand.kind === 'onze' && e.reason !== 'onze_run') this.match.onzePlayed.push(st.hand.onzeTeam);
      }
      this.tryReclaim();
      if (st.status === 'finished') this.finishMatch();
      else this.schedule();
      this.persist();
      this.broadcast();
      return res;
    }

    /** Devolve o assento ao jogador que voltou, no início de uma vaza (RF-113). */
    tryReclaim() {
      const st = this.match?.state;
      if (!st || st.status !== 'playing') return;
      const h = st.hand;
      const trick = h.tricks[h.tricks.length - 1];
      const safe = h.phase === 'onze_decision' || (h.phase === 'playing' && trick.plays.length === 0) || h.phase === 'ended';
      if (!safe) return;
      for (const s of this.seats) {
        if (s?.kind === 'human' && s.reclaim && s.connected && !s.abandoned) {
          s.botControl = false; s.absent = false; s.reclaim = false; s.timeouts = 0;
          this.systemChat(`${s.nickname} voltou ao jogo.`);
        }
      }
    }

    act(user, action) {
      if (this.status !== 'playing' || !this.match) throw bad('Não há partida em andamento.');
      const seat = this.seatOf(user.id);
      if (seat < 0) throw forbidden('Você não está jogando nesta mesa.');
      if (this.paused) throw bad('A partida está pausada aguardando reconexão.', 'paused');
      const s = this.seats[seat];
      if (s.botControl) throw bad('Um bot está no seu assento. Use "Voltar ao jogo" para retomar.', 'bot_control');
      if (!PLAYER_ACTIONS.has(action?.type)) throw bad('Ação inválida.');
      const clean = { type: action.type, seat };
      if (action.type === 'play') { clean.index = Number(action.index); clean.covered = Boolean(action.covered); }
      if (action.type === 'respond') clean.answer = action.answer;
      if (action.type === 'onze_vote') clean.vote = action.vote;
      const res = this.applyAndAfter(clean);
      if (!res.ok) throw bad(res.error.message, res.error.code);
      s.timeouts = 0;
      return res;
    }

    // ---- ciclo de vida da partida ----
    startCountdown() {
      this.status = 'countdown';
      const secs = this.settings().startCountdownSeconds;
      this.startTimer({ kind: 'countdown', key: 'countdown', ms: secs * 1000, fn: () => this.startMatch() }, secs * 1000);
      this.broadcast();
    }

    cancelCountdown() {
      if (this.status !== 'countdown') return;
      this.clearTimer();
      this.status = 'waiting';
    }

    startMatch() {
      if (this.seats.some((s) => !s)) { this.status = 'waiting'; this.broadcast(); return; }
      const seed = newSeed();
      const config = { allTieRule: this.config.allTieRule, coveredCard: this.config.coveredCard };
      this.match = { id: uid(), seed, config, state: createMatch({ seed, config }), actions: [], startedAt: now(), onzePlayed: [] };
      this.status = 'playing';
      this.rematch = null;
      this.lastResult = null;
      this.paused = false;
      this.pausedSeats.clear();
      this.remainingFor = {};
      this.series.game += 1;
      store.d.counters.matchesStarted = (store.d.counters.matchesStarted || 0) + 1;
      for (const s of this.seats) {
        if (s.kind === 'human') { s.timeouts = 0; s.botControl = false; s.absent = false; s.reclaim = false; s.connected = ctx.hub.isOnline(s.userId); }
      }
      this.lastEvents = [{ type: 'match_start', matchId: this.match.id }];
      log('info', 'match.start', { tableId: this.id, matchId: this.match.id, ranked: this.ranked });
      this.schedule();
      // Jogadores que já estão offline no início entram no fluxo de reconexão.
      this.seats.forEach((s, i) => { if (s.kind === 'human' && !s.connected) this.onSeatOffline(i); });
      this.persist();
      this.broadcast();
      for (const s of this.humans()) ctx.hub.refreshPresence(s.userId);
    }

    finishMatch({ voided = false } = {}) {
      this.clearTimer();
      this.clearBot();
      for (let i = 0; i < 4; i++) this.clearSeatTimers(i);
      this.paused = false;
      this.pausedSeats.clear();
      const st = this.match.state;
      const m = this.match;
      const abandonSeat = m.abandonSeat ?? null;
      const settings = this.settings();
      const users = this.seats.map((s) => (s?.kind === 'human' ? store.d.users[s.userId] : null));
      let deltas = [0, 0, 0, 0];
      const countsForRating = this.ranked && !voided && st.winnerTeam !== null && users.every(Boolean); // RN-103/120
      if (countsForRating) {
        deltas = eloChanges({
          ratings: users.map((u) => u.rating), provisional: users.map((u) => ctx.auth.isProvisional(u)),
          winnerTeam: st.winnerTeam, abandonSeat, settings,
        });
        users.forEach((u, i) => { u.rating = Math.max(0, u.rating + deltas[i]); u.ratedGames = (u.ratedGames || 0) + 1; });
      }
      const seatStats = matchStatsFromLog(m.actions, m.onzePlayed.map((t) => ({ kind: 'onze', played: true, onzeTeam: t })));
      if (!voided) {
        users.forEach((u, i) => {
          if (!u) return;
          const partner = this.seats[partnerOf(i)];
          applyUserStats(u, {
            won: teamOf(i) === st.winnerTeam, ranked: countsForRating, partnerId: partner?.kind === 'human' ? partner.userId : null,
            seatStats: seatStats[i], abandoned: i === abandonSeat || Boolean(this.seats[i]?.abandoned),
          });
        });
      }
      const seatsRec = this.seats.map((s, i) => ({
        seat: i, userId: s?.kind === 'human' ? s.userId : null, nickname: s?.nickname || '—', avatar: s?.avatar || '🤖',
        bot: s?.kind !== 'human', ratingBefore: users[i] ? users[i].rating - deltas[i] : null, ratingChange: countsForRating ? deltas[i] : null,
        abandoned: i === abandonSeat || Boolean(s?.abandoned),
      }));
      const summary = {
        id: m.id, tableId: this.id, tableName: this.name, ranked: this.ranked, rated: countsForRating, voided, origin: this.origin,
        startedAt: m.startedAt, endedAt: now(), seats: seatsRec, score: [...st.score], winnerTeam: voided ? null : st.winnerTeam,
        endReason: voided ? 'void' : st.endReason, abandonSeat, hands: st.handNumber,
      };
      store.d.matchIndex[m.id] = summary;
      store.d.counters.matchesFinished += 1;
      store.saveMatch({ ...summary, seed: m.seed, config: m.config, actions: m.actions, chat: this.chat.slice(-100) }); // RF-062, RN-073
      store.save();
      log('info', 'match.end', { tableId: this.id, matchId: m.id, winnerTeam: st.winnerTeam, score: st.score, reason: summary.endReason });

      // RF-155: sinaliza parceiros ranqueados que compartilham IP (possível multiconta)
      if (countsForRating) {
        for (const t of [0, 1]) {
          const a = this.seats[t]; const b = this.seats[t + 2];
          if (a.ip && a.ip === b.ip && !isLoopback(a.ip)) {
            ctx.mod.systemFlag(a.userId, 'conluio', `Parceiros em partida ranqueada com o mesmo IP: ${a.nickname} e ${b.nickname}.`, { matchId: m.id });
          }
        }
      }

      this.lastResult = {
        matchId: m.id, winnerTeam: summary.winnerTeam, score: summary.score, endReason: summary.endReason,
        ratingChanges: countsForRating ? deltas : null, hands: st.handNumber, abandonSeat,
      };
      // Amistosa: quem abandonou vira bot definitivamente (RN-107).
      this.seats.forEach((s, i) => {
        if (s?.kind === 'human' && s.abandoned) this.seats[i] = this.makeBot('medio');
      });
      // Ranqueada com abandono: o assento do abandonador fica livre.
      if (abandonSeat !== null && this.ranked) { const s = this.seats[abandonSeat]; if (s?.kind === 'human') userSeat.delete(s.userId); this.seats[abandonSeat] = null; }

      if (this.config.series && !voided && st.winnerTeam !== null) { // RN-009, RN-071
        this.series.wins[st.winnerTeam] += 1;
        this.lastResult.series = { ...this.series };
        if (Math.max(...this.series.wins) < 2 && this.seats.every(Boolean)) {
          this.status = 'between';
          this.startTimer({ kind: 'next_match', key: 'next_match', ms: 8000, fn: () => this.startMatch() }, 8000);
          this.persist();
          for (const s of this.humans()) ctx.hub.refreshPresence(s.userId);
          return;
        }
      }
      this.status = 'ended';
      if (this.seats.every(Boolean)) {
        const secs = settings.rematchSeconds;
        this.rematch = { votes: new Set(this.seats.map((s, i) => (s.kind === 'bot' ? i : -1)).filter((i) => i >= 0)), deadline: now() + secs * 1000 };
        this.startTimer({ kind: 'rematch', key: 'rematch', ms: secs * 1000, fn: () => this.endRematch() }, secs * 1000);
      } else this.endRematch(true);
      this.persist();
      for (const s of this.humans()) ctx.hub.refreshPresence(s.userId);
    }

    voteRematch(user, accept) {
      if (this.status !== 'ended' || !this.rematch) throw bad('Não há revanche em votação.');
      const seat = this.seatOf(user.id);
      if (seat < 0) throw forbidden();
      if (!accept) { this.systemChat(`${this.seats[seat].nickname} recusou a revanche.`); this.endRematch(); return; }
      this.rematch.votes.add(seat);
      if (this.rematch.votes.size === 4) { // RN-072: os 4 aceitam, mesmas duplas
        this.clearTimer();
        if (Math.max(...this.series.wins) >= 2) this.series = { wins: [0, 0], game: 0 };
        this.startMatch();
        return;
      }
      this.broadcast();
    }

    endRematch(silent = false) {
      this.clearTimer();
      this.rematch = null;
      if (this.series && Math.max(...this.series.wins) >= 2) this.series = { wins: [0, 0], game: 0 };
      if (this.origin === 'matchmaking') { this.close('A partida terminou. Volte ao lobby para jogar de novo.'); return; }
      this.status = 'waiting';
      this.match = null;
      for (const s of this.seats) if (s?.kind === 'human') s.ready = false;
      // Remove jogadores que saíram ou estão offline.
      this.seats.forEach((s, i) => { if (s?.kind === 'human' && !s.connected) this.vacate(i); });
      if (!silent) this.systemChat('Revanche não confirmada. Marquem "pronto" para jogar de novo.');
      this.persist();
      this.broadcast();
    }

    // ---- conexão (RN-102 a RN-107, UC-17) ----
    clearSeatTimers(i) {
      const t = this.seatTimers[i];
      if (t.reconnect) clearTimeout(t.reconnect);
      if (t.abandon) clearTimeout(t.abandon);
      if (t.vacate) clearTimeout(t.vacate);
      this.seatTimers[i] = {};
    }

    onSeatOffline(i) {
      const s = this.seats[i];
      if (!s || s.kind !== 'human') return;
      s.connected = false;
      const st = this.settings();
      if (this.status === 'waiting' || this.status === 'countdown') {
        s.ready = false;
        this.cancelCountdown();
        this.clearSeatTimers(i);
        this.seatTimers[i].vacate = setTimeout(() => { if (!this.seats[i]?.connected) { this.vacate(i); this.broadcast(); } }, st.reconnectSeconds * 1000);
        this.broadcast();
        return;
      }
      if (!this.active || s.abandoned) { this.broadcast(); return; }
      this.clearSeatTimers(i);
      this.seatTimers[i].abandon = setTimeout(() => this.abandon(i, 'timeout'), st.abandonSeconds * 1000); // RN-105
      if (!s.botControl && this.status === 'playing') {
        this.pausedSeats.add(i);
        this.seatTimers[i].reconnectDeadline = now() + st.reconnectSeconds * 1000;
        this.seatTimers[i].reconnect = setTimeout(() => {
          this.pausedSeats.delete(i);
          const seat = this.seats[i];
          if (seat && !seat.connected) { seat.botControl = true; this.systemChat(`${seat.nickname} não voltou a tempo; um bot conservador assumiu.`); }
          this.resume();
        }, st.reconnectSeconds * 1000);
        this.pause();
        this.systemChat(`${s.nickname} perdeu a conexão. Aguardando reconexão…`);
      }
      this.persist();
      this.broadcast();
    }

    onSeatOnline(i) {
      const s = this.seats[i];
      if (!s || s.kind !== 'human' || s.connected) return;
      s.connected = true;
      this.clearSeatTimers(i);
      if (this.pausedSeats.delete(i)) this.resume();
      if (s.botControl && !s.abandoned && !s.absent) { s.reclaim = true; this.tryReclaim(); }
      this.broadcast();
    }

    reclaim(user) {
      const i = this.seatOf(user.id);
      if (i < 0) throw forbidden();
      const s = this.seats[i];
      if (!s.botControl) return;
      s.reclaim = true;
      s.absent = false;
      this.tryReclaim();
      this.broadcast();
    }

    pause() {
      if (this.paused) return;
      this.paused = true;
      if (this.timer && this.timer.kind !== 'next_match') {
        this.remainingFor[this.timer.key] = this.timer.deadline - now();
        this.clearTimer();
      }
      this.clearBot();
    }

    resume() {
      if (!this.paused || this.pausedSeats.size) { this.broadcast(); return; }
      this.paused = false;
      this.schedule();
      this.broadcast();
    }

    /** Abandono deliberado ou por tempo (RN-105 a RN-107, UC-18). */
    abandon(i, why = 'leave') {
      const s = this.seats[i];
      if (!s || s.kind !== 'human' || s.abandoned) return;
      store.d.counters.abandons += 1;
      this.clearSeatTimers(i);
      this.pausedSeats.delete(i);
      userSeat.delete(s.userId);
      ctx.hub.refreshPresence(s.userId);
      if (this.ranked && this.match && this.match.state.status === 'playing') { // RN-106
        this.systemChat(`${s.nickname} abandonou a partida. Vitória da dupla adversária.`);
        this.match.abandonSeat = i;
        this.paused = false;
        this.applyAndAfter({ type: 'forfeit', team: teamOf(i), reason: why });
        return;
      }
      s.abandoned = true; // RN-107: o bot permanece no assento
      s.botControl = true;
      s.connected = false;
      this.systemChat(`${s.nickname} saiu da mesa; um bot continua no lugar.`);
      if (this.paused) this.resume();
      else { this.schedule(); this.broadcast(); }
      this.persist();
      if (this.humans().length === 0) this.close('Todos os jogadores humanos saíram.');
    }

    // ---- assentos e sala de espera ----
    makeBot(level = 'medio') {
      this.botCounter++;
      const used = new Set(this.seats.filter(Boolean).map((s) => s.nickname));
      const free = BOT_NAME_LIST.filter((n) => !used.has(n));
      const name = free.length ? free[Math.floor(Math.random() * free.length)] : botName(this.botCounter);
      return { kind: 'bot', botLevel: level, nickname: name, avatar: '🤖', ready: true, rating: null };
    }

    sit(user, seat, ip) {
      if (!Number.isInteger(seat) || seat < 0 || seat > 3) throw bad('Assento inválido.');
      if (this.status !== 'waiting') throw bad('A partida já começou; não é possível trocar de assento.'); // RN-006
      if (this.kicked.has(user.id)) throw forbidden('Você foi removido desta mesa pelo anfitrião.');
      const sanctions = ctx.mod.activeSanctions(user.id);
      if (sanctions.suspend) throw forbidden('Sua conta está suspensa e não pode jogar no momento.');
      if (this.ranked && !user.emailVerified) throw forbidden('Confirme seu e-mail para jogar partidas ranqueadas.'); // RF-002
      const current = this.seatOf(user.id);
      const other = userSeat.get(user.id);
      if (other && other !== this.id) throw bad('Você já está sentado em outra mesa. Saia dela primeiro.', 'other_table'); // RN-008
      if (this.seats[seat]) {
        if (current >= 0 && this.seats[seat].kind === 'human') return this.requestSwap(current, seat);
        throw bad('Este assento já está ocupado.', 'seat_taken');
      }
      if (this.ranked && !isLoopback(ip)) { // RN-084
        const rival = this.seats.find((s, i) => s && s.kind === 'human' && teamOf(i) !== teamOf(seat) && s.ip === ip && s.userId !== user.id);
        if (rival) throw forbidden('Não é permitido ocupar assentos em duplas adversárias a partir da mesma conexão em partidas ranqueadas.');
      }
      let entry;
      if (current >= 0) { entry = this.seats[current]; this.seats[current] = null; } else {
        entry = { kind: 'human', userId: user.id, nickname: user.nickname, avatar: user.avatar, rating: user.rating, ready: false, connected: ctx.hub.isOnline(user.id), ip, joinedAt: now() };
      }
      entry.ready = false;
      this.seats[seat] = entry;
      this.swapRequests = this.swapRequests.filter((r) => r.fromSeat !== current && r.toSeat !== current);
      userSeat.set(user.id, this.id);
      this.touch();
      this.persist();
      this.broadcast();
      ctx.hub.refreshPresence(user.id);
    }

    requestSwap(fromSeat, toSeat) { // RF-025, UC-09 A1
      if (this.swapRequests.some((r) => r.fromSeat === fromSeat && r.toSeat === toSeat)) return;
      this.swapRequests.push({ fromSeat, toSeat, at: now() });
      this.broadcast();
    }

    answerSwap(user, fromSeat, accept) {
      const toSeat = this.seatOf(user.id);
      const req = this.swapRequests.find((r) => r.toSeat === toSeat && r.fromSeat === fromSeat);
      if (!req) throw notFound('Pedido de troca não encontrado.');
      this.swapRequests = this.swapRequests.filter((r) => r !== req);
      if (accept && this.status === 'waiting' && this.seats[fromSeat] && this.seats[toSeat]) {
        [this.seats[fromSeat], this.seats[toSeat]] = [this.seats[toSeat], this.seats[fromSeat]];
        this.seats[fromSeat].ready = false; this.seats[toSeat].ready = false;
      }
      this.broadcast();
    }

    vacate(i) {
      const s = this.seats[i];
      if (!s) return;
      this.clearSeatTimers(i);
      if (s.kind === 'human') { userSeat.delete(s.userId); ctx.hub.refreshPresence(s.userId); }
      this.seats[i] = null;
      this.swapRequests = this.swapRequests.filter((r) => r.fromSeat !== i && r.toSeat !== i);
      this.cancelCountdown();
      if (s.kind === 'human' && s.userId === this.hostId) this.transferHost();
      this.persist();
    }

    transferHost() { // RN-113: passa ao jogador mais antigo
      const next = this.humans().sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) { this.hostId = next.userId; this.systemChat(`${next.nickname} agora é o anfitrião.`); }
    }

    stand(user) {
      const i = this.seatOf(user.id);
      if (i < 0) return;
      if (this.active) throw bad('A partida está em andamento. Use "Sair da partida".');
      this.vacate(i);
      if (!this.humans().length && this.origin === 'custom') { this.close('Mesa vazia.'); return; }
      this.broadcast();
    }

    setReady(user, ready) {
      const i = this.seatOf(user.id);
      if (i < 0) throw forbidden('Sente-se para marcar pronto.');
      if (!['waiting', 'countdown'].includes(this.status)) return;
      this.seats[i].ready = Boolean(ready);
      if (!ready) this.cancelCountdown(); // UC-10 A1
      else if (this.seats.every((s) => s && s.ready)) {
        if (this.ranked && this.seats.some((s) => s.kind !== 'human')) throw bad('Partidas ranqueadas exigem 4 humanos.'); // RN-103/112
        this.startCountdown(); // RN-007, RF-028
        return;
      }
      this.touch();
      this.broadcast();
    }

    addBot(user, seat, level) {
      this.requireHost(user);
      if (this.ranked) throw bad('Mesas ranqueadas não permitem bots.'); // RN-112
      if (this.status !== 'waiting') throw bad('Só é possível alterar assentos antes do início.');
      if (this.seats[seat]) throw bad('Assento ocupado.');
      if (!BOT_LEVELS.includes(level) || level === 'conservador') level = 'medio';
      this.seats[seat] = this.makeBot(level);
      this.touch();
      this.persist();
      if (this.seats.every((s) => s && s.ready)) { this.startCountdown(); return; }
      this.broadcast();
    }

    removeBot(user, seat) {
      this.requireHost(user);
      if (this.status !== 'waiting') throw bad('Só é possível alterar assentos antes do início.');
      if (this.seats[seat]?.kind !== 'bot') throw bad('Não há bot neste assento.');
      this.seats[seat] = null;
      this.persist();
      this.broadcast();
    }

    kick(user, targetId) { // RN-113, RF-030
      this.requireHost(user);
      if (this.status !== 'waiting') throw bad('Só é possível expulsar antes do início.');
      if (targetId === user.id) throw bad('Você não pode expulsar a si mesmo.');
      const i = this.seatOf(targetId);
      if (i >= 0) this.vacate(i);
      this.kicked.add(targetId);
      const conns = this.viewers.get(targetId);
      if (conns) for (const c of conns) { c.send({ t: 'table_closed', tableId: this.id, reason: 'Você foi removido da mesa pelo anfitrião.' }); c.tables.delete(this.id); }
      this.viewers.delete(targetId);
      this.broadcast();
    }

    updateConfig(user, patch) {
      this.requireHost(user);
      if (this.status !== 'waiting') throw bad('As configurações ficam travadas após o início.'); // RN-111
      if (this.ranked) throw bad('Mesas ranqueadas usam as regras padrão.');
      Object.assign(this.config, sanitizeConfig({ ...this.config, ...patch }, this.settings()));
      for (const s of this.seats) if (s?.kind === 'human') s.ready = false;
      this.systemChat('O anfitrião alterou as configurações da mesa.');
      this.persist();
      this.broadcast();
    }

    requireHost(user) { if (this.hostId !== user.id) throw forbidden('Apenas o anfitrião pode fazer isso.'); }

    // ---- chat (RN-080 a RN-082, RN-138, UC-29) ----
    chatMessage(user, { text, quick }) {
      if (!this.viewers.has(user.id) && this.seatOf(user.id) < 0) throw forbidden();
      const muted = ctx.mod.activeSanctions(user.id).mute;
      let content;
      if (quick) {
        content = QUICK_MESSAGES[quick];
        if (!content) throw bad('Mensagem rápida inválida.');
      } else {
        if (muted) throw bad('Você está silenciado e só pode usar mensagens rápidas.', 'muted'); // RN-138
        if (this.settings().chatRequiresVerified && !user.emailVerified) throw bad('Confirme seu e-mail para usar o chat livre.', 'unverified'); // RF-129
        content = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!content) return;
        if (ctx.social.chatFilter.isForbidden(content)) throw bad('Mensagem bloqueada pelo filtro de conduta.', 'filtered'); // UC-29 E1
      }
      if (!ctx.chatLimiter.take(user.id)) throw bad('Muitas mensagens seguidas. Aguarde alguns segundos.', 'rate_limited'); // UC-29 E2
      const seat = this.seatOf(user.id);
      const m = { id: uid(), userId: user.id, nickname: user.nickname, seat: seat >= 0 ? seat : null, text: content, quick: Boolean(quick), at: now() };
      this.chat.push(m);
      if (this.chat.length > 200) this.chat.splice(0, this.chat.length - 200);
      for (const [vid, conns] of this.viewers) {
        if (ctx.social.hasMuted(vid, user.id)) continue;
        for (const c of conns) c.send({ t: 'chat', tableId: this.id, message: m });
      }
      this.touch();
    }

    // ---- persistência / encerramento ----
    serialize() {
      return {
        id: this.id, code: this.code, name: this.name, hostId: this.hostId, visibility: this.visibility,
        passwordHash: this.passwordHash, ranked: this.ranked, config: this.config, origin: this.origin, status: this.status,
        seats: this.seats.map((s) => (s ? { ...s } : null)), chat: this.chat.slice(-50), series: this.series,
        createdAt: this.createdAt, botCounter: this.botCounter, invited: [...this.invited], kicked: [...this.kicked],
        match: this.match && this.status === 'playing' ? {
          id: this.match.id, seed: this.match.seed, config: this.match.config, actions: this.match.actions,
          startedAt: this.match.startedAt, onzePlayed: this.match.onzePlayed,
        } : null,
      };
    }

    persist() {
      if (this.closed) return;
      store.d.tables[this.id] = this.serialize();
      store.save();
    }

    close(reason = 'Mesa encerrada.') {
      if (this.closed) return;
      this.closed = true;
      this.clearTimer(); this.clearBot();
      for (let i = 0; i < 4; i++) this.clearSeatTimers(i);
      for (const s of this.seats) if (s?.kind === 'human' && userSeat.get(s.userId) === this.id) { userSeat.delete(s.userId); ctx.hub.refreshPresence(s.userId); }
      for (const conns of this.viewers.values()) for (const c of conns) { c.send({ t: 'table_closed', tableId: this.id, reason }); c.tables.delete(this.id); }
      this.viewers.clear();
      tables.delete(this.id);
      delete store.d.tables[this.id];
      store.save();
      scheduleLobby();
    }
  }

  // -------------------------------------------------------------------------
  function sanitizeConfig(c, settings) {
    return {
      turnSeconds: Math.min(60, Math.max(15, Math.round(Number(c.turnSeconds) || settings.turnSeconds))), // RN-100
      coveredCard: Boolean(c.coveredCard),
      series: Boolean(c.series),
      allTieRule: c.allTieRule === 'none' ? 'none' : 'mao',
      allowSpectators: c.allowSpectators !== false,
    };
  }

  function rankedConfig(settings) { // RN-112: conjunto padrão
    return { turnSeconds: settings.turnSeconds, coveredCard: false, series: false, allTieRule: 'mao', allowSpectators: true };
  }

  function scheduleLobby() {
    if (lobbyTimer) return;
    lobbyTimer = setTimeout(() => { lobbyTimer = null; ctx.hub.broadcastLobby(listPublic()); }, 400); // RNF-006
  }

  function listPublic() {
    return [...tables.values()].filter((t) => t.visibility === 'public' && !t.closed).map((t) => t.publicInfo())
      .sort((a, b) => b.free - a.free || (a.status === 'waiting' ? -1 : 1));
  }

  function create(user, body, ip) {
    if (userSeat.has(user.id) && tables.get(userSeat.get(user.id))?.active) throw bad('Você já está em uma partida.', 'in_match'); // UC-07 E1
    if (ctx.mod.activeSanctions(user.id).suspend) throw forbidden('Sua conta está suspensa.');
    const ranked = Boolean(body.ranked);
    if (ranked && !user.emailVerified) throw forbidden('Confirme seu e-mail para criar mesas ranqueadas.'); // UC-07 E2
    const settings = ctx.settings.get();
    const visibility = body.visibility === 'private' ? 'private' : 'public';
    const name = String(body.name || '').trim().slice(0, 40) || `Mesa de ${user.nickname}`;
    if (ctx.social.chatFilter.isForbidden(name)) throw bad('O nome da mesa contém termos não permitidos.');
    const t = new Table({
      name, hostId: user.id, visibility, ranked,
      passwordHash: visibility === 'private' && body.password ? sha256(`${body.password}`) : null,
      config: ranked ? rankedConfig(settings) : sanitizeConfig(body, settings),
    });
    while ([...tables.values()].some((x) => x.code === t.code)) t.code = genCode();
    tables.set(t.id, t);
    // Sai de uma mesa em espera anterior, se houver.
    const prev = userSeat.get(user.id);
    if (prev && tables.get(prev)) tables.get(prev).stand(user);
    t.sit(user, 0, ip); // UC-07: anfitrião no assento 0
    log('info', 'table.create', { tableId: t.id, ranked, visibility });
    return t;
  }

  /** Cria a mesa ranqueada de uma partida formada pelo matchmaking (UC-11). */
  function createMatchmade(teams) {
    const settings = ctx.settings.get();
    const t = new Table({ name: 'Partida rápida ranqueada', hostId: teams[0][0], visibility: 'private', ranked: true, origin: 'matchmaking', config: rankedConfig(settings) });
    const order = [teams[0][0], teams[1][0], teams[0][1], teams[1][1]]; // assentos 0-2 dupla A, 1-3 dupla B
    order.forEach((userId, seat) => {
      const u = store.d.users[userId];
      t.seats[seat] = { kind: 'human', userId, nickname: u.nickname, avatar: u.avatar, rating: u.rating, ready: true, connected: ctx.hub.isOnline(userId), ip: u.lastIp, joinedAt: now() + seat };
      userSeat.set(userId, t.id);
      t.invited.add(userId);
      for (const conn of ctx.hub.connsOf(userId)) t.addViewer(userId, conn);
    });
    tables.set(t.id, t);
    t.startCountdown();
    return t;
  }

  function join(user, conn, { id, code, password, spectate }) {
    let t = id ? tables.get(id) : [...tables.values()].find((x) => x.code === String(code || '').toUpperCase());
    if (!t || t.closed) throw notFound('Mesa não encontrada ou já encerrada.');
    const seated = t.seatOf(user.id) >= 0;
    if (!seated) {
      if (t.visibility === 'private' && id && !code && !t.invited.has(user.id) && t.hostId !== user.id) throw notFound('Mesa não encontrada.');
      if (t.kicked.has(user.id)) throw forbidden('Você foi removido desta mesa.');
      if (t.visibility === 'private' && (ctx.social.blocked(user.id, t.hostId))) throw forbidden('Você não pode entrar nesta mesa.'); // RN-085
      if (t.passwordHash && !t.invited.has(user.id) && sha256(`${password || ''}`) !== t.passwordHash) {
        throw bad(password ? 'Senha incorreta.' : 'Esta mesa exige senha.', 'password_required');
      }
      if (t.active || t.status === 'ended') {
        if (!t.config.allowSpectators && t.status !== 'ended') throw forbidden('O anfitrião desabilitou espectadores nesta mesa.'); // RF-142
        const specs = [...t.viewers.keys()].filter((u) => t.seatOf(u) < 0).length;
        if (specs >= ctx.settings.get().maxSpectators) throw bad('Limite de espectadores atingido.'); // RF-143
      }
      if (t.passwordHash || t.visibility === 'private') t.invited.add(user.id);
    }
    t.addViewer(user.id, conn);
    conn.send(t.stateFor(user.id));
    t.sendChatHistory(user.id, conn);
    if (seated) t.onSeatOnline(t.seatOf(user.id));
    return t;
  }

  function leave(user, conn, tableId, { abandon = false } = {}) {
    const t = tables.get(tableId);
    if (!t) return;
    const i = t.seatOf(user.id);
    if (i >= 0) {
      if (t.active) {
        if (!abandon) throw bad('Confirme o abandono da partida.', 'confirm_abandon');
        t.abandon(i, 'leave');
      } else if (!t.closed) {
        t.vacate(i);
        if (!t.humans().length && t.origin === 'custom') t.close('Mesa vazia.');
        else t.broadcast();
      }
    }
    if (t.closed) return;
    const set = t.viewers.get(user.id);
    if (set) for (const c of set) c.tables.delete(t.id);
    t.viewers.delete(user.id);
    t.broadcast();
  }

  function onUserOnline(userId, conn) {
    const tid = userSeat.get(userId);
    const t = tid && tables.get(tid);
    if (!t) return;
    t.addViewer(userId, conn);
    t.onSeatOnline(t.seatOf(userId));
    conn.send(t.stateFor(userId));
    t.sendChatHistory(userId, conn);
  }

  function onUserOffline(userId) {
    const tid = userSeat.get(userId);
    const t = tid && tables.get(tid);
    if (!t) return;
    const i = t.seatOf(userId);
    if (i >= 0) t.onSeatOffline(i);
  }

  function onConnClosed(conn) {
    for (const tid of conn.tables) tables.get(tid)?.removeViewerConn(conn);
  }

  const tableOfUser = (userId) => tables.get(userSeat.get(userId)) || null;
  function activeMatchFor(userId) { const t = tableOfUser(userId); return t && t.active ? t : null; }

  function invite(user, tableId, friendId) { // UC-08
    const t = tables.get(tableId);
    if (!t) throw notFound('Mesa não encontrada.');
    if (t.seatOf(user.id) < 0) throw forbidden('Apenas jogadores sentados podem convidar.');
    if (!ctx.social.areFriends(user.id, friendId)) throw bad('Você só pode convidar amigos.');
    if (activeMatchFor(friendId)) throw bad('Indisponível: o jogador está em partida.', 'unavailable'); // UC-08 E2
    if (!t.seats.some((s) => !s)) throw bad('A mesa está cheia.'); // UC-08 E3
    if (ctx.social.blocked(user.id, friendId)) return { ok: true }; // UC-08 E1: não entregue, sem informar o motivo
    t.invited.add(friendId);
    const friend = store.d.users[friendId];
    if (friend?.prefs?.notifyInvites !== false) {
      ctx.social.notify(friendId, { type: 'table_invite', text: `${user.nickname} convidou você para a mesa "${t.name}".`, data: { tableId: t.id, code: t.code } });
    }
    return { ok: true };
  }

  /** Remove um usuário sancionado de qualquer mesa (suspensão/banimento). */
  function forceLeave(userId, why) {
    const t = tableOfUser(userId);
    if (!t) return;
    const i = t.seatOf(userId);
    if (t.active) t.abandon(i, why);
    else { t.vacate(i); t.broadcast(); }
  }

  /** Encerramento administrativo (RF-163). treatment: 'void' anula; 'leader' dá a vitória a quem lidera. */
  function adminClose(tableId, treatment = 'void') {
    const t = tables.get(tableId);
    if (!t) throw notFound('Mesa não encontrada.');
    if (t.match && t.status === 'playing') {
      const st = t.match.state;
      if (treatment === 'leader' && st.score[0] !== st.score[1]) {
        const losing = st.score[0] < st.score[1] ? 0 : 1;
        applyAction(st, { type: 'forfeit', team: losing });
        t.match.actions.push({ type: 'forfeit', team: losing, admin: true, at: now() });
        t.finishMatch();
      } else {
        st.status = 'finished'; st.winnerTeam = null; st.endReason = 'void';
        t.finishMatch({ voided: true });
      }
    }
    t.close('A mesa foi encerrada pela administração.');
  }

  /** Contexto anexado às denúncias (RF-128): chat recente e eventos da partida. */
  function reportContext({ tableId, matchId, targetId }) {
    const t = tableId ? tables.get(tableId) : tableOfUser(targetId);
    if (t) {
      return { tableId: t.id, tableName: t.name, matchId: t.match?.id || t.lastResult?.matchId || matchId || null, chat: t.chat.slice(-50), actions: t.match ? t.match.actions.slice(-80) : [] };
    }
    if (matchId) {
      const rec = store.loadMatch(matchId);
      if (rec) return { matchId, tableName: rec.tableName, chat: (rec.chat || []).slice(-50), actions: rec.actions.slice(-80) };
    }
    return { matchId: matchId || null, chat: [], actions: [] };
  }

  /** Quadros do replay com todas as cartas reveladas (RF-136, RN-086). */
  function replayFrames(matchId) {
    const rec = store.loadMatch(matchId);
    if (!rec) throw notFound('Partida não encontrada.');
    const frames = [];
    const state = createMatch({ seed: rec.seed, config: rec.config });
    frames.push({ action: null, view: fullView(state) });
    for (const a of rec.actions) {
      const res = applyAction(state, a);
      if (!res.ok) break;
      frames.push({ action: a, events: res.events, view: fullView(state) });
    }
    return { match: { ...rec, actions: undefined, chat: undefined, seed: rec.seed }, frames };
  }

  /** Recupera mesas ativas após reinício do servidor (RNF-023): estado reconstruído pelo log. */
  function restore() {
    let n = 0;
    for (const snap of Object.values(store.d.tables)) {
      try {
        const t = new Table(snap);
        if (snap.match) {
          t.match = { ...snap.match, state: replay(snap.match.seed, snap.match.config, snap.match.actions.filter((a) => a.type !== 'forfeit')) };
          t.match.onzePlayed ||= [];
        } else if (['playing', 'countdown', 'between'].includes(t.status)) t.status = 'waiting';
        if (t.status === 'ended') t.status = 'waiting';
        for (const s of t.seats) if (s?.kind === 'human') { s.connected = false; if (!s.abandoned) userSeat.set(s.userId, t.id); if (t.status === 'waiting') s.ready = false; }
        tables.set(t.id, t);
        if (t.status === 'playing') {
          t.schedule();
          t.seats.forEach((s, i) => { if (s?.kind === 'human' && !s.abandoned && !s.botControl) t.onSeatOffline(i); });
        }
        n++;
      } catch (e) {
        log('error', 'table.restore_failed', { tableId: snap.id, error: e.message });
        delete store.d.tables[snap.id];
      }
    }
    if (n) log('info', 'tables.restored', { count: n });
  }

  /** Encerra mesas ociosas (RN-108). */
  function sweep() {
    const limit = ctx.settings.get().idleTableMinutes * 60000;
    for (const t of tables.values()) {
      if (t.status === 'waiting' && now() - t.lastActivity > limit) t.close('Mesa encerrada por inatividade.');
    }
  }

  function get(id) { const t = tables.get(id); if (!t) throw notFound('Mesa não encontrada.'); return t; }

  function metrics() {
    const all = [...tables.values()];
    return { tables: all.length, playing: all.filter((t) => t.status === 'playing').length, waiting: all.filter((t) => t.status === 'waiting').length };
  }

  function adminList() {
    return [...tables.values()].map((t) => ({ ...t.publicInfo(), code: t.code, matchId: t.match?.id || null }));
  }

  /** Encerra o servidor com segurança (RNF-022): persiste o estado das partidas em curso. */
  function shutdown() {
    for (const t of tables.values()) { t.clearTimer(); t.clearBot(); t.persist(); }
  }

  return {
    create, createMatchmade, join, leave, get, listPublic, onUserOnline, onUserOffline, onConnClosed, tableOfUser,
    activeMatchFor, invite, forceLeave, adminClose, reportContext, replayFrames, restore, sweep, metrics, adminList, shutdown,
    tokenForTests: token,
  };
}
