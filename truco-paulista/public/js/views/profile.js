// Perfil público (RF-133, RF-134) e edição do próprio perfil, preferências e direitos LGPD (UC-04, UC-05).
import { h, mount, toast, modal, field, formData, showFieldErrors, confirmDialog, promptDialog, fmtDate, navigate } from '../ui.js';
import { get, post, patch, download } from '../api.js';
import { state, set } from '../state.js';

const PRESENCE = { online: '🟢 Online', em_partida: '🃏 Em partida', offline: '⚪ Offline' };

export async function profileView(root, id) {
  mount(root, h('div.loading', h('span.spinner'), ' Carregando perfil…'));
  let data;
  try { data = await get(`/api/users/${id}`); } catch (e) { mount(root, h('section.page', h('h1', 'Perfil'), h('p', e.message))); return; }
  const { user: u, stats: s, partners, achievements, presence, relation } = data;
  const actions = relation && !relation.self ? h('div.btn-row',
    relation.friend ? h('button.btn.small.ghost', { onclick: () => api('delete', `/api/friends/${u.id}`, 'Amizade desfeita.') }, 'Desfazer amizade')
      : relation.pending === 'outgoing' ? h('span.muted', 'Pedido de amizade enviado')
        : relation.pending === 'incoming' ? h('button.btn.small.primary', { onclick: () => api('post', '/api/friends/respond', 'Amizade aceita!', { userId: u.id, accept: true }) }, 'Aceitar amizade')
          : h('button.btn.small.primary', { onclick: () => api('post', '/api/friends/request', 'Pedido enviado.', { userId: u.id }) }, '+ Adicionar amigo'),
    h('button.btn.small.ghost', { onclick: () => api('post', '/api/blocks', relation.muted ? 'Silêncio removido.' : 'Jogador silenciado.', { userId: u.id, kind: 'mute', on: !relation.muted }) }, relation.muted ? 'Remover silêncio' : 'Silenciar'),
    h('button.btn.small.ghost', { onclick: () => api('post', '/api/blocks', relation.blocked ? 'Desbloqueado.' : 'Jogador bloqueado.', { userId: u.id, kind: 'block', on: !relation.blocked }) }, relation.blocked ? 'Desbloquear' : 'Bloquear'),
    h('button.btn.small.ghost', { onclick: () => reportUser(u) }, '🚩 Denunciar')) : relation?.self ? h('a.btn.small', { href: '#/perfil' }, 'Editar meu perfil') : null;

  async function api(method, path, okMsg, body) {
    try {
      if (method === 'delete') await (await import('../api.js')).del(path); else await post(path, body);
      toast(okMsg, 'ok');
      profileView(root, id);
    } catch (e) { toast(e.message, 'error'); }
  }

  mount(root, h('section.page.profile',
    h('div.profile-head',
      h('span.avatar.xl', u.avatar),
      h('div', h('h1', u.nickname), h('p.muted', [u.state, u.country].filter(Boolean).join(' · '), ' · ', PRESENCE[presence] || ''),
        u.bio ? h('p.bio', u.bio) : null, actions)),
    h('div.stat-grid',
      stat('Rating', `${u.rating}${u.provisional ? ' (provisório)' : ''}`),
      stat('Partidas', s.games || 0), stat('Vitórias', s.wins || 0), stat('Derrotas', s.losses || 0),
      stat('Taxa de vitória', `${s.winRate}%`), stat('Maior sequência', s.bestStreak || 0),
      stat('Trucos pedidos', s.trucosPedidos || 0), stat('Vezes que correu', s.trucosCorridos || 0),
      stat('Mãos de onze jogadas', s.onzeJogadas || 0), stat('Abandonos', s.abandons || 0)),
    achievements.length ? h('div.card', h('h2', 'Conquistas'), h('div.achievements', achievements.map((a) => h('span.achievement', a.icon, ' ', a.label)))) : null,
    partners.length ? h('div.card', h('h2', 'Parceiros frequentes'), h('ul.plain', partners.map((p) => h('li', h('a', { href: `#/perfil/${p.id}` }, h('span.avatar', p.avatar), ' ', p.nickname), h('small.muted', ` · ${p.games} partidas`))))) : null,
    h('p.muted.small', `Membro desde ${new Date(u.createdAt).toLocaleDateString('pt-BR')}`)));
}

