import type { Box, Pt } from './types';
import { contains, extent, grow, pointBox } from './geom';

export type Side = 0 | 1 | 2 | 3;
export interface Port {
  at: Pt;
  side: Side | null;
  box?: Box;
}
const STEP: Pt[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const PAD = 20,
  BEND = 60;
const crosses = (a: Pt, b: Pt, box: Box) =>
  Math.min(a[0], b[0]) < box[2] - 0.01 &&
  Math.max(a[0], b[0]) > box[0] + 0.01 &&
  Math.min(a[1], b[1]) < box[3] - 0.01 &&
  Math.max(a[1], b[1]) > box[1] + 0.01;
export function simplify(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const a = out.at(-2),
      b = out.at(-1);
    if (b && Math.abs(b[0] - p[0]) < 0.5 && Math.abs(b[1] - p[1]) < 0.5) continue;
    if (
      a &&
      b &&
      ((Math.abs(a[0] - b[0]) < 0.5 && Math.abs(b[0] - p[0]) < 0.5) ||
        (Math.abs(a[1] - b[1]) < 0.5 && Math.abs(b[1] - p[1]) < 0.5))
    )
      out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}
class Heap {
  private items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(f: number, s: number) {
    const heap = this.items;
    let i = heap.push([f, s]) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= f) break;
      heap[i] = heap[p]!;
      i = p;
    }
    heap[i] = [f, s];
  }
  pop() {
    const heap = this.items,
      top = heap[0]!,
      last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1]![0] < heap[c]![0]) c++;
        if (heap[c]![0] >= last[0]) break;
        heap[i] = heap[c]!;
        i = c;
      }
      heap[i] = last;
    }
    return top;
  }
}
const leave = (p: Port): Pt => {
  if (p.side === null) return p.at;
  const [x, y] = STEP[p.side]!,
    b = p.box;
  return b
    ? [x ? (x > 0 ? b[2] : b[0]) + x * PAD : p.at[0], y ? (y > 0 ? b[3] : b[1]) + y * PAD : p.at[1]]
    : [p.at[0] + x * PAD, p.at[1] + y * PAD];
};
function gridOf(starts: Port[], ends: Port[], tips: Pt[], boxes: Box[]) {
  const own = [starts[0]?.box, ends[0]?.box].filter((b): b is Box => !!b);
  const free = [...starts, ...ends].filter(p => !p.box).map(p => p.at);
  const area = grow(
    extent([
      ...tips,
      ...own.flatMap(
        b =>
          [
            [b[0], b[1]],
            [b[2], b[3]],
          ] as Pt[],
      ),
    ]),
    200,
  );
  const solid = [
    ...own,
    ...boxes.filter(
      b => crosses([area[0], area[1]], [area[2], area[3]], b) && !free.some(p => contains(b, pointBox(p))),
    ),
  ];
  const walls = solid.map(b => grow(b, 6));
  const xs = new Set<number>(),
    ys = new Set<number>();
  for (const [x, y] of tips) {
    xs.add(x);
    ys.add(y);
  }
  for (const b of solid) {
    xs.add(b[0] - PAD);
    xs.add(b[2] + PAD);
    ys.add(b[1] - PAD);
    ys.add(b[3] + PAD);
  }
  const mx = (tips[0]![0] + tips.at(-1)![0]) / 2,
    my = (tips[0]![1] + tips.at(-1)![1]) / 2,
    lane = own.length === 2;
  const cx = lane ? (own[0]![2] < own[1]![0] ? (own[0]![2] + own[1]![0]) / 2 : (own[1]![2] + own[0]![0]) / 2) : mx,
    cy = lane ? (own[0]![3] < own[1]![1] ? (own[0]![3] + own[1]![1]) / 2 : (own[1]![3] + own[0]![1]) / 2) : my;
  xs.add(cx);
  ys.add(cy);
  const X = [...xs].sort((a, b) => a - b),
    Y = [...ys].sort((a, b) => a - b);
  return { walls, X, Y, cx, cy };
}
type Grid = ReturnType<typeof gridOf>;
const cellOf = ({ X, Y }: Grid, p: Pt) => Y.indexOf(p[1]) * X.length + X.indexOf(p[0]);
function stepCost({ cx, cy }: Grid, a: Pt, b: Pt, d: number, k: number) {
  const astray = k % 2 ? Math.abs(b[1] - cy) : Math.abs(b[0] - cx);
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + (k === d ? 0 : BEND + Math.min(20, astray * 0.02));
}
function arrivalCost(side: Side | null, d: number) {
  const need = side === null ? d : (side + 2) % 4;
  return need === d ? 0 : (need + 2) % 4 === d ? BEND * 4 : BEND;
}
function search(grid: Grid, starts: Port[], ends: Port[], from: Pt[], to: Pt[]) {
  const { walls, X, Y } = grid,
    w = X.length,
    size = w * Y.length;
  const cost = new Float64Array(size * 4).fill(Infinity),
    cameFrom = new Int32Array(size * 4).fill(-1),
    heap = new Heap();
  const goals = new Map<number, number>();
  ends.forEach((_, i) => goals.set(cellOf(grid, to[i]!), i));
  const guess = (n: number) => Math.min(...to.map(p => Math.abs(X[n % w]! - p[0]) + Math.abs(Y[(n / w) | 0]! - p[1])));
  const blocked = (p: Pt) => walls.some(b => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]);
  starts.forEach((s, i) => {
    if (starts.length > 1 && blocked(from[i]!)) return;
    const n = cellOf(grid, from[i]!);
    for (const d of s.side === null ? [0, 1, 2, 3] : [s.side]) {
      cost[n * 4 + d] = 0;
      heap.push(guess(n), n * 4 + d);
    }
  });
  let best = -1,
    bestCost = Infinity,
    goal = 0;
  while (heap.size) {
    const [estimate, state] = heap.pop();
    if (estimate >= bestCost) break;
    const n = state >> 2,
      heading = state & 3,
      spent = cost[state]!,
      x = n % w,
      y = (n / w) | 0;
    const hit = goals.get(n);
    if (hit !== undefined && !(ends.length > 1 && blocked(to[hit]!))) {
      const total = spent + arrivalCost(ends[hit]!.side, heading);
      if (total < bestCost) {
        bestCost = total;
        best = state;
        goal = hit;
      }
    }
    for (let k = 0; k < 4; k++) {
      if ((k + 2) % 4 === heading) continue;
      const nx = x + STEP[k]![0],
        ny = y + STEP[k]![1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= Y.length) continue;
      const a: Pt = [X[x]!, Y[y]!],
        b: Pt = [X[nx]!, Y[ny]!];
      const t = (ny * w + nx) * 4 + k;
      let c = spent + stepCost(grid, a, b, heading, k);
      if (c >= cost[t]!) continue;
      for (const wall of walls) if (crosses(a, b, wall)) c += 5000;
      if (c < cost[t]!) {
        cost[t] = c;
        cameFrom[t] = state;
        heap.push(c + guess(ny * w + nx), t);
      }
    }
  }
  return { best, goal, via: cameFrom };
}
export function route(starts: Port[], ends: Port[], boxes: Box[]): Pt[] {
  const from = starts.map(leave),
    to = ends.map(leave),
    grid = gridOf(starts, ends, [...from, ...to], boxes);
  const { X, Y } = grid,
    w = X.length;
  const { best, goal, via } = search(grid, starts, ends, from, to);
  if (best < 0) return simplify([starts[0]!.at, [ends[0]!.at[0], starts[0]!.at[1]], ends[0]!.at]);
  const middle: Pt[] = [];
  let first = best;
  for (let s = best; s >= 0; s = via[s]!) {
    middle.push([X[(s >> 2) % w]!, Y[((s >> 2) / w) | 0]!]);
    first = s;
  }
  const begin = starts.findIndex((_, i) => cellOf(grid, from[i]!) === first >> 2);
  return simplify([starts[Math.max(0, begin)]!.at, ...middle.reverse(), ends[goal]!.at]);
}
