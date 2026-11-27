// Lobby: partida rápida, criação de mesa, entrada por código, lista em tempo real (UC-06, UC-07, UC-11).
import { h, mount, toast, modal, field, formData, navigate } from '../ui.js';
import { post, get } from '../api.js';
import { socket } from '../socket.js';
import { state, subscribe } from '../state.js';

const filters = { type: 'all', turn: 'all', free: false };

export function lobbyView(root) {
  let tables = [];
  const listEl = h('div.table-list', { 'aria-live': 'polite' });
  const offs = [];

  const hero = h('section.hero',
    h('div.hero-text',
      h('h1', 'Truco Paulista ', h('em', 'em dupla')),
      h('p', 'Chama o parceiro, puxa a cadeira e grita truco. Partidas 2 × 2 em tempo real, com mão de onze, mão de ferro e tudo que tem direito.')),
    h('div.hero-actions', quickPlayBox()));

  const toolbar = h('div.lobby-toolbar',
    h('div.toolbar-left',
      h('button.btn.primary', { onclick: () => requireLogin(() => openCreate()) }, '+ Criar mesa'),
      h('button.btn', { onclick: () => requireLogin(() => joinByCode()) }, 'Entrar com código'),
      h('button.btn.ghost', { onclick: () => requireLogin(() => startTraining()) }, '🎓 Treinar contra bots')),
    h('div.filters', { role: 'group', 'aria-label': 'Filtros' },
      select('Tipo', 'type', [['all', 'Todas'], ['ranked', 'Ranqueadas'], ['friendly', 'Amistosas']]),
      select('Turno', 'turn', [['all', 'Qualquer tempo'], ['15', 'Até 15 s'], ['30', 'Até 30 s'], ['60', 'Até 60 s']]),
      h('label.check.inline', h('input', { type: 'checkbox', checked: filters.free, onchange: (e) => { filters.free = e.target.checked; renderList(); } }), h('span', 'Com vagas'))));

  function select(label, key, opts) {
    return h('label.inline-select', h('span.sr-only', label), h('select', { 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; renderList(); } },
      opts.map(([v, t]) => h('option', { value: v, selected: filters[key] === v }, t))));
  }

  function renderList() {
    const shown = tables.filter((t) => (filters.type === 'all' || (filters.type === 'ranked') === t.ranked)
      && (filters.turn === 'all' || t.config.turnSeconds <= Number(filters.turn))
      && (!filters.free || t.free > 0));
    if (!shown.length) {
      mount(listEl, h('div.empty', h('p', tables.length ? 'Nenhuma mesa com esses filtros.' : 'Nenhuma mesa pública aberta agora.'), h('p.muted', 'Crie a sua ou entre na partida rápida!')));
      return;
    }
    mount(listEl, shown.map(tableCard));
  }

  function tableCard(t) {
    const seatEls = t.seats.map((s, i) => h(`span.mini-seat.team-${i % 2}${s ? '' : '.empty'}`, { title: s ? s.nickname : 'Vago' }, s ? s.avatar : '·'));
    const statusTxt = { waiting: 'Aguardando', countdown: 'Começando', playing: 'Em jogo', between: 'Entre partidas', ended: 'Fim de partida' }[t.status];
    const canJoin = t.free > 0 && t.status === 'waiting';
    return h('article.table-card',
      h('div.tc-head', h('h3', t.name), h(`span.tag.${t.ranked ? 'ranked' : 'friendly'}`, t.ranked ? 'Ranqueada' : 'Amistosa')),
      h('div.tc-seats', { 'aria-label': `${4 - t.free} de 4 jogadores` }, h('span.mini-table', seatEls)),
      h('ul.tc-meta',
        h('li', `⏱ ${t.config.turnSeconds} s por jogada`),
        t.config.coveredCard ? h('li', '🂠 Carta coberta') : null,
        t.config.series ? h('li', '🏆 Melhor de 3') : null,
        t.config.allTieRule === 'none' ? h('li', 'Empate total: ninguém pontua') : null,
        t.hasPassword ? h('li', '🔒 Com senha') : null,
        h('li.muted', `Anfitrião: ${t.host}`)),
      h('div.tc-foot',
        h(`span.status.${t.status}`, statusTxt, t.score ? ` · ${t.score[0]} × ${t.score[1]}` : ''),
        canJoin
          ? h('button.btn.small.primary', { onclick: () => requireLogin(() => navigate(`/mesa/${t.id}`)) }, `Entrar (${t.free} ${t.free === 1 ? 'vaga' : 'vagas'})`)
          : t.config.allowSpectators && t.status !== 'waiting' ? h('button.btn.small', { onclick: () => requireLogin(() => navigate(`/mesa/${t.id}`)) }, '👁 Assistir') : h('span.muted', 'Cheia')));
  }

  offs.push(socket.on('lobby', (m) => { tables = m.tables; renderList(); }));
  offs.push(socket.on('state', (s) => { if (s === 'open') socket.send('sub_lobby').catch(() => {}); }));
  offs.push(subscribe((_s, patch) => { if ('queue' in patch || 'me' in patch) mount(hero.querySelector('.hero-actions'), quickPlayBox()); }));
  if (socket.state === 'open') socket.send('sub_lobby').catch(() => {});
  get('/api/tables').then((r) => { tables = r.tables; renderList(); }).catch(() => {});

  mount(root, h('section.page.lobby', hero, toolbar, h('h2.section-title', 'Mesas públicas'), listEl));
  renderList();
  return () => { offs.forEach((f) => f()); socket.send('unsub_lobby').catch(() => {}); };
}

