// Estado global do cliente (usuário, configuração, fila, notificações) com assinantes.
const listeners = new Set();

export const state = {
  me: null,
  config: null,
  activeTableId: null,
  queue: { status: 'idle' },
  notifications: [],
  announcements: [],
  connection: 'closed',
  latency: null,
};

export function set(patch) {
  Object.assign(state, patch);
  for (const fn of listeners) fn(state, patch);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

export function prefs() {
  return state.me?.prefs || { sound: true, animations: true, confirmPlay: 'auto', highContrast: false, fourColor: false };
}

export function confirmPlayEnabled() {
  const p = prefs().confirmPlay;
  return p === 'on' || (p === 'auto' && isTouch());
}

export function applyPrefsToBody() {
  const p = prefs();
  document.body.classList.toggle('high-contrast', Boolean(p.highContrast));
  document.body.classList.toggle('four-color', Boolean(p.fourColor));
  document.body.classList.toggle('no-anim', p.animations === false);
}
