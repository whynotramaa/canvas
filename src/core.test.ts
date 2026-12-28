import { expect, test } from 'bun:test';
import { merge, withIndexes } from './scene';
import { route, type Port } from './route';
import { opener, keyFrom, seal, secret } from './sync';
import type { Box, El, Pt } from './types';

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
  expect(opener(key, 'room-two')(parts[0]!)).rejects.toThrow();
  expect(opener(await keyFrom(secret()), 'room-one')(parts[0]!)).rejects.toThrow();
});