function quickPlayBox() {
  const q = state.queue;
  if (q.status === 'queued' || q.status === 'waiting_partner') {
    return h('div.quick-box', h('p', 'Você está na fila da partida rápida.'), h('button.btn', { onclick: () => socket.send('queue_leave') }, 'Sair da fila'));
  }
  return h('div.quick-box',
    h('button.btn.primary.big', { onclick: () => requireLogin(() => quickPlay()) }, '⚡ Partida rápida ranqueada'),
    h('button.btn.ghost', { onclick: () => requireLogin(() => duoPlay()) }, '👥 Entrar em dupla com um amigo'));
}

function requireLogin(fn) {
  if (!state.me) { toast('Entre na sua conta para jogar.', 'info'); navigate('/entrar'); return; }
  fn();
}

async function ensureConduct() { // RF-183: código de conduta antes da primeira partida
  if (state.me.prefs?.conductAccepted) return true;
  return new Promise((resolve) => {
    let ok = false;
    modal('Código de conduta', h('div.prose',
      h('p', 'Antes da primeira partida, combine com a gente:'),
      h('ul', h('li', 'Respeito na mesa: sem ofensas, discriminação ou spam.'), h('li', 'Nada de combinar jogadas por fora (voz, mensageiros) — é conluio.'),
        h('li', 'Não revele cartas de outros jogadores.'), h('li', 'Não abandone partidas ranqueadas.'), h('li', 'Sem bots ou scripts.')),
      h('p', h('a', { href: '#/conduta', target: '_blank' }, 'Ler o código completo'))), {
      onClose: () => resolve(ok),
      actions: [{ label: 'Agora não' }, { label: 'Li e concordo', kind: 'primary', onClick: async () => { await import('../api.js').then((m) => m.patch('/api/me', { prefs: { conductAccepted: true } })); ok = true; } }],
    });
  });
}

async function quickPlay() {
  if (!(await ensureConduct())) return;
  if (!state.me.emailVerified) { toast('Confirme seu e-mail para jogar partidas ranqueadas.', 'warn', 5000); return; }
  socket.send('queue_join', {}).catch((e) => toast(e.message, 'error'));
}

async function duoPlay() {
  if (!(await ensureConduct())) return;
  const { friends } = await get('/api/friends');
  const online = friends.filter((f) => f.presence === 'online');
  const body = online.length
    ? h('div.list', online.map((f) => h('button.list-item', { onclick: () => { close(); socket.send('queue_join', { partnerId: f.id }).catch((e) => toast(e.message, 'error')); } },
      h('span.avatar', f.avatar), h('span', f.nickname), h('span.muted', f.rating))))
    : h('p.muted', 'Nenhum amigo online agora. ', h('a', { href: '#/amigos' }, 'Adicionar amigos'));
  const close = modal('Fila em dupla', h('div', h('p', 'Escolha o parceiro. Vocês ficam juntos na mesma dupla.'), body));
}

