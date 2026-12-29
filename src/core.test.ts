import type { Box, El, Pt } from './types';
import { expect, test } from 'bun:test';
import { merge, withIndexes } from './scene';
import { route, type Port } from './route';
import { opener, keyFrom, Link, seal, secret, type Hooks, type Message } from './sync';
import { create, parse, serialize } from './files';
import { fromPeer } from './clean';

const el = (id: string, version: number, versionNonce = 0) => ({ id, version, versionNonce }) as El;
const side = (box: Box, s: 0 | 1 | 2 | 3): Port => ({
  box,
  side: s,
  at:
    s === 0
      ? [(box[0] + box[2]) / 2, box[1] - 8]
      : s === 1
        ? [box[2] + 8, (box[1] + box[3]) / 2]
        : s === 2
          ? [(box[0] + box[2]) / 2, box[3] + 8]
          : [box[0] - 8, (box[1] + box[3]) / 2],
});
const all = (box: Box) => ([0, 1, 2, 3] as const).map(s => side(box, s));
const hits = (path: Pt[], b: Box) =>
  path.slice(1).some((p, i) => {
    const a = path[i]!;
    return (
      Math.min(a[0], p[0]) < b[2] &&
      Math.max(a[0], p[0]) > b[0] &&
      Math.min(a[1], p[1]) < b[3] &&
      Math.max(a[1], p[1]) > b[1]
    );
  });
const square = (path: Pt[]) =>
  path.slice(1).every((p, i) => Math.abs(p[0] - path[i]![0]) < 0.5 || Math.abs(p[1] - path[i]![1]) < 0.5);

test('merging keeps the newest version from either side, in any order', () => {
  const mine = new Map([
    ['a', el('a', 3)],
    ['b', el('b', 2, 5)],
    ['c', el('c', 2, 9)],
  ]);
  expect(merge(mine, [el('a', 2), el('b', 2, 1), el('c', 2, 10), el('d', 1)]).map(e => e.id)).toEqual(['b', 'd']);
  expect(merge(mine, [el('a', 3)])).toEqual([]);
});
test('missing or broken indexes are rebuilt in order, good ones are left alone', () => {
  const good = [
    { ...el('a', 1), index: 'a0' },
    { ...el('b', 1), index: 'a1' },
  ] as El[];
  expect(withIndexes(good)).toBe(good);
  const fixed = withIndexes([{ ...el('a', 1), index: 'a5' }, el('b', 1), { ...el('c', 1), index: 'a1' }] as El[]).map(
    e => e.index,
  );
  expect([...fixed].sort()).toEqual(fixed);
});
test('level boxes get a straight arrow', () => {
  expect(route(all([0, 0, 100, 60]), all([300, 0, 400, 60]), [])).toEqual([
    [108, 30],
    [292, 30],
  ]);
});
test('arrows go around a box in the way', () => {
  const a: Box = [0, 0, 100, 60],
    b: Box = [500, 0, 600, 60],
    wall: Box = [250, -200, 350, 200],
    path = route([side(a, 1)], [side(b, 3)], [wall]);
  expect(hits(path, wall)).toBe(false);
  expect(square(path)).toBe(true);
  expect(path[0]).toEqual([108, 30]);
  expect(path.at(-1)).toEqual([492, 30]);
});
test('arrows never cross their own boxes', () => {
  const a: Box = [0, 0, 100, 60];
  for (const b of [
    [-300, 200, -200, 260],
    [20, 200, 120, 260],
    [0, -300, 100, -240],
    [130, 30, 230, 90],
  ] as Box[])
    for (const [s, e] of [
      [all(a), all(b)],
      [[side(a, 1)], [side(b, 1)]],
      [[side(a, 0)], [side(b, 2)]],
    ] as [Port[], Port[]][]) {
      const path = route(s, e, []);
      expect(square(path)).toBe(true);
      expect(hits(path, a) || hits(path, b)).toBe(false);
    }
});
test('a loose end reaches the pointer', () => {
  const path = route(all([0, 0, 100, 60]), [{ at: [333, 217], side: null }], []);
  expect(path.at(-1)).toEqual([333, 217]);
  expect(square(path)).toBe(true);
});
test('shared messages open only with the right key and room', async () => {
  const raw = secret(),
    key = await keyFrom(raw),
    els = Array.from({ length: 9000 }, (_, i) => ({ ...el(secret(), i), text: secret(60) })) as El[],
    parts = await seal(key, 'room-one', { els });
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.every(p => p.length < 1_000_000)).toBe(true);
  const open = opener(key, 'room-one');
  let got = null;
  for (const p of [...parts].reverse()) got = (await open(p)) ?? got;
  expect(got).toEqual({ els });
  await expect(opener(key, 'room-two')(parts[0]!)).rejects.toThrow();
  await expect(opener(await keyFrom(secret()), 'room-one')(parts[0]!)).rejects.toThrow();
});

class Socket {
  static last: Socket;
  readyState = 1;
  sent: Uint8Array[] = [];
  onmessage!: (e: { data: ArrayBuffer }) => void;
  constructor() {
    Socket.last = this;
  }
  send(data: Uint8Array) {
    this.sent.push(data);
  }
  close() {}
  deliver(kind: number, blob = new Uint8Array(0)) {
    const data = new Uint8Array(5 + blob.length);
    data[0] = kind;
    data.set(blob, 5);
    this.onmessage({ data: data.buffer });
  }
}
async function room(take: (m: Message) => void = () => {}, raw = secret()) {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  const log: string[] = [],
    hooks: Hooks = {
      take,
      peer: () => {},
      people: () => {},
      status: s => log.push(s),
      fail: locked => log.push('fail ' + locked),
      all: () => ({ els: [el('mine', 1)] }),
    },
    link = new Link('http://localhost', 'room-one', raw, hooks),
    socket = Socket.last,
    sealed = async (m: Message, key = raw) => (await seal(await keyFrom(key), 'room-one', m))[0]!;
  return { link, socket, log, sealed };
}
const settle = () => Bun.sleep(100);

