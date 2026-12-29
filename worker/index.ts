import { DurableObject } from 'cloudflare:workers';

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ALLOWED_ORIGIN: string;
}
const MAX_MESSAGE = 1_000_000,
  MAX_ROOM = 60_000_000,
  MAX_PEOPLE = 50,
  CROWDED_ROOM = MAX_ROOM * 0.8,
  HARD_ROOM = MAX_ROOM * 2,
  COMPACT_AFTER = 200;
const digest = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
const frame = (kind: number, n: number, blob?: ArrayBuffer) => {
  const out = new Uint8Array(5 + (blob?.byteLength ?? 0));
  out[0] = kind;
  new DataView(out.buffer).setUint32(1, n);
  if (blob) out.set(new Uint8Array(blob), 5);
  return out;
};

export class Room extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.tables();
  }
  private tables() {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS owner(hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS snap(n INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS log(seq INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS parts(n INTEGER PRIMARY KEY AUTOINCREMENT, conn INTEGER NOT NULL, data BLOB NOT NULL);`);
  }
  private owner() {
    return this.sql.exec<{ hash: string }>('SELECT hash FROM owner').toArray()[0]?.hash;
  }
  private people() {
    return this.ctx.getWebSockets().filter(ws => ws.readyState === 1);
  }
  private tell(data: Uint8Array, skip?: WebSocket) {
    for (const ws of this.people())
      if (ws !== skip)
        try {
          ws.send(data);
        } catch {}
  }
  async fetch(request: Request): Promise<Response> {
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '',
      owner = this.owner();
    if (request.method === 'POST') {
      if (token.length < 16) return new Response(null, { status: 401 });
      const hash = await digest(token),
        now = this.owner();
      if (now) return new Response(null, { status: now === hash ? 204 : 409 });
      this.sql.exec('INSERT INTO owner VALUES (?)', hash);
      return new Response(null, { status: 204 });
    }
    if (!owner) {
      if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 404 });
      const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
      server.accept();
      server.close(4001, 'gone');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (request.method === 'DELETE') {
      if ((await digest(token)) !== owner) return new Response(null, { status: 403 });
      for (const ws of this.ctx.getWebSockets()) ws.close(4001, 'gone');
      await this.ctx.storage.deleteAll();
      this.tables();
      return new Response(null, { status: 204 });
    }
    if (request.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 426 });
    if (this.people().length >= MAX_PEOPLE) return new Response(null, { status: 503 });
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(crypto.getRandomValues(new Uint32Array(1))[0]);
    for (const { data } of this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM snap ORDER BY n'))
      server.send(frame(0, 0, data));
    let last = 0;
    for (const { seq, data } of this.sql.exec<{ seq: number; data: ArrayBuffer }>(
      'SELECT seq, data FROM log ORDER BY seq',
    )) {
      server.send(frame(0, seq, data));
      last = seq;
    }
    server.send(frame(3, last));
    if (this.ctx.storage.sql.databaseSize > CROWDED_ROOM) server.send(frame(4, last));
    this.tell(frame(6, this.people().length));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string) {
    if (typeof message === 'string' || message.byteLength < 30 || message.byteLength > MAX_MESSAGE) {
      ws.close(4000, 'bad message');
      return;
    }
    const view = new DataView(message),
      kind = view.getUint8(0),
      conn = ws.deserializeAttachment() as number;
    if (kind === 1) {
      this.tell(frame(1, conn, message.slice(1)), ws);
      return;
    }
    const size = this.ctx.storage.sql.databaseSize;
    if (size > (kind === 2 ? HARD_ROOM : MAX_ROOM)) {
      ws.close(4002, 'room full');
      return;
    }
    if (kind === 0) {
      const blob = message.slice(1),
        { seq } = this.sql.exec<{ seq: number }>('INSERT INTO log(data) VALUES (?) RETURNING seq', blob).one();
      this.tell(frame(0, seq, blob), ws);
      const { low } = this.sql.exec<{ low: number }>('SELECT MIN(seq) low FROM log').one(),
        n = seq - low + 1;
      if ((n >= COMPACT_AFTER && !(n % 50)) || (size > CROWDED_ROOM && !(n % 10))) ws.send(frame(4, seq));
    } else if (kind === 2) {
      const upto = view.getUint32(1),
        last = view.getUint8(5);
      this.sql.exec('INSERT INTO parts(conn, data) VALUES (?, ?)', conn, message.slice(6));
      if (last)
        this.ctx.storage.transactionSync(() => {
          this.sql.exec('DELETE FROM snap');
          this.sql.exec('INSERT INTO snap(data) SELECT data FROM parts WHERE conn = ? ORDER BY n', conn);
          this.sql.exec('DELETE FROM parts WHERE conn = ?', conn);
          this.sql.exec('DELETE FROM log WHERE seq <= ?', upto);
        });
    }
  }
  webSocketClose(ws: WebSocket) {
    const conn = ws.deserializeAttachment() as number;
    this.sql.exec('DELETE FROM parts WHERE conn = ?', conn);
    this.tell(frame(5, conn), ws);
    this.tell(frame(6, this.people().filter(o => o !== ws).length), ws);
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin') ?? '',
      id = new URL(request.url).pathname.match(/^\/room\/([\w-]{16,64})$/)?.[1];
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
    if (origin !== env.ALLOWED_ORIGIN && !(local.test(env.ALLOWED_ORIGIN) && local.test(origin)))
      return new Response(null, { status: 403 });
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'POST, DELETE',
      'access-control-allow-headers': 'authorization',
      'access-control-max-age': '86400',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!id) return new Response(null, { status: 404, headers: cors });
    const answer = await env.ROOMS.get(env.ROOMS.idFromName(id)).fetch(request);
    return answer.webSocket ? answer : new Response(answer.body, { status: answer.status, headers: cors });
  },
} satisfies ExportedHandler<Env>;
