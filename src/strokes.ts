import type { Pt } from './types';

export interface Pen {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(a: number, b: number, x: number, y: number): void;
  closePath(): void;
}
export type Spine = { points: Pt[]; taper: number };

export function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function polyline(pen: Pen, points: Pt[], closed = false) {
  if (!points.length) return;
  pen.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length; i++) pen.lineTo(points[i]![0], points[i]![1]);
  if (closed) pen.closePath();
}
export function sample(points: Pt[], step = 9): Pt[] {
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
export function strands(
  points: Pt[],
  w: number,
  taper: number,
  rnd: () => number,
  inner: Pen,
  outer: Pen,
  loose: number,
) {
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
export function wobble(points: Pt[], slop: number, rnd: () => number, open: boolean, joined: boolean): Pt[] {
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
export function head(kind: string, path: Pt[], curved: boolean, scale: number, lines: Spine[], solids: Pt[][]) {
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
export function hatch(pen: Pen, loop: Pt[], gap: number, angle: number) {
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
