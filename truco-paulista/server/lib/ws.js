// Servidor WebSocket mínimo (RFC 6455), sem dependências externas.
// Suporta quadros de texto, fragmentação, ping/pong e fechamento.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export class WsConnection extends EventEmitter {
  constructor(socket, { maxPayload = 64 * 1024 } = {}) {
    super();
    this.socket = socket;
    this.maxPayload = maxPayload;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentOpcode = 0;
    this.open = true;
    this.lastSeen = Date.now();
    socket.setNoDelay(true);
    socket.on('data', (chunk) => this.#onData(chunk));
    socket.on('close', () => this.#closed());
    socket.on('error', () => this.#closed());
  }

  #closed() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }

  #onData(chunk) {
    this.lastSeen = Date.now();
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    if (this.buffer.length > this.maxPayload * 2 + 16) return this.close(1009, 'payload grande demais');
    for (;;) {
      const frame = this.#parseFrame();
      if (frame === null) return;
      if (frame === false) return; // conexão encerrada por erro de protocolo
      this.#handleFrame(frame);
      if (!this.open) return;
    }
  }

  #parseFrame() {
    const b = this.buffer;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (len === 126) {
      if (b.length < 4) return null;
      len = b.readUInt16BE(2); off = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      const big = b.readBigUInt64BE(2);
      if (big > BigInt(this.maxPayload)) { this.close(1009, 'payload grande demais'); return false; }
      len = Number(big); off = 10;
    }
    if (len > this.maxPayload) { this.close(1009, 'payload grande demais'); return false; }
    if (!masked) { this.close(1002, 'quadro do cliente sem máscara'); return false; }
    if (b.length < off + 4 + len) return null;
    const mask = b.subarray(off, off + 4);
    off += 4;
    const payload = Buffer.alloc(len);
    for (let i = 0; i < len; i++) payload[i] = b[off + i] ^ mask[i & 3];
    this.buffer = b.subarray(off + len);
    return { fin, opcode, payload };
  }

  #handleFrame({ fin, opcode, payload }) {
    switch (opcode) {
      case 0x0: // continuação
        if (!this.fragmentOpcode) return this.close(1002, 'continuação inesperada');
        this.fragments.push(payload);
        if (fin) {
          const data = Buffer.concat(this.fragments);
          const op = this.fragmentOpcode;
          this.fragments = []; this.fragmentOpcode = 0;
          if (data.length > this.maxPayload) return this.close(1009, 'payload grande demais');
          if (op === 0x1) this.emit('message', data.toString('utf8'));
        }
        return undefined;
      case 0x1: case 0x2:
        if (!fin) { this.fragmentOpcode = opcode; this.fragments = [payload]; return undefined; }
        if (opcode === 0x1) this.emit('message', payload.toString('utf8'));
        return undefined;
      case 0x8: this.close(1000); return undefined;
      case 0x9: this.#write(0xa, payload); return undefined;
      case 0xa: return undefined;
      default: return this.close(1002, 'opcode desconhecido');
    }
  }

  #write(opcode, data) {
    if (!this.open || this.socket.destroyed) return;
    const len = data.length;
    let header;
    if (len < 126) header = Buffer.from([0x80 | opcode, len]);
    else if (len < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2); }
    else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
    this.socket.write(Buffer.concat([header, data]));
  }

  send(obj) {
    this.#write(0x1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8'));
  }

  ping() { this.#write(0x9, Buffer.alloc(0)); }

  close(code = 1000, reason = '') {
    if (!this.open) return;
    const r = Buffer.from(reason, 'utf8').subarray(0, 120);
    const p = Buffer.alloc(2 + r.length);
    p.writeUInt16BE(code, 0);
    r.copy(p, 2);
    this.#write(0x8, p);
    this.open = false;
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 1000).unref();
    this.emit('close');
  }
}

/** Faz o handshake de upgrade. Retorna a conexão ou null se recusada. */
export function acceptUpgrade(req, socket, opts) {
  const key = req.headers['sec-websocket-key'];
  if (req.headers.upgrade?.toLowerCase() !== 'websocket' || !key) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return null;
  }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n'
    + 'Upgrade: websocket\r\nConnection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  return new WsConnection(socket, opts);
}

export function rejectUpgrade(socket, status = 401, text = 'Unauthorized') {
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
}
