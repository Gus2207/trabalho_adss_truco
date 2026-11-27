// Cliente WebSocket com reconexão automática (RNF-077), heartbeat e sincronização de relógio.
export class Socket {
  constructor() {
    this.handlers = new Map();
    this.pending = new Map();
    this.ref = 0;
    this.attempt = 0;
    this.offset = 0; // serverNow - Date.now()
    this.latency = null;
    this.state = 'closed';
    this.queue = [];
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type).delete(fn);
  }

  emit(type, msg) { for (const fn of this.handlers.get(type) || []) fn(msg); }

  connect() {
    clearTimeout(this.retryTimer);
    if (this.ws && this.ws.readyState <= 1) this.ws.close();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    this.setState('connecting');
    ws.onopen = () => {
      this.attempt = 0;
      this.setState('open');
      for (const m of this.queue.splice(0)) ws.send(m);
      this.ping();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.ping(), 5000);
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.serverNow) this.offset = msg.serverNow - Date.now();
      if (msg.t === 'pong') {
        this.latency = Date.now() - msg.c;
        this.offset = msg.serverNow + this.latency / 2 - Date.now();
        this.emit('latency', this.latency);
        return;
      }
      if ((msg.t === 'ack' || msg.t === 'error') && msg.ref && this.pending.has(msg.ref)) {
        const p = this.pending.get(msg.ref);
        this.pending.delete(msg.ref);
        if (msg.t === 'ack') p.resolve(msg); else p.reject(Object.assign(new Error(msg.message), { code: msg.code }));
        if (msg.t === 'error') this.emit('error_reply', msg);
        return;
      }
      this.emit(msg.t, msg);
    };
    ws.onclose = (ev) => {
      clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      this.setState('closed');
      for (const p of this.pending.values()) p.reject(Object.assign(new Error('Conexão perdida.'), { code: 'disconnected' }));
      this.pending.clear();
      if (ev.code === 4001) return; // sessão encerrada no servidor
      // Backoff curto: reconecta em até ~5 s (RNF-077).
      const delay = Math.min(4000, 300 * 2 ** this.attempt++) + Math.random() * 500;
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  setState(s) { this.state = s; this.emit('state', s); }

  ping() { this.raw({ t: 'ping', c: Date.now() }); }

  raw(obj) {
    const data = JSON.stringify(obj);
    if (this.ws?.readyState === 1) this.ws.send(data);
    else if (obj.t !== 'ping') this.queue.push(data);
  }

  /** Envia uma mensagem e aguarda confirmação (ack) ou erro. */
  send(t, payload = {}) {
    const ref = ++this.ref;
    return new Promise((resolve, reject) => {
      this.pending.set(ref, { resolve, reject });
      this.raw({ t, ref, ...payload });
      setTimeout(() => { if (this.pending.has(ref)) { this.pending.delete(ref); reject(Object.assign(new Error('Sem resposta do servidor.'), { code: 'timeout' })); } }, 10000);
    });
  }

  serverNow() { return Date.now() + this.offset; }
}

export const socket = new Socket();
