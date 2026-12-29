import type { El, Pt } from './types';
import { undo } from './app/navigate';
import { editor, renderer, scene, view } from './app/world';
import { remove } from './editor/arrange';
import { create } from './files';
import { COLORS, fill, fontNumber, stroke } from './look';
import { bump } from './scene';
import { generateNKeysBetween } from 'fractional-indexing';
import { set } from './state';

const next = () => new Promise<number>(r => requestAnimationFrame(r));
export function board(count: number): El[] {
  const keys = generateNKeysBetween(null, null, count),
    side = Math.ceil(Math.sqrt(count * 1.4)),
    kinds = ['rectangle', 'text', 'ellipse', 'arrow', 'diamond', 'freedraw', 'rectangle', 'line'];
  return keys.map((index, i) => {
    const type = kinds[i % 8]!,
      c = COLORS[(i * 5) % 7]!,
      x = (i % side) * 210,
      y = Math.floor(i / side) * 150,
      base = { index, seed: i + 1, x, y, strokeColor: stroke(c), backgroundColor: i % 3 ? 'transparent' : fill(c) };
    if (type === 'text')
      return create('text', {
        ...base,
        width: 120,
        height: 50,
        text: 'Payment\nservice ' + i,
        fontSize: 20,
        fontFamily: fontNumber('Gaegu'),
        customData: { font: 'Gaegu' },
        lineHeight: 1.25,
        textAlign: 'left',
      });
    if (type === 'arrow' || type === 'line')
      return create(type, {
        ...base,
        width: 150,
        height: 70,
        points: [
          [0, 0],
          [75, 0],
          [75, 70],
          [150, 70],
        ],
        endArrowhead: type === 'arrow' ? 'arrow' : null,
      });
    if (type === 'freedraw')
      return create(type, {
        ...base,
        width: 150,
        height: 60,
        points: Array.from({ length: 40 }, (_, k) => [k * 3.8, 30 + Math.sin(k / 4) * 30] as Pt),
      });
    return create(type, { ...base, width: 150, height: 90 });
  });
}
const at = (list: number[], q: number) =>
  +[...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))]!.toFixed(1);
async function removeAll() {
  view.set(9000, 5000, 1);
  scene.select([...scene.order]);
  await next();
  const started = performance.now();
  remove(editor);
  await next();
  undo();
  await next();
  return +(performance.now() - started).toFixed(1);
}
export async function bench() {
  scene.load(board(10000));
  set({ empty: false, name: 'Benchmark' });
  view.set(9000, 5000, 1);
  renderer.redraw();
  await document.fonts.ready;
  for (let i = 0; i < 30; i++) await next();
  const rows: string[] = [],
    result: Record<string, { median: number; p95: number; worst: number; work95: number }> = {};
  const test = async (name: string, frames: number, act: (i: number) => void) => {
    const gaps: number[] = [],
      work: number[] = [];
    let spent = 0;
    renderer.onFrame = ms => {
      spent += ms;
    };
    let last = await next();
    for (let i = 0; i < frames; i++) {
      spent = 0;
      const t = performance.now();
      act(i);
      spent += performance.now() - t;
      const now = await next();
      gaps.push(now - last);
      work.push(spent);
      last = now;
    }
    renderer.onFrame = () => {};
    result[name] = { median: at(gaps, 0.5), p95: at(gaps, 0.95), worst: at(gaps, 1), work95: at(work, 0.95) };
    const r = result[name]!;
    rows.push(`${name}: median ${r.median} ms, 95th ${r.p95} ms, worst ${r.worst} ms, script 95th ${r.work95} ms`);
  };
  await test('Pan', 240, i => view.pan(Math.cos(i / 40) * 28, Math.sin(i / 25) * 20));
  await test('Zoom', 240, i => view.zoom(i < 120 ? 0.975 : 1.0256, 500, 300));
  view.set(9000, 5000, 1);
  renderer.redraw();
  await next();
  await next();
  const el = scene.get(scene.near(view.area()).find(id => scene.get(id)!.type === 'rectangle')!)!;
  scene.begin();
  renderer.lift([el.id]);
  await test('Drag', 180, i =>
    scene.update([bump(scene.get(el.id)!, { x: el.x + Math.sin(i / 20) * 300, y: el.y + Math.cos(i / 20) * 120 })]),
  );
  scene.end();
  renderer.drop();
  view.set(...view.around([0, 0, 210 * 119, 150 * 85]));
  renderer.redraw();
  await next();
  await test('Pan, whole board', 120, i => view.pan(Math.cos(i / 20) * 16, Math.sin(i / 20) * 12));
  await test('Drag, whole board', 120, i => scene.update([bump(scene.get(el.id)!, { x: el.x + i * 20 })]));
  const removal = await removeAll();
  rows.push(`Delete, whole board: ${removal} ms with undo`);
  (window as any).removal = removal;
  (window as any).result = result;
  const out = document.createElement('pre');
  out.className = 'card bench';
  out.textContent = `10,000 shapes, ${innerWidth} × ${innerHeight} at ${devicePixelRatio}x\n${rows.join('\n')}`;
  document.body.append(out);
}
