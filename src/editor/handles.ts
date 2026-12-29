import type { Box, El, Pt } from '../types';
import { center, grow, isLinear, localBox, trace, turn, union, bounds } from '../geom';
import { pathOf } from '../look';
import { worldPoints } from '../links';
import type { Editor, Grip } from './editor';

export const EDGE = 4;
const TURN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path id="a" d="M19 12a7 7 0 1 1-2.500-5.400M17 3v4h-4" stroke="white" stroke-width="4"/><path d="M19 12a7 7 0 1 1-2.500-5.400M17 3v4h-4" stroke="black" stroke-width="1.800"/></svg>')}") 12 12, crosshair`;
export function frameBox(ed: Editor): { box: Box; angle: number; one: El | null } | null {
  const els = ed.scene.picked();
  if (!els.length) return null;
  if (els.length === 1) {
    const el = els[0]!,
      b = localBox(el);
    return { box: [el.x + b[0], el.y + b[1], el.x + b[2], el.y + b[3]], angle: el.angle, one: el };
  }
  return { box: union(els.map(bounds)), angle: 0, one: null };
}

export function grip(ed: Editor, p: Pt, pointer: string): Grip | null {
  const f = frameBox(ed),
    z = ed.view.z,
    r = (pointer === 'touch' ? 20 : 9) / z;
  if (!f || f.one?.locked) return null;
  if (f.one && isLinear(f.one)) return pointGrip(ed, f.one, p, r);
  const b = grow(f.box, EDGE / z),
    c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
    q = turn(p, c, -f.angle);
  const fits = (b[2] - b[0]) * z > 24 && (b[3] - b[1]) * z > 24;
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const)
    if (Math.hypot((x < 0 ? b[0] : b[2]) - q[0], (y < 0 ? b[1] : b[3]) - q[1]) < r) return { kind: 'size', x, y };
  const side = fits && sideGrip(b, q, 5 / z);
  if (side) return side;
  const out = q[0] < b[0] || q[0] > b[2] || q[1] < b[1] || q[1] > b[3];
  if (out)
    for (const [x, y] of [
      [b[0], b[1]],
      [b[2], b[1]],
      [b[2], b[3]],
      [b[0], b[3]],
    ] as Pt[])
      if (Math.hypot(x - q[0], y - q[1]) < (pointer === 'touch' ? 44 : 24) / z) return { kind: 'turn' };
  return null;
}

function pointGrip(ed: Editor, el: El, p: Pt, r: number): Grip | null {
  const pts = worldPoints(el),
    elbow = pathOf(el) === 'elbow' && el.type === 'arrow',
    near = ([x, y]: Pt) => Math.hypot(x - p[0], y - p[1]) < r;
  for (let i = pts.length - 1; i >= 0; i--)
    if ((!elbow || !i || i === pts.length - 1) && near(pts[i]!)) return { kind: 'point', i };
  if (elbow || pathOf(el) === 'elbow') return null;
  const i = mids(ed, el).findIndex(near);
  return i < 0 ? null : { kind: 'mid', i };
}

function sideGrip(b: Box, [x, y]: Pt, t: number): Grip | null {
  const w = x > b[0] && x < b[2],
    h = y > b[1] && y < b[3];
  if (w && Math.abs(y - b[1]) < t) return { kind: 'size', x: 0, y: -1 };
  if (w && Math.abs(y - b[3]) < t) return { kind: 'size', x: 0, y: 1 };
  if (h && Math.abs(x - b[0]) < t) return { kind: 'size', x: -1, y: 0 };
  if (h && Math.abs(x - b[2]) < t) return { kind: 'size', x: 1, y: 0 };
  return null;
}

export function cursorFor(ed: Editor, g: Grip) {
  if (g.kind === 'turn') return TURN;
  if (g.kind !== 'size') return 'pointer';
  const a = Math.round((Math.atan2(g.y, g.x) + (frameBox(ed)?.angle ?? 0)) / (Math.PI / 4)) & 3;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][a]!;
}
export function mids(ed: Editor, el: El): Pt[] {
  const p = worldPoints(el);
  if (p.length > 24) return [];
  if (pathOf(el) !== 'curve' || p.length < 3)
    return p.slice(1).map((b, i) => [(p[i]![0] + b[0]) / 2, (p[i]![1] + b[1]) / 2]);
  const t = trace(el),
    c = center(el),
    step = (t.length - 1) / (p.length - 1);
  return p.slice(1).map((_, i) => {
    const m = t[Math.round((i + 0.5) * step)]!;
    return turn([m[0] + el.x, m[1] + el.y], c, el.angle);
  });
}
