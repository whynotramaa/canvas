import { getStroke } from 'perfect-freehand';
import type { El, Pt } from './types';
import { slopOf, styleOf } from './look';
import { corners, isLinear, isShape, trace } from './geom';
import { hatch, head, polyline, random, strands, wobble, type Pen, type Spine } from './strokes';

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
export function closed(el: El) {
  if (isShape(el)) return true;
  const p = el.points;
  return !!p && p.length > 2 && el.type !== 'arrow' && Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) < 8;
}
type Add = (back: boolean, width: number, alpha?: number, dash?: number[] | null) => Pen;
function fill(el: El, add: Add) {
  const loop = silhouette(el),
    kind = el.fillStyle,
    s = el.strokeWidth;
  if (kind === 'hachure' || kind === 'cross-hatch' || kind === 'zigzag') {
    const path = add(true, Math.max(1, s / 2)),
      gap = Math.max(4, s * 4);
    hatch(path, loop, gap, -0.72);
    if (kind === 'cross-hatch') hatch(path, loop, gap, 0.85);
  } else polyline(add(true, 0), loop, true);
}
function penOutline(el: El) {
  const s = el.strokeWidth;
  const points = (el.points ?? []).map((p, i) => [p[0], p[1], el.pressures?.[i] ?? 0.5]);
  return getStroke(points, {
    size: Math.max(2, s * 2.4),
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: el.simulatePressure ?? !el.pressures?.length,
    last: true,
  }) as Pt[];
}
function drawn(el: El, slop: number, rnd: () => number) {
  const style = styleOf(el),
    rough = style === 'pencil',
    s = el.strokeWidth;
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
  return { spines, heads, solids };
}
type Drawn = ReturnType<typeof drawn>;
function pencil(el: El, add: Add, { spines, heads }: Drawn, fine: boolean, level: number, rnd: () => number) {
  const s = el.strokeWidth,
    w = s <= 1 ? s : s * 1.4 - 0.4;
  if (fine) {
    const inner = add(false, 0.9, 0.92),
      outer = add(false, 0.75, 0.78);
    for (const { points, taper } of [...spines, ...heads])
      strands(points, w, taper, rnd, inner, outer, level || el.type === 'freedraw' ? 1 : 0);
  } else {
    const path = add(false, w * 0.9, 0.9);
    for (const { points } of [...spines, ...heads]) polyline(path, points);
  }
}
function clean(el: El, add: Add, { spines, heads }: Drawn) {
  const s = el.strokeWidth,
    dash = el.strokeStyle === 'dashed' ? [6 + s, 5 + s] : el.strokeStyle === 'dotted' ? [0.1, 4 + s * 1.5] : null;
  const path = add(false, s, 1, dash);
  for (const { points } of spines) polyline(path, points);
  if (heads.length) {
    const tips = dash ? add(false, s) : path;
    for (const { points } of heads) polyline(tips, points);
  }
}
export function ink<T extends Pen>(el: El, fine: boolean, make: () => T): (Layer & { path: T })[] {
  const out: (Layer & { path: T })[] = [],
    rnd = random(el.seed),
    style = styleOf(el),
    level = slopOf(el),
    slop = fine || level > 1 ? level : 0;
  const add = (back: boolean, width: number, alpha = 1, dash: number[] | null = null) => {
    const path = make();
    out.push({ path, back, width, alpha, dash });
    return path;
  };
  if (el.backgroundColor !== 'transparent' && closed(el)) fill(el, add);
  if (el.strokeColor === 'transparent') return out;
  if (el.type === 'freedraw' && style === 'pen') {
    polyline(add(false, 0), penOutline(el), true);
    return out;
  }
  const shape = drawn(el, slop, rnd);
  if (style === 'pencil') pencil(el, add, shape, fine, level, rnd);
  else clean(el, add, shape);
  if (shape.solids.length) {
    const path = make();
    for (const loop of shape.solids) polyline(path, loop, true);
    out.push({ path, back: false, width: 0, alpha: 1, dash: null });
  }
  return out;
}