test('history that cannot be read is reported and the room is never written to', async () => {
  const { link, socket, log, sealed } = await room();
  socket.deliver(0, await sealed({ els: [el('theirs', 1)] }, secret()));
  socket.deliver(3);
  await settle();
  link.send({ els: [el('mine', 2)] });
  socket.deliver(4);
  await settle();
  expect(log).toEqual(['joining', 'fail true']);
  expect(socket.sent).toEqual([]);
});
test('one unreadable entry in a readable room does not lock anyone out', async () => {
  const { socket, log, sealed } = await room();
  socket.deliver(0, await sealed({ els: [el('garbage', 1)] }, secret()));
  socket.deliver(0, await sealed({ els: [el('theirs', 1)] }));
  socket.deliver(3);
  await settle();
  expect(log).toEqual(['joining', 'fail false', 'on']);
  expect(socket.sent.length).toBe(1);
});
test('a key that cannot be used is reported and nothing is sent', async () => {
  for (const bad of ['not a key', 'c2hvcnQ']) {
    const { link, socket, log } = await room(undefined, bad);
    await settle();
    socket.deliver(3);
    await settle();
    link.send({ els: [el('mine', 2)] });
    expect(log).toEqual(['joining', 'fail true']);
    expect(socket.sent).toEqual([]);
  }
});
test('a message that fails is reported once and does not stop later ones', async () => {
  const taken: string[] = [],
    { socket, log, sealed } = await room(m => {
      if (m.els![0]!.id === 'bad') throw new Error('broken');
      taken.push(m.els![0]!.id);
    });
  socket.deliver(3);
  for (const id of ['bad', 'bad', 'good']) socket.deliver(1, await sealed({ els: [el(id, 1)] }));
  await settle();
  expect(taken).toEqual(['good']);
  expect(log).toEqual(['joining', 'on', 'fail false']);
});
test('a legal file keeps every value through opening and saving', async () => {
  globalThis.location ??= { origin: 'http://localhost' } as Location;
  const source = await Bun.file('check/sample.excalidraw').json(),
    doc = parse(JSON.stringify(source)),
    saved = JSON.parse(serialize(doc.elements, doc.files, doc.background, doc.rest));
  for (const el of source.elements.filter((e: El) => !e.isDeleted))
    expect(saved.elements.find((e: El) => e.id === el.id)).toMatchObject(el);
});
test('bad fields fall back, unknown ones stay, and bad peer elements are dropped', () => {
  const bad = {
      id: 'a',
      type: 'text',
      version: 3,
      text: 'hi',
      originalText: 5,
      boundElements: 1,
      groupIds: ['g', 7],
      fontSize: 'big',
      notes: {},
      startBinding: { elementId: 2 },
      customData: { font: 4, mine: true },
      theirs: { deep: 1 },
    },
    [got] = fromPeer(bad);
  expect(got).toMatchObject({
    boundElements: null,
    groupIds: ['g'],
    notes: [],
    startBinding: null,
    theirs: { deep: 1 },
  });
  expect(got).not.toHaveProperty('originalText');
  expect(got).not.toHaveProperty('fontSize');
  expect(got!.customData).toEqual({ mine: true });
  for (const broken of [null, 'x', { ...bad, id: 5 }, { ...bad, version: '3' }]) expect(fromPeer(broken)).toEqual([]);
});
test('a full room is reported and not joined again', async () => {
  const { socket, log } = await room();
  (socket as unknown as { onclose: (e: { code: number }) => void }).onclose({ code: 4002 });
  await Bun.sleep(1200);
  expect(log).toEqual(['joining', 'full']);
  expect(Socket.last).toBe(socket);
});
test('an exported picture cannot be made to carry markup or remote links', async () => {
  globalThis.document ??= {
    createElement: () => ({
      getContext: () => ({
        measureText: () => ({ width: 1, fontBoundingBoxAscent: 1, fontBoundingBoxDescent: 0 }),
      }),
    }),
  } as unknown as Document;
  const { svg } = await import('./export'),
    bad = '"/><script>alert(1)</script><a b="',
    far = 'url(http://example.com/x.svg#a)',
    box = { x: 0, y: 0, width: 10, height: 10 },
    frame = create('frame', { ...box, id: bad, name: bad, backgroundColor: far }),
    els = [
      frame,
      create('rectangle', { ...box, frameId: bad, strokeColor: far, backgroundColor: bad, opacity: bad as never }),
      create('text', {
        ...box,
        text: bad,
        fontSize: bad as never,
        strokeColor: bad,
        customData: { font: bad, back: far },
      }),
      create('image', {
        ...box,
        fileId: 'f',
        scale: [-1, bad] as never,
        crop: { x: bad, y: 0, width: 1, height: 1 } as never,
      }),
    ],
    files = new Map([['f', { id: 'f', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==', created: 0 }]]),
    out = await (await svg(els, { get: () => frame, image: () => undefined, background: far }, files)).text();
  expect(out).not.toContain('<script');
  expect(out).not.toContain('url(http');
  expect(out).not.toContain('NaN');
});
