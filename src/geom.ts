import type { Box, El, Pt } from './types';
import { pathOf } from './look';

export const isLinear = (el: El) => el.type === 'arrow' || el.type === 'line';
export const isShape = (el: El) => el.type === 'rectangle' || el.type === 'diamond' || el.type === 'ellipse';
export const canBind = (el: El) =>
  isShape(el) || (el.type === 'image' && !el.customData?.page) || (el.type === 'text' && !el.containerId);
export const turn = (p: Pt, c: Pt, a: number): Pt => {
  if (!a) return p;
  const s = Math.sin(a),
    k = Math.cos(a),
    x = p[0] - c[0],
    y = p[1] - c[1];
  return [c[0] + x * k - y * s, c[1] + x * s + y * k];
};
export function extent(points: Pt[]): Box {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const [x, y] of points) {
    if (x < a) a = x;
    if (x > c) c = x;
    if (y < b) b = y;
    if (y > d) d = y;
  }
  return points.length ? [a, b, c, d] : [0, 0, 0, 0];
}
export const union = (boxes: Iterable<Box>): Box => {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const x of boxes) {
    a = Math.min(a, x[0]);
    b = Math.min(b, x[1]);
    c = Math.max(c, x[2]);
    d = Math.max(d, x[3]);
  }
  return a === Infinity ? [0, 0, 0, 0] : [a, b, c, d];
};
export const overlaps = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const contains = (a: Box, b: Box) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
export const grow = (b: Box, n: number): Box => [b[0] - n, b[1] - n, b[2] + n, b[3] + n];

function smooth(points: Pt[], steps = 14): Pt[] {
  if (points.length < 3) return points;
  const out: Pt[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i - 1] ?? points[i]!,
      b = points[i]!,
      c = points[i + 1]!,
      d = points[i + 2] ?? c;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        t2 = t * t,
        t3 = t2 * t;
      const f = (n: 0 | 1) =>
        0.5 *
        (2 * b[n] +
          (c[n] - a[n]) * t +
          (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 +
          (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
const traced = new WeakMap<object, Pt[]>();
export function trace(el: El): Pt[] {
  const points = el.points ?? [];
  if (!isLinear(el) || pathOf(el) !== 'curve') return points;
  let out = traced.get(points);
  if (!out) traced.set(points, (out = smooth(points)));
  return out;
}
export function localBox(el: El): Box {
  if (!el.points) return [0, 0, el.width, el.height];
  return extent(trace(el));
}
export function center(el: El): Pt {
  const b = localBox(el);
  return [el.x + (b[0] + b[2]) / 2, el.y + (b[1] + b[3]) / 2];
}
export function bounds(el: El): Box {
  const b = localBox(el),
    box: Box = [el.x + b[0], el.y + b[1], el.x + b[2], el.y + b[3]];
  if (!el.angle) return box;
  const c = center(el);
  return extent(
    (
      [
        [box[0], box[1]],
        [box[2], box[1]],
        [box[2], box[3]],
        [box[0], box[3]],
      ] as Pt[]
    ).map(p => turn(p, c, el.angle)),
  );
}
export const pad = (el: El) =>
  el.type === 'comment'
    ? 0
    : el.customData?.page || el.customData?.snap
      ? 64
      : el.type === 'frame'
        ? 28
        : el.strokeWidth * 2 + (el.type === 'arrow' ? 22 : 15);

export function corners(el: El): Pt[] {
  const { width: w, height: h } = el;
  if (el.type === 'diamond')
    return [
      [w / 2, 0],
      [w, h / 2],
      [w / 2, h],
      [0, h / 2],
    ];
  if (el.type === 'ellipse')
    return Array.from(
      { length: 48 },
      (_, i) => [w / 2 + (Math.cos((i * Math.PI) / 24) * w) / 2, h / 2 + (Math.sin((i * Math.PI) / 24) * h) / 2] as Pt,
    );
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
}
export function outline(el: El): Pt[] {
  const c = center(el);
  return corners(el).map(p => turn([p[0] + el.x, p[1] + el.y], c, el.angle));
}
function toSegment(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export function toPath(p: Pt, path: Pt[], closed = false) {
  let best = path.length === 1 ? Math.hypot(p[0] - path[0]![0], p[1] - path[0]![1]) : Infinity;
  for (let i = closed ? 0 : 1; i < path.length; i++)
    best = Math.min(best, toSegment(p, path[(i || path.length) - 1]!, path[i]!));
  return best;
}
export function inside(el: El, p: Pt) {
  const [x, y] = turn(p, center(el), -el.angle),
    w = el.width / 2,
    h = el.height / 2;
  const u = Math.abs(x - el.x - w) / (w || 1),
    v = Math.abs(y - el.y - h) / (h || 1);
  return el.type === 'diamond' ? u + v <= 1 : el.type === 'ellipse' ? u * u + v * v <= 1 : u <= 1 && v <= 1;
}
export function touches(el: El, p: Pt, reach: number, solid = false) {
  if (el.points) {
    const c = center(el),
      q = turn(p, c, -el.angle),
      local: Pt = [q[0] - el.x, q[1] - el.y];
    return toPath(local, trace(el)) <= reach + el.strokeWidth / 2;
  }
  if (!isShape(el) && el.type !== 'frame') return inside(el, p);
  if (el.type !== 'frame' && (solid || el.backgroundColor !== 'transparent') && inside(el, p)) return true;
  return toPath(p, outline(el), true) <= reach + el.strokeWidth / 2;
}
export function midpoint(points: Pt[]): Pt {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      b = points[i]!,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l >= left && l) return [a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l];
    left -= l;
  }
  return points[0] ?? [0, 0];
}
export const asBox = (b: Box) => ({ x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] });
export const pointBox = ([x, y]: Pt): Box => [x, y, x, y];