export async function openCreate(defaults = {}) {
  if (!(await ensureConduct())) return;
  const form = h('form.stack.create-form', { onsubmit: (e) => e.preventDefault() },
    field('Nome da mesa', h('input', { name: 'name', maxlength: 40, placeholder: `Mesa de ${state.me.nickname}` })),
    h('fieldset.seg', h('legend', 'Visibilidade'),
      radio('visibility', 'public', 'Pública', true), radio('visibility', 'private', 'Privada (por código ou convite)')),
    h('fieldset.seg', h('legend', 'Tipo'),
      radio('ranked', 'false', 'Amistosa', true, toggleRanked), radio('ranked', 'true', 'Ranqueada (4 humanos, regras padrão)', false, toggleRanked)),
    h('div.friendly-opts',
      field('Tempo por jogada', h('select', { name: 'turnSeconds' }, [15, 20, 30, 45, 60].map((s) => h('option', { value: s, selected: s === 30 }, `${s} segundos`)))),
      h('label.check', h('input', { type: 'checkbox', name: 'coveredCard' }), h('span', 'Permitir carta coberta (a partir da 2ª vaza)')),
      h('label.check', h('input', { type: 'checkbox', name: 'series' }), h('span', 'Série melhor de 3 partidas')),
      field('Se as 3 vazas empatarem', h('select', { name: 'allTieRule' }, h('option', { value: 'mao' }, 'Pontua a dupla do jogador "mão"'), h('option', { value: 'none' }, 'Ninguém pontua')))),
    h('label.check', h('input', { type: 'checkbox', name: 'allowSpectators', checked: true }), h('span', 'Permitir espectadores')),
    h('div.private-opts', { hidden: true }, field('Senha (opcional)', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', maxlength: 40 }))));
  form.addEventListener('change', () => {
    form.querySelector('.private-opts').hidden = formData(form).visibility !== 'private';
  });
  function toggleRanked() { form.querySelector('.friendly-opts').hidden = formData(form).ranked === 'true'; }
  modal('Criar mesa', form, {
    actions: [{ label: 'Cancelar' }, {
      label: 'Criar mesa', kind: 'primary', onClick: async () => {
        const d = formData(form);
        try {
          const res = await post('/api/tables', { ...defaults, ...d, ranked: d.ranked === 'true', turnSeconds: Number(d.turnSeconds) });
          navigate(`/mesa/${res.id}`);
          return false;
        } catch (e) { toast(e.message, 'error'); return true; }
      },
    }],
  });
}

function radio(name, value, label, checked, onchange) {
  return h('label.radio', h('input', { type: 'radio', name, value, checked, onchange }), h('span', label));
}

function joinByCode() {
  const input = h('input', { name: 'code', maxlength: 6, autocomplete: 'off', placeholder: 'EX: K7P2QD', style: { textTransform: 'uppercase', letterSpacing: '0.2em' }, autofocus: true });
  const close = modal('Entrar com código', h('form', { onsubmit: (e) => { e.preventDefault(); go(); } }, field('Código da mesa', input)), {
    actions: [{ label: 'Cancelar' }, { label: 'Entrar', kind: 'primary', onClick: () => { go(); } }],
  });
  function go() { const c = input.value.trim().toUpperCase(); if (c.length === 6) { close(); navigate(`/m/${c}`); } else toast('O código tem 6 caracteres.', 'warn'); }
}

/** Tutorial interativo contra bots (RF-181). */
async function startTraining() {
  if (!(await ensureConduct())) return;
  try {
    const res = await post('/api/tables', { name: 'Treino', visibility: 'private', ranked: false, turnSeconds: 60, allowSpectators: false });
    navigate(`/mesa/${res.id}?treino=1`);
  } catch (e) { toast(e.message, 'error'); }
}
