// Utilitários de interface: criação de elementos, toasts, modais, formatação.

/** Cria elemento: h('button.btn.primary', { onclick }, 'Texto', child). Nunca usa innerHTML com dados. */
export function h(sel, attrs, ...children) {
  if (attrs === null || attrs === undefined) attrs = {};
  else if (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) { children.unshift(attrs); attrs = {}; }
  const [tag, ...classes] = sel.split('.');
  const [tagName, id] = tag.split('#');
  const el = document.createElement(tagName || 'div');
  if (id) el.id = id;
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function mount(target, ...children) {
  target.replaceChildren();
  append(target, children);
  return target;
}

export function toast(message, kind = 'info', ms = 3500) {
  const root = document.getElementById('toasts');
  const el = h(`div.toast.${kind}`, message);
  root.append(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

/** Abre um modal acessível. Retorna função para fechar. */
export function modal(title, body, { actions = [], onClose, dismissable = true, className = '' } = {}) {
  const root = document.getElementById('modal-root');
  const prevFocus = document.activeElement;
  const titleId = `m-${Math.random().toString(36).slice(2)}`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
    prevFocus?.focus?.();
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissable) close(); };
  const box = h(`div.modal.${className || 'std'}`, { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('div.modal-head', h('h2', { id: titleId }, title), dismissable ? h('button.icon-btn', { 'aria-label': 'Fechar', onclick: close }, '✕') : null),
    h('div.modal-body', body),
    actions.length ? h('div.modal-actions', actions.map((a) => h(`button.btn.${a.kind || 'ghost'}`, {
      onclick: async () => { const keep = await a.onClick?.(close); if (keep !== true) close(); }, disabled: a.disabled,
    }, a.label))) : null);
  const wrap = h('div.modal-wrap', { onclick: (e) => { if (e.target === wrap && dismissable) close(); } }, box);
  root.append(wrap);
  document.addEventListener('keydown', onKey);
  setTimeout(() => (box.querySelector('[autofocus], input, select, textarea, .modal-actions .btn.primary, .modal-actions .btn') || box).focus(), 20);
  return close;
}

export function confirmDialog(title, text, { ok = 'Confirmar', cancel = 'Cancelar', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    modal(title, h('p', text), {
      onClose: () => { if (!answered) resolve(false); },
      actions: [
        { label: cancel, onClick: () => { answered = true; resolve(false); } },
        { label: ok, kind: danger ? 'danger' : 'primary', onClick: () => { answered = true; resolve(true); } },
      ],
    });
  });
}

export function promptDialog(title, label, { type = 'text', ok = 'Confirmar', placeholder = '' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const input = h('input', { type, placeholder, autofocus: true, 'aria-label': label });
    const form = h('form', { onsubmit: (e) => { e.preventDefault(); answered = true; close(); resolve(input.value); } }, h('label.field', h('span', label), input));
    const close = modal(title, form, {
      onClose: () => { if (!answered) resolve(null); },
      actions: [{ label: 'Cancelar' }, { label: ok, kind: 'primary', onClick: () => { answered = true; resolve(input.value); } }],
    });
  });
}

const tz = 'America/Sao_Paulo'; // RNF-101
export const fmtDate = (ts) => new Date(ts).toLocaleString('pt-BR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fmtDay = (ts) => new Date(ts).toLocaleDateString('pt-BR', { timeZone: tz });
export function fmtAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return fmtDay(ts);
}
export const fmtSecs = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, '0')}`;

/** Formulário com campos e exibição de erros por campo vindos da API. */
export function showFieldErrors(form, err) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const fields = err?.fields || {};
  for (const [name, msg] of Object.entries(fields)) {
    const input = form.querySelector(`[name="${name}"]`);
    if (!input) continue;
    input.setAttribute('aria-invalid', 'true');
    const id = `err-${name}`;
    input.setAttribute('aria-describedby', id);
    (input.closest('.field') || input.parentElement).append(h('span.field-error', { id }, msg));
  }
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; } else out[el.name] = el.value;
  }
  return out;
}

export function field(label, input, hint) {
  return h('label.field', h('span.label', label), input, hint ? h('small.hint', hint) : null);
}

export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => toast('Copiado!', 'ok'));
  const ta = h('textarea', { value: text });
  document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  toast('Copiado!', 'ok');
  return Promise.resolve();
}

export function avatar(u, size = '') {
  return h(`span.avatar${size ? `.${size}` : ''}`, { 'aria-hidden': 'true' }, u?.avatar || '👤');
}

export function navigate(path) { location.hash = `#${path}`; }
