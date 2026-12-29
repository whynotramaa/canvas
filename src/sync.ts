import type { El, FileData } from './types';

export interface Meta {
  name: string;
  background: string;
  at: number;
}
export interface Peer {
  name: string;
  color: string;
  x: number;
  y: number;
}
export interface Message {
  els?: El[];
  files?: FileData[];
  meta?: Meta;
  peer?: Peer;
}
export interface Hooks {
  take(m: Message, live: boolean): void;
  peer(id: number, p: Peer | null): void;
  people(n: number): void;
  status(s: 'joining' | 'on' | 'lost' | 'gone' | 'full'): void;
  fail(locked: boolean): void;
  all(): Message;
}
const CHUNK = 700_000,
  MAX_PARTS = 100,
  MAX_PENDING = 64;
const text = new TextEncoder();
const encode64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const decode64 = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
export const secret = (n = 16) => encode64(crypto.getRandomValues(new Uint8Array(n)));
const pipe = async (b: Uint8Array<ArrayBuffer>, t: GenericTransformStream) =>
  new Uint8Array(
    await new Response(
      new Blob([b]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array, BufferSource>),
    ).arrayBuffer(),
  );
export const keyFrom = async (raw: string) =>
  crypto.subtle.importKey('raw', decode64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(key: CryptoKey, room: string, m: Message): Promise<Uint8Array<ArrayBuffer>[]> {
  const body = await pipe(text.encode(JSON.stringify(m)), new CompressionStream('gzip')),
    id = crypto.getRandomValues(new Uint8Array(16)),
    n = Math.ceil(body.length / CHUNK);
  return Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const part = body.subarray(i * CHUNK, (i + 1) * CHUNK),
        plain = new Uint8Array(20 + part.length),
        iv = crypto.getRandomValues(new Uint8Array(12));
      plain.set(id);
      new DataView(plain.buffer).setUint16(16, i);
      new DataView(plain.buffer).setUint16(18, n);
      plain.set(part, 20);
      const sealed = new Uint8Array(
          await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(room) }, key, plain),
        ),
        out = new Uint8Array(12 + sealed.length);
      out.set(iv);
      out.set(sealed, 12);
      return out;
    }),
  );
}
export function opener(key: CryptoKey, room: string) {
  const parts = new Map<string, Uint8Array[]>();
  return async (blob: Uint8Array<ArrayBuffer>): Promise<Message | null> => {
    const plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: blob.subarray(0, 12), additionalData: text.encode(room) },
        key,
        blob.subarray(12),
      ),
    );
    const view = new DataView(plain.buffer),
      i = view.getUint16(16),
      n = view.getUint16(18),
      id = encode64(plain.subarray(0, 16)),
      list = parts.get(id) ?? [];
    if (n > MAX_PARTS) throw new Error('Message too large');
    list[i] = plain.subarray(20);
    if (Object.keys(list).length < n) {
      parts.set(id, list);
      if (parts.size > MAX_PENDING) parts.delete(parts.keys().next().value!);
      return null;
    }
    parts.delete(id);
    const body = new Uint8Array(list.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of list) {
      body.set(p, at);
      at += p.length;
    }
    return JSON.parse(new TextDecoder().decode(await pipe(body, new DecompressionStream('gzip'))));
  };
}
const frame = (kind: number, head: number[], blob: Uint8Array) => {
  const out = new Uint8Array(1 + head.length + blob.length);
  out[0] = kind;
  out.set(head, 1);
  out.set(blob, 1 + head.length);
  return out;
};
const four = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

const reach = (url: string, init: RequestInit) =>
  fetch(url, init).catch(() => {
    throw new Error('Could not reach the sharing server. Check your connection and try again.');
  });