const stat = (label, value) => h('div.stat', h('span.label', label), h('strong', value));

function reportUser(u) {
  const cat = h('select', Object.entries(state.config?.reportCategories || {}).map(([k, v]) => h('option', { value: k }, v)));
  const desc = h('textarea', { rows: 3, maxlength: 1000, placeholder: 'Descreva o ocorrido' });
  modal(`Denunciar ${u.nickname}`, h('div.stack', field('Motivo', cat), field('Descrição', desc)), {
    actions: [{ label: 'Cancelar' }, { label: 'Enviar', kind: 'danger', onClick: async () => {
      try { const r = await post('/api/reports', { targetId: u.id, category: cat.value, description: desc.value }); toast(`Denúncia registrada (${r.protocol}).`, 'ok'); } catch (e) { toast(e.message, 'error'); return true; }
      return false;
    } }],
  });
}

export function myProfileView(root) {
  const me = state.me;
  if (!me) { navigate('/entrar?next=/perfil'); return; }
  const avatars = state.config?.avatars || [];
  let chosen = me.avatar;
  const avatarGrid = h('div.avatar-grid', { role: 'radiogroup', 'aria-label': 'Avatar' }, avatars.map((a) => h(`button.avatar-opt${a === chosen ? '.on' : ''}`, {
    type: 'button', role: 'radio', 'aria-checked': String(a === chosen), 'aria-label': `Avatar ${a}`,
    onclick: (e) => { chosen = a; avatarGrid.querySelectorAll('.avatar-opt').forEach((b) => { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-checked', String(b === e.currentTarget)); }); },
  }, a)));
  const profileForm = h('form.stack', { onsubmit: async (e) => {
    e.preventDefault();
    try {
      const r = await patch('/api/me', { ...formData(profileForm), avatar: chosen });
      set({ me: r.user });
      showFieldErrors(profileForm, null);
      toast('Perfil salvo.', 'ok');
    } catch (err) { showFieldErrors(profileForm, err); toast(err.message, 'error'); }
  } },
  field('Apelido', h('input', { name: 'nickname', value: me.nickname, maxlength: 20, required: true })),
  h('div.field', h('span.label', 'Avatar'), avatarGrid),
  h('div.row2', field('País', h('input', { name: 'country', value: me.country || 'BR', maxlength: 2 })), field('Estado (UF)', h('input', { name: 'state', value: me.state || '', maxlength: 2, placeholder: 'SP' }))),
  field('Bio curta', h('textarea', { name: 'bio', maxlength: 160, rows: 2 }, me.bio || '')),
  h('button.btn.primary', { type: 'submit' }, 'Salvar perfil'));

  const p = me.prefs || {};
  const prefsForm = h('form.stack', { onchange: async () => {
    const d = formData(prefsForm);
    try { const r = await patch('/api/me', { prefs: d }); set({ me: r.user }); toast('Preferências salvas.', 'ok', 1500); } catch (err) { toast(err.message, 'error'); }
  } },
  check('sound', 'Efeitos sonoros', p.sound), check('animations', 'Animações (também respeitamos "reduzir movimento" do sistema)', p.animations),
  h('label.field', h('span.label', 'Confirmar antes de jogar a carta'), h('select', { name: 'confirmPlay' },
    [['auto', 'Automático (ligado em telas de toque)'], ['on', 'Sempre'], ['off', 'Nunca']].map(([v, t]) => h('option', { value: v, selected: p.confirmPlay === v }, t)))),
  check('highContrast', 'Alto contraste', p.highContrast), check('fourColor', 'Baralho de 4 cores (daltonismo)', p.fourColor),
  check('notifyInvites', 'Notificar convites para mesa', p.notifyInvites), check('notifyFriends', 'Notificar pedidos de amizade', p.notifyFriends));

  const sanctions = (me.sanctions || []).map((s) => h('div.card.warn-card', h('strong', s.label), ` — ${s.reason}`, s.until ? h('small.muted', ` até ${fmtDate(s.until)}`) : null,
    s.appeal ? h('p.muted', `Contestação: ${s.appeal.status === 'pending' ? 'em análise' : s.appeal.status === 'accepted' ? 'aceita' : 'rejeitada'}`)
      : h('button.btn.small', { onclick: async () => {
        const text = await promptDialog('Contestar sanção', 'Explique por que a sanção deve ser revista', { ok: 'Enviar contestação' });
        if (text) post(`/api/sanctions/${s.id}/appeal`, { text }).then((r) => { toast(r.message, 'ok'); window.dispatchEvent(new Event('auth-changed')); }).catch((e) => toast(e.message, 'error'));
      } }, 'Contestar')));

  const security = h('div.stack',
    h('button.btn', { onclick: changePassword }, 'Alterar senha'),
    h('button.btn', { onclick: () => post('/api/auth/logout-all').then(() => toast('Sessões em outros dispositivos encerradas.', 'ok')).catch((e) => toast(e.message, 'error')) }, 'Sair de todos os outros dispositivos'));

  const privacy = h('div.stack',
    h('p.muted', 'Seus direitos pela LGPD: acessar, corrigir, exportar e excluir seus dados.'),
    h('button.btn', { onclick: exportData }, '⬇ Exportar meus dados (JSON)'),
    me.deletionRequestedAt
      ? h('div', h('p', `Exclusão agendada para ${fmtDate(me.deletionRequestedAt + 7 * 86400000)}.`), h('button.btn.primary', { onclick: () => post('/api/me/delete/cancel').then(() => { toast('Exclusão cancelada.', 'ok'); window.dispatchEvent(new Event('auth-changed')); setTimeout(() => myProfileView(root), 300); }) }, 'Cancelar exclusão'))
      : h('button.btn.danger', { onclick: deleteAccount }, 'Excluir minha conta'));

  mount(root, h('section.page.my-profile',
    h('div.profile-head', h('span.avatar.xl', me.avatar), h('div', h('h1', me.nickname), h('p.muted', me.email, me.emailVerified ? ' · ✅ verificado' : ' · ⚠ não verificado', ` · ${me.rating} pts`),
      h('a', { href: `#/perfil/${me.id}` }, 'Ver perfil público'))),
    sanctions.length ? h('div', h('h2', 'Sanções ativas'), sanctions) : null,
    h('div.grid2',
      h('div.card', h('h2', 'Perfil'), profileForm),
      h('div.card', h('h2', 'Preferências'), prefsForm)),
    h('div.grid2',
      h('div.card', h('h2', 'Segurança'), security),
      h('div.card', h('h2', 'Privacidade e dados'), privacy))));
}

const check = (name, label, checked) => h('label.check', h('input', { type: 'checkbox', name, checked: Boolean(checked) }), h('span', label));

function changePassword() {
  const form = h('form.stack',
    field('Senha atual', h('input', { name: 'current', type: 'password', autocomplete: 'current-password' })),
    field('Nova senha', h('input', { name: 'next', type: 'password', autocomplete: 'new-password' }), 'Mínimo de 8 caracteres, com letras e números.'));
  modal('Alterar senha', form, { actions: [{ label: 'Cancelar' }, { label: 'Salvar', kind: 'primary', onClick: async () => {
    try { await post('/api/me/password', formData(form)); toast('Senha alterada. Outras sessões foram encerradas.', 'ok'); } catch (e) { toast(e.message, 'error'); return true; }
    return false;
  } }] });
}

async function exportData() {
  const pw = await promptDialog('Exportar dados', 'Confirme sua senha', { type: 'password', ok: 'Exportar' });
  if (!pw) return;
  try { await download('/api/me/export', { password: pw }, 'meus-dados-truco.json'); toast('Exportação baixada.', 'ok'); } catch (e) { toast(e.message, 'error'); }
}

async function deleteAccount() {
  const ok = await confirmDialog('Excluir conta', 'Sua conta será excluída em 7 dias (você pode desistir até lá). O histórico de partidas é anonimizado; resultados de partidas de outros jogadores são preservados.', { ok: 'Continuar', danger: true });
  if (!ok) return;
  const pw = await promptDialog('Confirme a exclusão', 'Digite sua senha', { type: 'password', ok: 'Excluir conta' });
  if (!pw) return;
  try { const r = await post('/api/me/delete', { password: pw }); toast(r.message, 'ok', 6000); window.dispatchEvent(new Event('auth-changed')); } catch (e) { toast(e.message, 'error'); }
}
