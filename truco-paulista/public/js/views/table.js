// Mesa: sala de espera e partida (UC-09, UC-10, UC-12 a UC-18, UC-29; RF-070 a RF-081).
import { h, mount, toast, modal, confirmDialog, promptDialog, copyText, fmtSecs, navigate } from '../ui.js';
import { post, get } from '../api.js';
import { socket } from '../socket.js';
import { state, confirmPlayEnabled, prefs } from '../state.js';
import { cardEl, strengthReference, cardLabel } from '../cards.js';
import { play } from '../sound.js';

const RAISE = { 3: 'TRUCO', 6: 'SEIS', 9: 'NOVE', 12: 'DOZE' };
const RAISE_TITLE = { 3: 'Truco', 6: 'Seis', 9: 'Nove', 12: 'Doze' };
const BOT_LEVEL_LABEL = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil', conservador: 'Conservador' };
const POS = ['bottom', 'right', 'top', 'left'];
const actionId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function tableView(root, { id, code }, query) {
  const training = query.get('treino') === '1';
  let tableId = id || null;
  let ts = null; // última mensagem 'table'
  let chat = [];
  let selected = null;
  let coverMode = false;
  let flash = null;
  let unread = 0;
  let chatOpen = window.matchMedia('(min-width: 1100px)').matches;
  let lastTurnMine = false;
  let seenPlays = new Set();
  let trainingSetupDone = false;
  let closed = false;
  const offs = [];

  const main = h('div.table-main');
  const chatList = h('ol.chat-list', { 'aria-live': 'polite', 'aria-label': 'Mensagens do chat' });
  const chatInput = h('input', { name: 'msg', maxlength: 200, autocomplete: 'off', placeholder: 'Mensagem para a mesa…', 'aria-label': 'Mensagem' });
  const chatToggleBadge = h('span.badge', { hidden: true });
  const chatPanel = h('aside.chat-panel', { 'aria-label': 'Chat da mesa' },
    h('div.chat-head', h('strong', 'Chat da mesa'), h('small.muted', 'visível a todos'), h('button.icon-btn.chat-close', { 'aria-label': 'Fechar chat', onclick: () => toggleChat(false) }, '✕')),
    chatList,
    h('div.quick-row', Object.entries(state.config?.quickMessages || {}).map(([k, v]) => h('button.chip', { onclick: () => sendChat({ quick: k }) }, v))),
    h('form.chat-form', { onsubmit: (e) => { e.preventDefault(); const t = chatInput.value.trim(); if (t) sendChat({ text: t }); } }, chatInput, h('button.btn.small.primary', { type: 'submit' }, 'Enviar')));
  const chatFab = h('button.chat-fab', { 'aria-label': 'Abrir chat', onclick: () => toggleChat(!chatOpen) }, '💬', chatToggleBadge);
  const layout = h('div.table-layout', main, chatPanel, chatFab);
  mount(root, h('section.table-page', layout));
  root.classList.add('wide');
  toggleChat(chatOpen);

  function toggleChat(open) {
    chatOpen = open;
    layout.classList.toggle('chat-open', open);
    if (open) { unread = 0; chatToggleBadge.hidden = true; chatList.scrollTop = chatList.scrollHeight; }
  }

  // ---------------------------------------------------------------------------
  // Comunicação
  // ---------------------------------------------------------------------------
  async function join(password) {
    try {
      await socket.send('table_join', { id: tableId, code, password });
    } catch (e) {
      if (e.code === 'password_required') {
        const pw = await promptDialog('Mesa com senha', 'Senha da mesa', { type: 'password', ok: 'Entrar' });
        if (pw !== null) return join(pw);
        navigate('/');
        return undefined;
      }
      if (e.code === 'disconnected' || e.code === 'timeout') return undefined;
      mount(main, h('div.page.center', h('h1', 'Não foi possível entrar'), h('p', e.message), h('a.btn.primary', { href: '#/' }, 'Voltar ao lobby')));
    }
    return undefined;
  }

  offs.push(socket.on('table', (m) => {
    if (tableId && m.table.id !== tableId) return;
    if (!tableId) {
      if (code && m.table.code !== code.toUpperCase()) return;
      tableId = m.table.id;
      history.replaceState(null, '', `#/mesa/${tableId}${training ? '?treino=1' : ''}`);
    }
    const prev = ts;
    ts = m;
    handleEvents(m, prev);
    render();
    maybeSetupTraining();
  }));
  offs.push(socket.on('chat_history', (m) => { if (m.tableId === tableId) { chat = m.messages; renderChat(); } }));
  offs.push(socket.on('chat', (m) => {
    if (m.tableId !== tableId) return;
    chat.push(m.message);
    if (chat.length > 200) chat.shift();
    appendChat(m.message);
    if (!chatOpen && !m.message.system) { unread++; chatToggleBadge.hidden = false; chatToggleBadge.textContent = unread; }
  }));
  offs.push(socket.on('table_closed', (m) => {
    if (m.tableId !== tableId || closed) return;
    closed = true;
    toast(m.reason, 'info', 5000);
    navigate('/');
  }));
  offs.push(socket.on('state', (s) => { if (s === 'open') join(); render(); }));
  offs.push(socket.on('me', () => render()));
  if (socket.state === 'open') join();

  const tick = setInterval(updateTimers, 250);
  const onKey = (e) => keyboard(e);
  document.addEventListener('keydown', onKey);

  function act(action) {
    return socket.send('act', { tableId, id: actionId(), action }).catch((e) => {
      if (e.code === 'no_pending' && action.type === 'respond') toast('Seu parceiro já respondeu ao pedido.', 'info');
      else toast(e.message, 'error');
    });
  }
  function cmd(t, payload = {}) {
    return socket.send(t, { tableId, ...payload }).catch((e) => toast(e.message, 'error'));
  }
  function sendChat(payload) {
    socket.send('chat', { tableId, ...payload }).then(() => { if (payload.text) chatInput.value = ''; }).catch((e) => toast(e.message, 'error'));
  }

  // ---------------------------------------------------------------------------
  // Eventos → sons e destaques
  // ---------------------------------------------------------------------------
  function teamName(team) {
    const myTeam = ts?.game?.team;
    if (myTeam === null || myTeam === undefined) return team === 0 ? 'Dupla A' : 'Dupla B';
    return team === myTeam ? 'Nós' : 'Eles';
  }
  const nick = (seat) => ts?.table.seats[seat]?.nickname || `Assento ${seat + 1}`;

  function handleEvents(m, prev) {
    const g = m.game;
    for (const e of m.events || []) {
      if (e.type === 'card_played') play('card');
      if (e.type === 'raise') { play('truco'); setFlash(`${RAISE[e.value]}!`, 'truco', 1600, nick(e.seat)); }
      if (e.type === 'accept') setFlash('Aceito!', 'info', 1000, `Vale ${e.value}`);
      if (e.type === 'run') setFlash('Correu!', 'info', 1400, `${nick(e.seat)} correu`);
      if (e.type === 'new_hand') { play('deal'); seenPlays = new Set(); selected = null; coverMode = false; if (e.kind !== 'normal') setFlash(e.kind === 'onze' ? 'MÃO DE ONZE' : 'MÃO DE FERRO', 'special', 2200, e.kind === 'onze' ? 'Vale 3 · sem truco' : 'Cartas às cegas · quem vencer, leva'); }
      if (e.type === 'hand_end') {
        const txt = e.winnerTeam === null ? 'Ninguém pontua' : `${teamName(e.winnerTeam)} +${e.points}`;
        const sub = e.reason === 'run' ? 'Correram do pedido' : e.reason === 'onze_run' ? 'Correram da mão de onze' : 'Fim da mão';
        setFlash(txt, e.winnerTeam === g?.team ? 'good' : e.winnerTeam === null ? 'info' : 'bad', 2200, sub);
      }
      if (e.type === 'match_end') play(g?.team === null || g?.team === undefined ? 'win' : e.winnerTeam === g.team ? 'win' : 'lose');
      if (e.type === 'match_start') { seenPlays = new Set(); flash = null; }
    }
    const mine = Boolean(g?.allowed?.play);
    if (mine && !lastTurnMine && !(m.events || []).some((e) => e.type === 'new_hand')) play('turn');
    lastTurnMine = mine;
    if (!g?.allowed?.play) selected = null;
    if (prev?.table.status !== m.table.status && m.table.status === 'countdown') play('alert');
  }

  function setFlash(text, kind, ms, sub) {
    flash = { text, kind, sub, until: Date.now() + ms };
    setTimeout(() => { if (flash && Date.now() >= flash.until) { flash = null; render(); } }, ms + 30);
  }

  // ---------------------------------------------------------------------------
  // Renderização
  // ---------------------------------------------------------------------------
  function render() {
    if (!ts || closed) { if (!ts) mount(main, h('div.loading', h('span.spinner'), ' Entrando na mesa…')); return; }
    const st = ts.table.status;
    if ((st === 'waiting' || st === 'countdown') && !ts.game) mount(main, renderWaiting());
    else if ((st === 'waiting' || st === 'countdown') && ts.game) mount(main, renderWaiting());
    else mount(main, renderGame());
    updateTimers();
    chatInput.disabled = (state.me?.sanctions || []).some((s) => s.type === 'mute');
    chatInput.placeholder = chatInput.disabled ? 'Silenciado: use mensagens rápidas' : 'Mensagem para a mesa…';
  }

  // --- Sala de espera ---
  function renderWaiting() {
    const t = ts.table;
    const you = t.you;
    const base = you.seat ?? 0;
    const tags = [
      h(`span.tag.${t.ranked ? 'ranked' : 'friendly'}`, t.ranked ? 'Ranqueada' : 'Amistosa'),
      h('span.tag', t.visibility === 'private' ? '🔒 Privada' : '🌐 Pública'),
      h('span.tag', `⏱ ${t.config.turnSeconds} s`),
      t.config.coveredCard ? h('span.tag', 'Carta coberta') : null,
      t.config.series ? h('span.tag', 'Melhor de 3') : null,
      h('span.tag', t.config.allTieRule === 'none' ? 'Empate total: ninguém pontua' : 'Empate total: dupla mão'),
    ];
    const head = h('div.wait-head',
      h('div', h('h1', t.name), h('div.tags', tags)),
      h('div.wait-actions',
        t.code ? h('div.code-box', h('span.muted', 'Código'), h('strong.code', t.code),
          h('button.btn.small', { onclick: () => copyText(`${location.origin}/#/m/${t.code}`) }, 'Copiar link')) : null,
        you.seat !== null ? h('button.btn.small', { onclick: openInvite }, '✉ Convidar amigos') : null,
        you.isHost && !t.ranked ? h('button.btn.small.ghost', { onclick: openConfig }, '⚙ Regras') : null,
        h('button.btn.small.ghost', { onclick: leaveTable }, 'Sair da mesa')));

    const slots = [0, 1, 2, 3].map((off) => {
      const seat = (base + off) % 4;
      return h(`div.wait-slot.pos-${POS[off]}.team-${seat % 2}`, seatSlot(seat));
    });
    const swaps = t.swapRequests.map((r) => h('div.banner.action',
      h('span', `${r.nickname} quer trocar de lugar com você.`),
      h('button.btn.small.primary', { onclick: () => cmd('swap_answer', { fromSeat: r.fromSeat, accept: true }) }, 'Aceitar'),
      h('button.btn.small.ghost', { onclick: () => cmd('swap_answer', { fromSeat: r.fromSeat, accept: false }) }, 'Recusar')));

    let center;
    if (t.status === 'countdown') center = h('div.countdown', h('span', 'Começando em'), h('strong', { dataset: { deadline: t.timer?.deadline } }, '5'));
    else {
      const filled = t.seats.filter(Boolean).length;
      center = h('div.wait-center', h('div.team-legend', h('span.team-0', 'Dupla A: assentos opostos'), h('span.team-1', 'Dupla B: assentos opostos')),
        h('p', filled < 4 ? `Aguardando jogadores (${filled}/4)` : 'Todos sentados. Marquem "pronto"!'));
    }
    const me = you.seat !== null ? t.seats[you.seat] : null;
    const readyBar = me ? h('div.ready-bar',
      h(`button.btn.big${me.ready ? '' : '.primary'}`, { onclick: () => cmd('ready', { ready: !me.ready }) }, me.ready ? '✓ Pronto — desmarcar' : 'Estou pronto'),
      h('button.btn.ghost', { onclick: () => cmd('stand') }, 'Levantar')) : h('p.muted.center', 'Escolha um assento livre para jogar.');

    return h('div.waiting', head, swaps, h('div.wait-table', slots, center), readyBar, t.lastResult ? lastResultBox(t.lastResult) : null);
  }

  function seatSlot(seat) {
    const t = ts.table;
    const s = t.seats[seat];
    const you = t.you;
    const team = h(`span.team-label.team-${seat % 2}`, seat % 2 === 0 ? 'Dupla A' : 'Dupla B');
    if (!s) {
      const level = h('select.small', { 'aria-label': 'Nível do bot' }, ['facil', 'medio', 'dificil'].map((l) => h('option', { value: l, selected: l === 'medio' }, BOT_LEVEL_LABEL[l])));
      return [team, h('div.slot-empty', h('span.muted', 'Lugar vago'),
        h('button.btn.small.primary', { onclick: () => sit(seat) }, you.seat === null ? 'Sentar aqui' : 'Mudar para cá'),
        you.isHost && !t.ranked ? h('div.bot-add', level, h('button.btn.small', { onclick: () => cmd('add_bot', { seat, level: level.value }) }, '+ Bot')) : null)];
    }
    const isMe = seat === you.seat;
    const partnerOfMe = you.seat !== null && seat === (you.seat + 2) % 4;
    return [team, h(`div.slot-filled${isMe ? '.me' : ''}`,
      h('span.avatar.lg', s.avatar),
      h('div.slot-info',
        h('button.linklike.nick', { onclick: () => s.userId && playerMenu(s) }, s.nickname, isMe ? ' (você)' : partnerOfMe ? ' · parceiro' : ''),
        h('small.muted', s.kind === 'bot' ? `Bot · ${BOT_LEVEL_LABEL[s.botLevel] || ''}` : `${s.rating ?? ''} pts`, s.userId === t.hostId ? ' · 👑 anfitrião' : ''),
        h(`span.ready-flag${s.ready ? '.on' : ''}`, s.ready ? '✓ Pronto' : s.connected ? 'Aguardando…' : 'Desconectado')),
      h('div.slot-actions',
        you.isHost && s.kind === 'bot' ? h('button.btn.small.ghost', { onclick: () => cmd('remove_bot', { seat }) }, 'Remover') : null,
        you.isHost && s.kind === 'human' && !isMe ? h('button.btn.small.ghost', { onclick: async () => { if (await confirmDialog('Expulsar jogador', `Remover ${s.nickname} da mesa?`, { ok: 'Expulsar', danger: true })) cmd('kick', { userId: s.userId }); } }, 'Expulsar') : null,
        !isMe && s.kind === 'human' && you.seat !== null ? h('button.btn.small.ghost', { onclick: () => sit(seat) }, 'Pedir troca') : null))];
  }

  async function sit(seat) {
    if (!state.me?.prefs?.conductAccepted) {
      const ok = await confirmDialog('Código de conduta', 'Respeito na mesa, nada de combinar jogadas por fora, sem revelar cartas de outros e sem abandonar ranqueadas. Concorda?', { ok: 'Li e concordo' });
      if (!ok) return;
      await import('../api.js').then((m) => m.patch('/api/me', { prefs: { conductAccepted: true } }));
    }
    cmd('sit', { seat });
  }

  function maybeSetupTraining() {
    if (!training || trainingSetupDone || !ts) return;
    const t = ts.table;
    if (!t.you.isHost || t.status !== 'waiting') return;
    trainingSetupDone = true;
    (async () => {
      for (const seat of [1, 2, 3]) if (!t.seats[seat]) await socket.send('add_bot', { tableId, seat, level: seat === 2 ? 'medio' : 'facil' }).catch(() => {});
      await socket.send('ready', { tableId, ready: true }).catch(() => {});
    })();
  }

  // --- Partida ---
  function renderGame() {
    const t = ts.table;
    const g = ts.game;
    if (!g) return h('div.loading', 'Carregando…');
    const hand = g.hand;
    const you = t.you.seat;
    const base = you ?? 0;
    const myTeam = g.team;
    const scoreA = h(`div.score.team-${myTeam === null ? 0 : myTeam}`, h('span.label', myTeam === null ? 'Dupla A' : 'Nós'), h('strong', myTeam === null ? g.score[0] : g.score[myTeam]));
    const scoreB = h(`div.score.team-${myTeam === null ? 1 : 1 - myTeam}`, h('span.label', myTeam === null ? 'Dupla B' : 'Eles'), h('strong', myTeam === null ? g.score[1] : g.score[1 - myTeam]));
    const kindBadge = hand.kind === 'onze' ? h('span.kind.onze', 'Mão de onze') : hand.kind === 'ferro' ? h('span.kind.ferro', 'Mão de ferro') : null;
    const series = t.series ? h('div.series', `Série: ${myTeam === 1 ? t.series.wins[1] : t.series.wins[0]} × ${myTeam === 1 ? t.series.wins[0] : t.series.wins[1]}`) : null;
    const scorebar = h('div.scorebar',
      scoreA,
      h('div.hand-value', h('span.label', 'Mão vale'), h('strong', hand.value), kindBadge, series),
      scoreB,
      h('div.bar-tools',
        h('button.icon-btn', { 'aria-label': 'Ordem das cartas e manilhas', title: 'Força das cartas', onclick: () => modal('Força das cartas', strengthReference(hand.manilha)) }, '?'),
        h('button.icon-btn', { 'aria-label': 'Histórico da mão', title: 'Histórico da mão', onclick: openHistory }, '☰'),
        h('button.icon-btn', { 'aria-label': prefs().sound === false ? 'Ativar som' : 'Desativar som', onclick: toggleSound }, prefs().sound === false ? '🔇' : '🔊'),
        h('button.btn.small.ghost', { onclick: leaveTable }, t.you.spectator ? 'Sair' : 'Sair da partida')));

    const seats = [0, 1, 2, 3].map((off) => {
      const seat = (base + off) % 4;
      if (off === 0 && you !== null) return null;
      return h(`div.seat-pos.pos-${POS[off]}`, seatBadge(seat, off));
    });

    const trick = hand.tricks[hand.tricks.length - 1];
    const trickSlots = [0, 1, 2, 3].map((off) => {
      const seat = (base + off) % 4;
      const p = trick.plays.find((x) => x.seat === seat);
      if (!p) return h(`div.trick-slot.pos-${POS[off]}`);
      const key = `${hand.number}:${hand.tricks.length}:${seat}`;
      const isNew = !seenPlays.has(key);
      seenPlays.add(key);
      const winning = trick.winnerSeat === seat;
      return h(`div.trick-slot.pos-${POS[off]}${winning ? '.winner' : ''}`,
        cardEl(p.card, { manilha: hand.manilha, covered: p.covered, extraClass: isNew ? `fly-from-${POS[off]}` : '' }));
    });
    const pips = h('div.pips', { 'aria-label': 'Resultado das vazas' }, [0, 1, 2].map((i) => {
      const r = hand.results[i];
      const cls = r === undefined ? 'pend' : r === 'T' ? 'tie' : r === myTeam || (myTeam === null && r === 0) ? 'us' : 'them';
      const label = r === undefined ? `${i + 1}ª vaza: a jogar` : r === 'T' ? `${i + 1}ª vaza: empatou` : `${i + 1}ª vaza: ${teamName(r)}`;
      return h(`span.pip.${cls}`, { title: label, 'aria-label': label }, r === 'T' ? '=' : '');
    }));
    const vira = h('div.vira-box', h('span.label', 'Vira'), cardEl(hand.vira, { small: true }),
      h('span.manilha-label', 'Manilha: ', h('strong', hand.manilha)));

    const center = h('div.felt-center', vira, h('div.trick', trickSlots), pips, h('div.status-line', { role: 'status' }, statusText()));
    const overlays = [];
    if (flash && Date.now() < flash.until) overlays.push(h(`div.flash.${flash.kind}`, h('strong', flash.text), flash.sub ? h('small', flash.sub) : null));
    if (g.allowed.respond) overlays.push(responsePanel());
    if (g.allowed.onzeVote) overlays.push(onzePanel());
    if (t.paused) overlays.push(h('div.overlay.pause', h('div.box', h('span.spinner'), h('h3', 'Partida pausada'),
      h('p', `Aguardando ${t.pausedSeats.map(nick).join(', ')} reconectar…`), h('p.big', { dataset: { deadline: t.pauseDeadline } }, ''))));
    if (t.status === 'ended' || t.status === 'between') overlays.push(summaryPanel());

    const felt = h(`div.felt.kind-${hand.kind}`, seats, center, overlays);
    const meBadge = you !== null ? h('div.me-bar', seatBadge(you, 0)) : h('div.me-bar.spectating', h('span', '👁 Você está assistindo'), h('small.muted', 'Espectadores veem apenas cartas já jogadas.'));
    return h('div.game', scorebar, felt, botBanner(), meBadge, you !== null ? myHand() : null, you !== null ? actionBar() : null, training ? trainingTips() : null);
  }

  function statusText() {
    const g = ts.game;
    const hand = g.hand;
    const t = ts.table;
    if (t.paused) return 'Partida pausada.';
    if (g.status === 'finished') return g.winnerTeam === null ? 'Partida encerrada.' : `${teamName(g.winnerTeam)} ${g.team === null ? 'venceu' : g.winnerTeam === g.team ? 'venceram' : 'venceram'} a partida!`;
    if (hand.phase === 'onze_decision') return hand.onzeTeam === g.team ? 'Mão de onze: decidam se jogam ou correm.' : `Mão de onze: ${teamName(hand.onzeTeam)} decide se joga…`;
    if (hand.phase === 'awaiting_response') {
      const p = hand.pending;
      return `${nick(p.bySeat)} pediu ${RAISE_TITLE[p.proposed]}! ${p.byTeam === g.team ? 'Aguardando resposta…' : g.team === null ? `${teamName(1 - p.byTeam)} responde…` : 'Sua dupla responde.'}`;
    }
    if (hand.phase === 'ended') {
      if (hand.winnerTeam === null) return 'Ninguém pontua nesta mão.';
      return `${teamName(hand.winnerTeam)} ${hand.endReason === 'run' || hand.endReason === 'onze_run' ? 'levou' : 'ganhou'} a mão (+${hand.points}).`;
    }
    if (hand.turn === t.you.seat) return hand.kind === 'ferro' ? 'Sua vez: escolha uma posição.' : 'Sua vez!';
    return `Vez de ${nick(hand.turn)}`;
  }

  function seatBadge(seat, off) {
    const t = ts.table;
    const s = t.seats[seat];
    const hand = ts.game.hand;
    if (!s) return h('div.seat-badge.empty', 'Vago');
    const isTurn = hand.turn === seat && (hand.phase === 'playing');
    const deciding = (hand.phase === 'awaiting_response' && seat % 2 !== hand.pending.byTeam) || (hand.phase === 'onze_decision' && seat % 2 === hand.onzeTeam);
    const backs = off === 0 ? null : h('div.backs', { 'aria-label': `${hand.remaining[seat]} cartas na mão` }, Array.from({ length: hand.remaining[seat] }, () => h('span.mini-back')));
    const flags = [
      hand.dealer === seat ? h('span.flag.dealer', { title: 'Carteador' }, 'C') : null,
      hand.mao === seat ? h('span.flag.mao', { title: 'Jogador mão (primeiro a jogar)' }, 'M') : null,
      s.kind === 'bot' ? h('span.flag.bot', { title: 'Bot' }, '🤖') : null,
      s.botControl && s.kind === 'human' ? h('span.flag.warn', { title: 'Bot assumiu o assento' }, s.abandoned ? 'saiu' : 'ausente') : null,
      !s.connected ? h('span.flag.warn', { title: 'Desconectado' }, '📡') : null,
      ts.game.hand.onzeVotes && ts.game.hand.onzeVotes[seat] ? h('span.flag', ts.game.hand.onzeVotes[seat] === 'play' ? 'quer jogar' : 'quer correr') : null,
    ];
    const isPartner = t.you.seat !== null && seat === (t.you.seat + 2) % 4;
    return h(`div.seat-badge.team-${seat % 2}${isTurn ? '.turn' : ''}${deciding ? '.deciding' : ''}`,
      h('div.ring-wrap', { dataset: { ringSeat: seat } }, h('span.timer-ring'), h('span.avatar', s.avatar)),
      h('div.seat-text',
        h('button.linklike.nick', { onclick: () => s.userId && s.userId !== state.me?.id && playerMenu(s) }, s.nickname),
        h('small', isPartner ? 'Parceiro' : t.you.seat === seat ? 'Você' : t.you.seat === null ? (seat % 2 === 0 ? 'Dupla A' : 'Dupla B') : 'Adversário'),
        h('span.flags', flags)),
      backs);
  }

  function botBanner() {
    const t = ts.table;
    if (t.you.seat === null) return null;
    const s = t.seats[t.you.seat];
    if (!s?.botControl) return null;
    return h('div.banner.warn.inline',
      h('span', s.reclaim ? 'Você volta a jogar no início da próxima vaza.' : 'Um bot está jogando por você.'),
      s.reclaim ? null : h('button.btn.small.primary', { onclick: () => cmd('reclaim') }, 'Voltar ao jogo'));
  }

  function myHand() {
    const g = ts.game;
    const hand = g.hand;
    const canPlay = g.allowed.play && !ts.table.paused;
    const confirm = confirmPlayEnabled();
    const cards = hand.myCards.filter((c) => !c.played);
    const ferroLabels = ['1ª', '2ª', '3ª'];
    const els = cards.map((c) => {
      const isSel = selected === c.index;
      const onclick = canPlay ? () => {
        if (confirm && !isSel) { selected = c.index; render(); return; }
        doPlay(c.index);
      } : undefined;
      return cardEl(c.card, {
        tag: 'button', manilha: hand.manilha, onclick, disabled: !canPlay, selected: isSel,
        label: c.card ? undefined : `Carta na ${ferroLabels[c.index]} posição`, extraClass: canPlay ? 'playable' : '',
      });
    });
    const partner = hand.partnerCards ? h('div.partner-cards', h('span.label', 'Cartas do parceiro'), hand.partnerCards.map((c) => cardEl(c, { small: true, manilha: hand.manilha }))) : null;
    return h(`div.my-hand${canPlay ? '.active' : ''}`, { 'aria-label': 'Suas cartas' }, h('div.cards', els), partner);
  }

  function doPlay(index) {
    selected = null;
    act({ type: 'play', index, covered: coverMode });
    coverMode = false;
  }

  function actionBar() {
    const g = ts.game;
    const a = g.allowed;
    const items = [];
    if (a.raise && !ts.table.paused) items.push(h('button.btn.truco', { onclick: () => act({ type: 'raise' }), title: 'Atalho: T' }, `${RAISE[a.raise]}!`));
    if (a.cover) items.push(h(`button.btn${coverMode ? '.active' : ''}`, { 'aria-pressed': String(coverMode), onclick: () => { coverMode = !coverMode; render(); } }, coverMode ? '🂠 Jogar coberta: SIM' : '🂠 Jogar coberta'));
    if (selected !== null && a.play) items.push(h('button.btn.primary', { onclick: () => doPlay(selected) }, `Jogar ${cardLabel(g.hand.myCards[selected].card) || 'carta'}`));
    const hand = g.hand;
    if (hand.phase === 'awaiting_response' && hand.pending.byTeam === g.team) items.push(h('span.muted', 'Aguardando a resposta dos adversários…'));
    return h('div.action-bar', items);
  }

  function responsePanel() {
    const g = ts.game;
    const p = g.hand.pending;
    const r = g.allowed.respond;
    return h('div.overlay.respond', { role: 'alertdialog', 'aria-label': 'Responder pedido' }, h('div.box',
      h('p.kicker', `${nick(p.bySeat)} pediu`),
      h('h2.truco-title', `${RAISE[p.proposed]}!`),
      h('p', `Aceitando, a mão vale ${p.proposed}. Correndo, eles levam ${g.hand.value}.`),
      h('div.timer-bar', h('span', { dataset: { bar: 'response' } })),
      h('div.btn-row',
        h('button.btn.primary', { onclick: () => act({ type: 'respond', answer: 'accept' }) }, 'Aceitar'),
        h('button.btn.danger', { onclick: () => act({ type: 'respond', answer: 'run' }) }, 'Correr'),
        r.raise ? h('button.btn.truco', { onclick: () => act({ type: 'respond', answer: 'raise' }) }, `${RAISE[r.raise]}!`) : null),
      h('small.muted', 'Qualquer um da dupla pode responder; vale a primeira resposta.')));
  }

  function onzePanel() {
    const g = ts.game;
    const hand = g.hand;
    const myVote = hand.onzeVotes?.[ts.table.you.seat];
    const partnerSeat = (ts.table.you.seat + 2) % 4;
    const pv = hand.onzeVotes?.[partnerSeat];
    return h('div.overlay.onze', { role: 'dialog', 'aria-label': 'Mão de onze' }, h('div.box',
      h('h2', 'Mão de onze'),
      h('p', 'Vocês têm 11 pontos. Olhem as cartas da dupla e decidam juntos: jogar vale 3 pontos; correr dá 1 ponto aos adversários.'),
      h('div.onze-cards',
        h('div', h('span.label', 'Suas cartas'), h('div.row', hand.myCards.map((c) => cardEl(c.card, { small: true, manilha: hand.manilha })))),
        h('div', h('span.label', `Cartas de ${nick(partnerSeat)}`), h('div.row', (hand.partnerCards || []).map((c) => cardEl(c, { small: true, manilha: hand.manilha }))))),
      h('p.muted', `Manilha: ${hand.manilha} · Parceiro: ${pv ? (pv === 'play' ? 'quer jogar' : 'quer correr') : 'ainda não votou'}`),
      h('div.timer-bar', h('span', { dataset: { bar: 'onze' } })),
      h('div.btn-row',
        h(`button.btn.primary${myVote === 'play' ? '.active' : ''}`, { onclick: () => act({ type: 'onze_vote', vote: 'play' }) }, myVote === 'play' ? '✓ Jogar' : 'Jogar'),
        h(`button.btn.danger${myVote === 'run' ? '.active' : ''}`, { onclick: () => act({ type: 'onze_vote', vote: 'run' }) }, myVote === 'run' ? '✓ Correr' : 'Correr')),
      h('small.muted', 'É preciso consenso. Sem acordo até o fim do tempo, a dupla corre.')));
  }

  function lastResultBox(r) {
    return h('div.card.result-mini', h('strong', r.winnerTeam === null ? 'Última partida anulada' : `Última partida: ${r.winnerTeam === 0 ? 'Dupla A' : 'Dupla B'} venceu ${r.score[0]} × ${r.score[1]}`),
      r.matchId ? h('a', { href: `#/replay/${r.matchId}` }, ' · ver replay') : null);
  }

  function summaryPanel() {
    const t = ts.table;
    const g = ts.game;
    const r = t.lastResult || {};
    const myTeam = g.team;
    const won = myTeam !== null && r.winnerTeam === myTeam;
    const title = r.winnerTeam === null || r.winnerTeam === undefined ? 'Partida encerrada' : myTeam === null ? `${r.winnerTeam === 0 ? 'Dupla A' : 'Dupla B'} venceu!` : won ? 'Vitória! 🎉' : 'Derrota';
    const reason = r.endReason === 'forfeit' ? 'Por abandono.' : r.endReason === 'void' ? 'Anulada pela administração.' : `${r.hands || '—'} mãos disputadas.`;
    const rows = t.seats.map((s, i) => s ? h('tr', h('td', h(`span.dot.team-${i % 2}`), s.nickname), h('td', i % 2 === 0 ? 'A' : 'B'),
      h('td', r.ratingChanges ? h(`span.delta.${r.ratingChanges[i] >= 0 ? 'up' : 'down'}`, `${r.ratingChanges[i] >= 0 ? '+' : ''}${r.ratingChanges[i]}`) : '—')) : null);
    const between = t.status === 'between';
    const rem = t.rematch;
    const me = t.you.seat;
    const voted = rem && me !== null && rem.votes.includes(me);
    return h('div.overlay.summary', h('div.box',
      h('h2', title),
      h('p.final-score', `${r.score?.[myTeam === 1 ? 1 : 0] ?? g.score[0]} × ${r.score?.[myTeam === 1 ? 0 : 1] ?? g.score[1]}`),
      h('p.muted', reason),
      r.series ? h('p', `Série: Dupla A ${r.series.wins[0]} × ${r.series.wins[1]} Dupla B`) : null,
      h('table.summary-table', h('thead', h('tr', h('th', 'Jogador'), h('th', 'Dupla'), h('th', 'Rating'))), h('tbody', rows)),
      between ? h('p.big', 'Próxima partida da série em ', h('strong', { dataset: { deadline: t.timer?.deadline } }, ''), ' s') : null,
      rem ? h('div.rematch', h('p', `Revanche: ${rem.votes.length}/4 aceitaram · `, h('strong', { dataset: { deadline: rem.deadline } }, ''), ' s'),
        me !== null ? h('div.btn-row',
          h('button.btn.primary', { disabled: voted, onclick: () => cmd('rematch', { accept: true }) }, voted ? '✓ Aguardando os outros' : 'Revanche!'),
          h('button.btn.ghost', { onclick: () => cmd('rematch', { accept: false }) }, 'Não, obrigado')) : null) : null,
      h('div.btn-row',
        r.matchId ? h('a.btn.small', { href: `#/replay/${r.matchId}` }, '▶ Ver replay') : null,
        me !== null && r.matchId ? h('button.btn.small.ghost', { onclick: () => reportFlow(null, r.matchId) }, 'Denunciar') : null,
        h('button.btn.small.ghost', { onclick: () => { cmd('table_leave'); navigate('/'); } }, 'Voltar ao lobby'))));
  }

  function trainingTips() {
    const g = ts.game;
    const hand = g.hand;
    let tip;
    if (hand.phase === 'onze_decision') tip = 'Mão de onze: com 11 pontos, você vê as cartas do parceiro e decide jogar (vale 3) ou correr (adversário ganha 1).';
    else if (g.allowed.respond) tip = 'Pediram truco! Aceitar faz a mão valer mais; correr entrega os pontos atuais; aumentar devolve o pedido valendo o próximo degrau.';
    else if (g.allowed.play && hand.tricks.length === 1 && hand.tricks[0].plays.length === 0) tip = `A vira é ${cardLabel(hand.vira)}, então a manilha é o ${hand.manilha}. As 4 manilhas vencem qualquer carta: ♣ zap > ♥ > ♠ > ♦.`;
    else if (g.allowed.play) tip = 'Sua vez: toque numa carta. Se seu parceiro já está ganhando a vaza, guarde as cartas fortes. Botão TRUCO! aumenta o valor da mão.';
    else if (hand.kind === 'ferro') tip = 'Mão de ferro: ninguém vê as próprias cartas. Escolha uma posição — quem vencer a mão vence a partida.';
    else tip = 'Quem vencer 2 vazas leva a mão. Empatou a 1ª? Quem ganhar a 2ª leva. Ordem: 4 5 6 7 Q J K A 2 3, e as manilhas acima de todas.';
    return h('aside.training-tip', h('strong', '🎓 Dica: '), tip);
  }

  // ---------------------------------------------------------------------------
  // Timers, teclado, menus
  // ---------------------------------------------------------------------------
  function updateTimers() {
    if (!ts) return;
    const now = socket.serverNow();
    const tm = ts.table.timer;
    root.querySelectorAll('[data-deadline]').forEach((el) => {
      const d = Number(el.dataset.deadline);
      if (d) el.textContent = Math.max(0, Math.ceil((d - now) / 1000));
    });
    root.querySelectorAll('.ring-wrap').forEach((el) => {
      const seat = Number(el.dataset.ringSeat);
      const active = tm && !ts.table.paused && ((tm.kind === 'turn' && tm.seat === seat) || ((tm.kind === 'response' || tm.kind === 'onze') && tm.team === seat % 2));
      el.classList.toggle('timing', Boolean(active));
      if (active) {
        const frac = Math.max(0, Math.min(1, (tm.deadline - now) / (tm.total || 30000)));
        el.style.setProperty('--p', String(frac));
        el.classList.toggle('low', tm.deadline - now < 6000);
      }
    });
    root.querySelectorAll('[data-bar]').forEach((el) => {
      if (!tm || tm.kind !== el.dataset.bar) return;
      el.style.width = `${Math.max(0, Math.min(100, ((tm.deadline - now) / (tm.total || 20000)) * 100))}%`;
    });
  }

  function keyboard(e) {
    if (!ts?.game || e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const g = ts.game;
    if (['1', '2', '3'].includes(e.key) && g.allowed.play) {
      const cards = g.hand.myCards.filter((c) => !c.played);
      const c = cards[Number(e.key) - 1];
      if (c) doPlay(c.index);
    }
    if (e.key.toLowerCase() === 't' && g.allowed.raise) act({ type: 'raise' });
  }

  async function toggleSound() {
    const next = prefs().sound === false;
    const { patch } = await import('../api.js');
    patch('/api/me', { prefs: { sound: next } }).catch(() => {});
    if (state.me) state.me.prefs.sound = next;
    render();
  }

  async function leaveTable() {
    const t = ts?.table;
    if (!t) return navigate('/');
    const seated = t.you.seat !== null;
    const active = ['playing', 'countdown', 'between'].includes(t.status);
    if (seated && active) {
      const ok = await confirmDialog('Abandonar a partida?', t.ranked
        ? 'Em partida ranqueada, sair encerra a partida com DERROTA para sua dupla e você recebe penalidade extra de rating. Seu parceiro só recebe a derrota.'
        : 'Em partida amistosa, um bot assume o seu lugar e a partida continua.', { ok: 'Abandonar', danger: true });
      if (!ok) return undefined;
      await socket.send('table_leave', { tableId, abandon: true }).catch((e) => toast(e.message, 'error'));
    } else await socket.send('table_leave', { tableId }).catch(() => {});
    closed = true;
    navigate('/');
    return undefined;
  }

  function openHistory() {
    const hand = ts.game.hand;
    const list = h('ol.hand-history',
      hand.tricks.map((tr, i) => h('li', h('strong', `${i + 1}ª vaza`), ' ', tr.plays.map((p) => h('span.hh-play', `${nick(p.seat)}: `, p.card ? cardLabel(p.card) : 'coberta', p.covered && p.card ? ' (coberta)' : '')),
        tr.result !== null ? h('em', ` → ${tr.result === 'T' ? 'empate' : teamName(tr.result)}`) : null)),
      hand.history.map((x) => h('li.muted', x.type === 'raise' ? `${nick(x.seat)} pediu ${RAISE_TITLE[x.value]}` : x.type === 'accept' ? `${nick(x.seat)} aceitou (vale ${x.value})` : x.type === 'run' ? `${nick(x.seat)} correu` : x.type === 'onze_decision' ? `Mão de onze: ${x.decision === 'play' ? 'jogar' : 'correr'}${x.timeout ? ' (tempo esgotado)' : ''}` : '')));
    modal(`Mão ${hand.number} · vira ${cardLabel(hand.vira)}`, list);
  }

  async function openInvite() {
    let friends = [];
    try { friends = (await get('/api/friends')).friends; } catch { /* sem amigos */ }
    const online = friends.filter((f) => f.presence !== 'offline');
    modal('Convidar amigos', h('div.stack',
      ts.table.code ? h('div.code-box', h('span', 'Link da mesa:'), h('code', `${location.origin}/#/m/${ts.table.code}`), h('button.btn.small', { onclick: () => copyText(`${location.origin}/#/m/${ts.table.code}`) }, 'Copiar')) : null,
      online.length ? h('div.list', online.map((f) => h('div.list-item', h('span.avatar', f.avatar), h('span', f.nickname), h('small.muted', f.presence === 'em_partida' ? 'em partida' : 'online'),
        h('button.btn.small', { disabled: f.presence === 'em_partida', onclick: (e) => { cmd('invite', { userId: f.id }).then(() => { e.target.textContent = 'Convidado ✓'; e.target.disabled = true; }); } }, f.presence === 'em_partida' ? 'Indisponível' : 'Convidar'))))
        : h('p.muted', 'Nenhum amigo online. Compartilhe o link acima.')));
  }

  function openConfig() {
    const c = ts.table.config;
    const form = h('form.stack',
      h('label.field', h('span.label', 'Tempo por jogada'), h('select', { name: 'turnSeconds' }, [15, 20, 30, 45, 60].map((s) => h('option', { value: s, selected: s === c.turnSeconds }, `${s} segundos`)))),
      h('label.check', h('input', { type: 'checkbox', name: 'coveredCard', checked: c.coveredCard }), h('span', 'Carta coberta')),
      h('label.check', h('input', { type: 'checkbox', name: 'series', checked: c.series }), h('span', 'Melhor de 3')),
      h('label.field', h('span.label', 'Empate nas 3 vazas'), h('select', { name: 'allTieRule' }, h('option', { value: 'mao', selected: c.allTieRule === 'mao' }, 'Dupla mão pontua'), h('option', { value: 'none', selected: c.allTieRule === 'none' }, 'Ninguém pontua'))),
      h('label.check', h('input', { type: 'checkbox', name: 'allowSpectators', checked: c.allowSpectators }), h('span', 'Permitir espectadores')));
    modal('Regras da mesa', form, { actions: [{ label: 'Cancelar' }, { label: 'Salvar', kind: 'primary', onClick: () => {
      const d = Object.fromEntries([...form.elements].filter((e) => e.name).map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value]));
      cmd('config', { config: { ...d, turnSeconds: Number(d.turnSeconds) } });
    } }] });
  }

  function playerMenu(s) {
    if (!s.userId || s.userId === state.me?.id) return;
    const close = modal(s.nickname, h('div.list',
      h('a.list-item', { href: `#/perfil/${s.userId}`, target: '_blank' }, '👤 Ver perfil'),
      h('button.list-item', { onclick: () => { close(); post('/api/friends/request', { userId: s.userId }).then(() => toast('Pedido de amizade enviado.', 'ok')).catch((e) => toast(e.message, 'error')); } }, '➕ Adicionar amigo'),
      h('button.list-item', { onclick: () => { close(); post('/api/blocks', { userId: s.userId, kind: 'mute' }).then(() => { toast(`${s.nickname} silenciado.`, 'ok'); chat = chat.filter((m) => m.userId !== s.userId); renderChat(); }).catch((e) => toast(e.message, 'error')); } }, '🔇 Silenciar no chat'),
      h('button.list-item', { onclick: () => { close(); post('/api/blocks', { userId: s.userId, kind: 'block' }).then(() => toast(`${s.nickname} bloqueado.`, 'ok')).catch((e) => toast(e.message, 'error')); } }, '⛔ Bloquear'),
      h('button.list-item.danger', { onclick: () => { close(); reportFlow(s); } }, '🚩 Denunciar')));
  }

  function reportFlow(s, matchId = null) {
    const seats = ts.table.seats.filter((x) => x?.userId && x.userId !== state.me?.id);
    const target = h('select', { name: 'targetId' }, (s ? [s] : seats).map((x) => h('option', { value: x.userId }, x.nickname)));
    const cat = h('select', { name: 'category' }, Object.entries(state.config?.reportCategories || {}).map(([k, v]) => h('option', { value: k }, v)));
    const desc = h('textarea', { name: 'description', rows: 3, maxlength: 1000, placeholder: 'O que aconteceu? (opcional)' });
    modal('Denunciar jogador', h('div.stack', h('label.field', h('span.label', 'Jogador'), target), h('label.field', h('span.label', 'Motivo'), cat), h('label.field', h('span.label', 'Descrição'), desc),
      h('small.muted', 'O chat recente e os eventos da partida são anexados automaticamente.')), {
      actions: [{ label: 'Cancelar' }, { label: 'Enviar denúncia', kind: 'danger', onClick: async () => {
        try {
          const r = await post('/api/reports', { targetId: target.value, category: cat.value, description: desc.value, tableId, matchId });
          toast(`Denúncia registrada (protocolo ${r.protocol}).`, 'ok', 5000);
        } catch (e) { toast(e.message, 'error'); return true; }
        return false;
      } }],
    });
  }

  // ---------------------------------------------------------------------------
  // Chat
  // ---------------------------------------------------------------------------
  function chatItem(m) {
    if (m.system) return h('li.chat-msg.system', m.text);
    const team = m.seat === null || m.seat === undefined ? 'spec' : `team-${m.seat % 2}`;
    return h(`li.chat-msg${m.quick ? '.quick' : ''}`,
      h(`button.linklike.chat-nick.${team}`, { onclick: () => playerMenu({ userId: m.userId, nickname: m.nickname }) }, m.nickname, m.seat === null ? ' 👁' : ''),
      h('span.chat-text', m.text));
  }
  function renderChat() { mount(chatList, chat.map(chatItem)); chatList.scrollTop = chatList.scrollHeight; }
  function appendChat(m) {
    const atBottom = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 60;
    chatList.append(chatItem(m));
    while (chatList.children.length > 200) chatList.firstChild.remove();
    if (atBottom) chatList.scrollTop = chatList.scrollHeight;
  }

  render();
  return () => {
    offs.forEach((f) => f());
    clearInterval(tick);
    document.removeEventListener('keydown', onKey);
    root.classList.remove('wide');
  };
}
