// Parâmetros globais configuráveis pelo administrador (RF-161).
export const DEFAULT_SETTINGS = {
  turnSeconds: 30, // RN-100 (padrão de mesa; 15–60)
  responseSeconds: 20, // RN-101
  onzeSeconds: 30, // RN-062
  reconnectSeconds: 60, // RN-102
  abandonSeconds: 300, // RN-105
  maxConsecutiveTimeouts: 3, // RN-104
  confirmSeconds: 15, // RN-116
  rematchSeconds: 30, // RN-072
  idleTableMinutes: 15, // RN-108
  startCountdownSeconds: 5, // UC-10
  nextHandDelayMs: 2500,
  kFactor: 32, // RN-121
  kProvisional: 64, // RN-122
  provisionalGames: 10,
  initialRating: 1000,
  abandonPenalty: 15, // RN-123
  chatMaxMessages: 5, // RF-122: 5 mensagens …
  chatWindowSeconds: 10, // … a cada 10 s
  maxSpectators: 20, // RF-143
  chatRequiresVerified: true, // RF-129
  forbiddenTerms: ['idiota', 'imbecil', 'otario', 'babaca', 'retardado', 'arrombado', 'caralho', 'porra', 'viado', 'macaco', 'puta', 'fdp', 'vagabundo', 'merda', 'cuzao', 'desgracado'],
};

export function makeSettings(store) {
  return {
    get() { return { ...DEFAULT_SETTINGS, ...store.d.settings }; },
    update(patch) {
      const cur = this.get();
      const next = {};
      for (const [k, v] of Object.entries(patch)) {
        if (!(k in DEFAULT_SETTINGS)) continue;
        const def = DEFAULT_SETTINGS[k];
        if (Array.isArray(def)) {
          if (!Array.isArray(v)) continue;
          next[k] = v.map((x) => String(x).trim().toLowerCase()).filter(Boolean).slice(0, 500);
        } else if (typeof def === 'number') {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0 && n <= 100000) next[k] = n;
        } else if (typeof def === 'boolean') next[k] = Boolean(v);
      }
      store.d.settings = { ...store.d.settings, ...next };
      store.save();
      return { before: cur, after: this.get() };
    },
  };
}