export class Link {
  private ws: WebSocket | null = null;
  private key: Promise<CryptoKey>;
  private known = new Map<string, string>();
  private sentFiles = new Set<string>();
  private ready = false;
  private closed = false;
  private failed = false;
  private read = false;
  private told?: boolean;
  private tries = 0;
  private outbox: Promise<unknown> = Promise.resolve();
  private inbox: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(
    private base: string,
    private room: string,
    raw: string,
    private hooks: Hooks,
  ) {
    this.key = keyFrom(raw);
    this.connect();
    this.key.catch(() => {
      this.failed = true;
      this.report(true);
      this.close();
    });
  }
  private connect() {
    this.hooks.status('joining');
    const ws = (this.ws = new WebSocket(`${this.base.replace(/^http/, 'ws')}/room/${this.room}`)),
      open = this.key.then(k => opener(k, this.room));
    open.catch(() => {});
    ws.binaryType = 'arraybuffer';
    this.known.clear();
    this.sentFiles.clear();
    this.ready = this.failed = this.read = false;
    ws.onmessage = e => {
      const data = new Uint8Array(e.data as ArrayBuffer),
        kind = data[0],
        seq = new DataView(data.buffer).getUint32(1);
      this.inbox = this.inbox
        .then(async () => {
          if (this.ws !== ws) return;
          if (kind === 0 || kind === 1) {
            const m = await (await open)(data.subarray(5));
            this.read = true;
            if (!m) return;
            if (m.peer) this.hooks.peer(seq, m.peer);
            if (kind === 0) {
              this.note(m.els ?? []);
              for (const f of m.files ?? []) this.sentFiles.add(f.id);
            }
            if (m.els || m.files || m.meta) this.hooks.take(m, kind === 1);
          } else if (kind === 3) {
            this.ready = this.read || !this.failed;
            this.tries = 0;
            if (this.failed) this.report(!this.ready);
            if (!this.ready) return;
            this.hooks.status('on');
            const all = this.hooks.all();
            this.send({ ...all, els: all.els?.filter(el => this.known.get(el.id) !== this.mark(el)) });
          } else if (kind === 4) await this.compact(seq);
          else if (kind === 5) this.hooks.peer(seq, null);
          else if (kind === 6) this.hooks.people(seq);
        })
        .catch(() => {
          this.failed = true;
          if (this.ready) this.report(false);
        });
    };
    ws.onclose = e => {
      if (this.ws !== ws || this.closed) return;
      this.ready = false;
      if (e.code === 4001 || e.code === 4002) {
        this.hooks.status(e.code === 4001 ? 'gone' : 'full');
        return;
      }
      this.hooks.status('lost');
      this.timer = setTimeout(
        () => this.connect(),
        Math.min(15000, 800 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6),
      );
    };
  }
  private mark = (el: El) => el.version + ':' + el.versionNonce;
  private report(locked: boolean) {
    if (this.told || this.told === locked) return;
    this.told = locked;
    this.hooks.fail(locked);
  }
  private note(els: El[]) {
    for (const el of els) this.known.set(el.id, this.mark(el));
  }
  private post(kind: number, m: Message) {
    this.outbox = this.outbox
      .then(async () => {
        for (const blob of await seal(await this.key, this.room, m))
          if (this.ws?.readyState === 1) this.ws.send(frame(kind, [], blob));
      })
      .catch(() => {
        this.report(false);
      });
  }
  send(m: Message, live = false) {
    if (!this.ready) return;
    const files = m.files?.filter(f => !this.sentFiles.has(f.id));
    if (!live) {
      this.note(m.els ?? []);
      for (const f of files ?? []) this.sentFiles.add(f.id);
    }
    if (m.els?.length || files?.length || m.meta || m.peer)
      this.post(live ? 1 : 0, { ...m, files: files?.length ? files : undefined });
  }
  private async compact(seq: number) {
    if (!this.ready) return;
    const all = this.hooks.all(),
      blobs = await seal(await this.key, this.room, all);
    if (this.ws?.readyState !== 1) return;
    this.note(all.els ?? []);
    blobs.forEach((b, i) => this.ws?.send(frame(2, [...four(seq), i === blobs.length - 1 ? 1 : 0], b)));
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    void this.outbox.then(() => this.ws?.close());
  }
}
export async function openRoom(base: string, room: string, owner: string) {
  const r = await reach(`${base}/room/${room}`, { method: 'POST', headers: { authorization: `Bearer ${owner}` } });
  if (!r.ok) throw new Error('The sharing server did not answer.');
}
export async function closeRoom(base: string, room: string, owner: string) {
  const r = await reach(`${base}/room/${room}`, { method: 'DELETE', headers: { authorization: `Bearer ${owner}` } });
  if (!r.ok && r.status !== 404) throw new Error('The sharing server did not answer.');
}
