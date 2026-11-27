// Ranking geral, por temporada e entre amigos (UC-22, RN-126: só apelido e avatar).
import { h, mount, toast } from '../ui.js';
import { get } from '../api.js';
import { state } from '../state.js';

export function rankingView(root) {
  let scope = 'global';
  let page = 1;
  const body = h('div');
  const tabs = h('div.tabs', { role: 'tablist' },
    tab('global', 'Geral'), state.me ? tab('friends', 'Entre amigos') : null, tab('seasons', 'Temporadas anteriores'));
  function tab(key, label) {
    return h('button.tab', { role: 'tab', 'aria-selected': String(scope === key), onclick: (e) => { scope = key; page = 1; tabs.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === e.currentTarget))); load(); } }, label);
  }
  async function load() {
    mount(body, h('div.loading', h('span.spinner'), ' Carregando…'));
    try {
      if (scope === 'seasons') {
        const { seasons } = await get('/api/ranking/seasons');
        mount(body, seasons.length ? seasons.reverse().map((s) => h('div.card', h('h3', `${s.name} · encerrada em ${new Date(s.endedAt).toLocaleDateString('pt-BR')}`),
          h('ol.season-top', s.top.map((r) => h('li', h('span.avatar', r.avatar), ` ${r.nickname} — ${r.rating}`))))) : h('p.muted', 'Nenhuma temporada encerrada ainda.'));
        return;
      }
      const r = await get(`/api/ranking?scope=${scope}&page=${page}`);
      mount(body,
        h('p.muted', `${r.season.name} · ${r.total} jogadores ranqueados`),
        r.me ? h('div.card.me-rank', `Sua posição: ${r.me.position}º · ${r.me.rating} pts${r.me.provisional ? ' (provisório)' : ''}`) : null,
        r.rows.length ? h('table.data', h('thead', h('tr', h('th', '#'), h('th', 'Jogador'), h('th', 'Rating'), h('th.hide-sm', 'Vitórias'), h('th.hide-sm', 'Ranqueadas'))),
          h('tbody', r.rows.map((x) => h(`tr${x.id === state.me?.id ? '.me' : ''}`,
            h('td.pos', x.position <= 3 ? ['🥇', '🥈', '🥉'][x.position - 1] : x.position),
            h('td', h('a', { href: `#/perfil/${x.id}` }, h('span.avatar', x.avatar), ' ', x.nickname)),
            h('td', x.rating, x.provisional ? h('small.muted', ' prov.') : null),
            h('td.hide-sm', x.wins), h('td.hide-sm', x.games))))) : h('p.muted', 'Ninguém aqui ainda. Jogue uma partida ranqueada!'),
        r.pages > 1 ? h('div.pager',
          h('button.btn.small', { disabled: page <= 1, onclick: () => { page--; load(); } }, '← Anterior'),
          h('span', `${r.page} / ${r.pages}`),
          h('button.btn.small', { disabled: page >= r.pages, onclick: () => { page++; load(); } }, 'Próxima →')) : null);
    } catch (e) { toast(e.message, 'error'); mount(body, h('p', e.message)); }
  }
  mount(root, h('section.page', h('h1', 'Ranking'), tabs, body));
  load();
}
