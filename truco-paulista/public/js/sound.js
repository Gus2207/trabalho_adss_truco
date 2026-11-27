// Efeitos sonoros sintetizados (sem arquivos de áudio). Podem ser desativados (RNF-071).
import { prefs } from './state.js';

let ctx = null;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur = 0.08, type = 'sine', gain = 0.06, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const SOUNDS = {
  card: () => { tone(220, 0.05, 'triangle', 0.08); tone(140, 0.06, 'sine', 0.05, 0.02); },
  deal: () => { for (let i = 0; i < 3; i++) tone(300 + i * 40, 0.04, 'triangle', 0.04, i * 0.07); },
  truco: () => { tone(392, 0.12, 'square', 0.05); tone(523, 0.18, 'square', 0.05, 0.12); tone(659, 0.25, 'square', 0.05, 0.27); },
  win: () => { [523, 659, 784].forEach((f, i) => tone(f, 0.15, 'triangle', 0.06, i * 0.1)); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, 0.18, 'sine', 0.05, i * 0.12)); },
  turn: () => tone(880, 0.06, 'sine', 0.04),
  alert: () => { tone(700, 0.08, 'square', 0.04); tone(700, 0.08, 'square', 0.04, 0.15); },
};

export function play(name) {
  if (prefs().sound === false) return;
  SOUNDS[name]?.();
}
