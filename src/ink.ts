import { getStroke } from 'perfect-freehand';
import type { El, Pt } from './types';
import { slopOf, styleOf } from './look';
import { corners, isLinear, isShape, trace } from './geom';

export interface Pen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(a: number, b: number, x: number, y: number): void;
  closePath(): void;
}
const short = (v: number) => +v.toFixed(2);
export class PathText implements Pen {
  d = '';
  moveTo(x: number, y: number) {
    this.d += `M${short(x)} ${short(y)}`;
  }
  lineTo(x: number, y: number) {
    this.d += `L${short(x)} ${short(y)}`;
  }
  quadraticCurveTo(a: number, b: number, x: number, y: number) {
    this.d += `Q${short(a)} ${short(b)} ${short(x)} ${short(y)}`;
  }
  closePath() {
    this.d += 'Z';
  }
}
export interface Layer {
  path: Pen;
  back: boolean;
  width: number;
  alpha: number;
  dash: number[] | null;
}
type Spine = { points: Pt[]; taper: number };

export function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function polyline(pen: Pen, points: Pt[], closed = false) {
  if (!points.length) return;
  pen.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) pen.lineTo(points[i]![0], points[i]![1]);
  if (closed) pen.closePath();
}
function sample(points: Pt[], step = 9): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!,
      b = points[i + 1]!,
      n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  if (points.length) out.push(points.at(-1)!);
  return out;
}
function strands(points: Pt[], w: number, taper: number, rnd: () => number, inner: Pen, outer: Pen, loose: number) {
  const p = sample(points),
    last = p.length - 1,
    count = Math.max(3, Math.min(14, Math.round(w * 2.2 + 0.4)));
  if (last < 1) return;
  const phase = rnd() * 6,
    sway = (0.25 + rnd() * 0.25) * loose,
    nx = new Float32Array(p.length),
    ny = new Float32Array(p.length),
    ease = new Float32Array(p.length);
  for (let i = 0; i <= last; i++) {
    const a = p[Math.max(0, i - 1)]!,
      b = p[Math.min(last, i + 1)]!,
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    nx[i] = (a[1] - b[1]) / l;
    ny[i] = (b[0] - a[0]) / l;
    ease[i] = Math.min(1, (Math.min(i, last - i) * 9) / taper);
  }
  for (let k = 0; k < count; k++) {
    const u = k / (count - 1) - 0.5,
      broken = Math.abs(u) > 0.2,
      pen = broken ? outer : inner;
    let left = 1 + rnd() * 4,
      px = 0,
      py = 0;
    for (let i = 0; i <= last; i++) {
      const e = ease[i]!,
        off = u * w * e + (rnd() - 0.5) * 0.45 * e + Math.sin(i * 0.45 + phase) * sway;
      const x = p[i]![0] + nx[i]! * off,
        y = p[i]![1] + ny[i]! * off;
      if (!i) pen.moveTo(x, y);
      else {
        if (broken && --left < 0) {
          const gap = 0.1 + rnd() * 0.2;
          pen.moveTo(px + (x - px) * gap, py + (y - py) * gap);
          left = 2 + rnd() * 3;
        }
        pen.lineTo(x, y);
      }
      px = x;
      py = y;
    }
  }
}
function wobble(points: Pt[], slop: number, rnd: () => number, open: boolean, joined: boolean): Pt[] {
  const p = sample(points, 10),
    last = p.length - 1;
  if (last < 1) return points;
  let total = 0;
  for (let i = 1; i <= last; i++) total += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]);
  const size = Math.min(1, total / 70),
    amp = slop * 1.15 * size,
    bow = open ? (rnd() - 0.5) * slop * 2.4 * Math.min(1.4, total / 160) : 0,
    a = rnd() * 6.3,
    b = rnd() * 6.3,
    end = open && !joined ? slop * 2.2 * size : 0;
  const from: Pt = [(rnd() - 0.5) * end, (rnd() - 0.5) * end],
    to: Pt = [(rnd() - 0.5) * end, (rnd() - 0.5) * end];
  let run = 0;
  return p.map((q, i) => {
    const l = p[Math.max(0, i - 1)]!,
      r = p[Math.min(last, i + 1)]!,
      d = Math.hypot(r[0] - l[0], r[1] - l[1]) || 1,
      t = run / total;
    const off =
      (amp * (Math.sin(run / 23 + a) * 0.6 + Math.sin(run / 9.5 + b) * 0.25) + bow * Math.sin(Math.PI * t)) *
      (joined ? Math.min(1, run / 24, (total - run) / 24) : 1);
    run += Math.hypot(r[0] - q[0], r[1] - q[1]);
    return [
      q[0] + ((l[1] - r[1]) / d) * off + from[0] * (1 - t) + to[0] * t,
      q[1] + ((r[0] - l[0]) / d) * off + from[1] * (1 - t) + to[1] * t,
    ] as Pt;
  });
}
function rounded(points: Pt[], radius: number): Pt[] {
  const out: Pt[] = [],
    n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i]!,
      a = points[(i + n - 1) % n]!,
      b = points[(i + 1) % n]!;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1,
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1,
      r = Math.min(radius, la / 2, lb / 2);
    const s: Pt = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la],
      e: Pt = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6,
        m = 1 - t;
      out.push([m * m * s[0] + 2 * m * t * p[0] + t * t * e[0], m * m * s[1] + 2 * m * t * p[1] + t * t * e[1]]);
    }
  }
  return out;
}
export function silhouette(el: El): Pt[] {
  if (el.points) return trace(el);
  const c = corners(el),
    short = Math.min(el.width, el.height);
  if (!el.roundness || el.type === 'ellipse') return c;
  return rounded(c, el.roundness.type === 3 ? Math.min(el.roundness.value ?? 32, short * 0.25) : short * 0.25);
}
function soften(points: Pt[]): Pt[] {
  if (points.length < 3) return points.length === 1 ? [points[0]!, [points[0]![0] + 0.5, points[0]![1] + 0.5]] : points;
  const kept: Pt[] = [points[0]!];
  for (const p of points) {
    const q = kept.at(-1)!;
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 4) kept.push(p);
  }
  kept.push(points.at(-1)!);
  return kept.map((p, i) => {
    const a = kept[i - 1],
      b = kept[i + 1];
    return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p;
  });
}
function body(el: El, rough: boolean, rnd: () => number): Spine[] {
  if (el.type === 'freedraw') return [{ points: soften(el.points ?? []), taper: 16 }];
  if (isLinear(el)) return [{ points: trace(el), taper: 16 }];
  const loop = silhouette(el);
  if (!rough) return [{ points: [...loop, loop[0]!, loop[1]!], taper: 1 }];
  if (el.type === 'ellipse') {
    const a = el.width / 2,
      b = el.height / 2,
      n = Math.max(20, Math.round(((a + b) * 3.4) / 9)),
      from = -1.9 + rnd() * 0.4;
    return [
      {
        taper: 16,
        points: Array.from({ length: n + 1 }, (_, i) => {
          const t = from + (6.65 * i) / n;
          return [a + Math.cos(t) * (a + t * 0.5), b + Math.sin(t) * (b + t * 0.5)] as Pt;
        }),
      },
    ];
  }
  if (el.roundness) return [{ points: [...loop, loop[0]!, loop[1]!, loop[2]!, loop[3]!], taper: 16 }];
  return loop.map((p, i) => {
    const q = loop[(i + 1) % loop.length]!,
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
      e = 1 + rnd() * 1.5,
      x = ((q[0] - p[0]) / l) * e,
      y = ((q[1] - p[1]) / l) * e;
    return {
      points: [
        [p[0] - x, p[1] - y],
        [q[0] + x, q[1] + y],
      ] as Pt[],
      taper: 16,
    };
  });
}
function head(kind: string, path: Pt[], curved: boolean, scale: number, lines: Spine[], solids: Pt[][]) {
  const tip = path.at(-1)!;
  let back = path.at(-2) ?? tip,
    i = path.length - 2,
    total = 0;
  while (i >= 0) {
    back = path[i]!;
    total = Math.hypot(tip[0] - back[0], tip[1] - back[1]);
    if (total > 12 || (!curved && total > 3)) break;
    i--;
  }
  const t = Math.atan2(tip[1] - back[1], tip[0] - back[0]),
    size = Math.min(17 * scale, Math.max(9, total * 0.7));
  const at = (along: number, side: number): Pt => [
    tip[0] - Math.cos(t) * along - Math.sin(t) * side,
    tip[1] - Math.sin(t) * along + Math.cos(t) * side,
  ];
  const add = (...points: Pt[]) => lines.push({ points, taper: 10 });
  const shape = (points: Pt[]) => {
    if (!kind.endsWith('_outline')) solids.push(points);
    lines.push({ points: [...points, points[0]!], taper: 1 });
  };
  if (kind === 'bar') add(at(0, -size * 0.6), at(0, size * 0.6));
  else if (kind.startsWith('triangle')) shape([tip, at(size, -size * 0.45), at(size, size * 0.45)]);
  else if (kind.startsWith('diamond'))
    shape([tip, at(size * 0.6, -size * 0.38), at(size * 1.2, 0), at(size * 0.6, size * 0.38)]);
  else if (kind.startsWith('circle') || kind === 'dot')
    shape(
      Array.from({ length: 18 }, (_, n) =>
        at(size * 0.35 + Math.cos((n * Math.PI) / 9) * size * 0.35, Math.sin((n * Math.PI) / 9) * size * 0.35),
      ),
    );
  else if (kind.startsWith('crowfoot') || kind.startsWith('cardinality')) {
    if (kind.includes('many')) {
      add(at(size, 0), at(0, -size * 0.5));
      add(at(size, 0), at(0, size * 0.5));
    }
    if (kind.includes('one')) add(at(size * 1.2, -size * 0.5), at(size * 1.2, size * 0.5));
  } else {
    add(tip, at(size * 0.913, size * 0.408));
    add(tip, at(size * 0.913, -size * 0.408));
  }
}
function hatch(pen: Pen, loop: Pt[], gap: number, angle: number) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    turned = loop.map(([x, y]) => [x * c + y * s, y * c - x * s] as Pt);
  const top = Math.min(...turned.map(p => p[1])),
    end = Math.max(...turned.map(p => p[1]));
  for (let y = top + gap / 2; y < end; y += gap) {
    const cuts: number[] = [];
    turned.forEach((a, i) => {
      const b = turned[(i + 1) % turned.length]!;
      if (a[1] <= y !== b[1] <= y) cuts.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
    });
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      pen.moveTo(cuts[i]! * c - y * s, cuts[i]! * s + y * c);
      pen.lineTo(cuts[i + 1]! * c - y * s, cuts[i + 1]! * s + y * c);
    }
  }
}
export function closed(el: El) {
  if (isShape(el)) return true;
  const p = el.points;
  return !!p && p.length > 2 && el.type !== 'arrow' && Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) < 8;
}
export function ink<T extends Pen>(el: El, fine: boolean, make: () => T): (Layer & { path: T })[] {
  const out: (Layer & { path: T })[] = [],
    rnd = random(el.seed),
    style = styleOf(el),
    rough = style === 'pencil',
    s = el.strokeWidth,
    level = slopOf(el),
    slop = fine || level > 1 ? level : 0;
  const add = (back: boolean, width: number, alpha = 1, dash: number[] | null = null) => {
    const path = make();
    out.push({ path, back, width, alpha, dash });
    return path;
  };
  if (el.backgroundColor !== 'transparent' && closed(el)) {
    const loop = silhouette(el),
      kind = el.fillStyle;
    if (kind === 'hachure' || kind === 'cross-hatch' || kind === 'zigzag') {
      const path = add(true, Math.max(1, s / 2)),
        gap = Math.max(4, s * 4);
      hatch(path, loop, gap, -0.72);
      if (kind === 'cross-hatch') hatch(path, loop, gap, 0.85);
    } else polyline(add(true, 0), loop, true);
  }
  if (el.strokeColor === 'transparent') return out;
  if (el.type === 'freedraw' && style === 'pen') {
    const points = (el.points ?? []).map((p, i) => [p[0], p[1], el.pressures?.[i] ?? 0.5]);
    polyline(
      add(false, 0),
      getStroke(points, {
        size: Math.max(2, s * 2.4),
        thinning: 0.55,
        smoothing: 0.5,
        streamline: 0.45,
        simulatePressure: el.simulatePressure ?? !el.pressures?.length,
        last: true,
      }) as Pt[],
      true,
    );
    return out;
  }
  let spines = body(el, slop > 0, rnd);
  const solids: Pt[][] = [],
    heads: Spine[] = [];
  if (isLinear(el) && spines[0]!.points.length > 1) {
    const path = spines[0]!.points,
      scale = s <= 1 ? 0.85 : s <= 2 ? 1 : 1.35;
    if (el.endArrowhead) head(el.endArrowhead, path, !!el.roundness, scale, heads, solids);
    if (el.startArrowhead) head(el.startArrowhead, [...path].reverse(), !!el.roundness, scale, heads, solids);
  }
  if (slop && el.type !== 'freedraw') {
    const open = !el.roundness && el.type !== 'ellipse',
      twice = style !== 'dashed' && style !== 'marker' && (slop > 1 || !rough);
    spines = spines.flatMap(({ points, taper }) =>
      (twice ? [1, 2] : [1]).map(() => ({
        taper,
        points: wobble(points, slop > 1 ? 2.8 : 1, rnd, open, isLinear(el)),
      })),
    );
  }
  if (rough) {
    const w = s <= 1 ? s : s * 1.4 - 0.4;
    if (fine) {
      const inner = add(false, 0.9, 0.92),
        outer = add(false, 0.75, 0.78);
      for (const { points, taper } of [...spines, ...heads])
        strands(points, w, taper, rnd, inner, outer, level || el.type === 'freedraw' ? 1 : 0);
    } else {
      const path = add(false, w * 0.9, 0.9);
      for (const { points } of [...spines, ...heads]) polyline(path, points);
    }
  } else {
    const dash = el.strokeStyle === 'dashed' ? [6 + s, 5 + s] : el.strokeStyle === 'dotted' ? [0.1, 4 + s * 1.5] : null;
    const path = add(false, s, 1, dash);
    for (const { points } of spines) polyline(path, points);
    if (heads.length) {
      const tips = dash ? add(false, s) : path;
      for (const { points } of heads) polyline(tips, points);
    }
  }
  if (solids.length) {
    const path = make();
    for (const loop of solids) polyline(path, loop, true);
    out.push({ path, back: false, width: 0, alpha: 1, dash: null });
  }
  return out;
}
