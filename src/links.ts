import type { Binding, Box, El, Pt } from './types';
import { bump, moved, type Scene } from './scene';
import { bounds, canBind, center, extent, grow, inside, isLinear, outline, toPath, turn } from './geom';
import { pathOf } from './look';
import { route, simplify, type Port, type Side } from './route';
import { needed, room, settle } from './text';

export const GAP = 8;
const at = (el: El, [u, v]: Pt): Pt => turn([el.x + el.width * u, el.y + el.height * v], center(el), el.angle);
const near = (n: number) => n > 0.2 && n < 0.8;
export const isAuto = (p: Pt | null | undefined) => !p || (near(p[0]) && near(p[1]));
export function bindTo(el: El, p: Pt): Binding {
  const q = turn(p, center(el), -el.angle),
    u = (q[0] - el.x) / (el.width || 1),
    v = (q[1] - el.y) / (el.height || 1);
  let fixedPoint: Pt = [0.5, 0.5];
  if (!near(u) || !near(v)) {
    const gaps = [v, 1 - u, 1 - v, u],
      side = gaps.indexOf(Math.min(...gaps));
    const c = (n: number) => {
      const k = Math.min(0.95, Math.max(0.05, n));
      return Math.abs(k - 0.5) < 0.12 ? 0.5 : k;
    };
    fixedPoint = side === 0 ? [c(u), 0] : side === 1 ? [1, c(v)] : side === 2 ? [c(u), 1] : [0, c(v)];
  }
  return { elementId: el.id, focus: 0, gap: GAP, fixedPoint, mode: 'orbit' };
}
export function target(scene: Scene, p: Pt, reach: number, skip: ReadonlySet<string>): El | undefined {
  const ids = scene.near(grow([p[0], p[1], p[0], p[1]], reach));
  for (let i = ids.length - 1; i >= 0; i--) {
    const el = scene.get(ids[i]!)!;
    if (!skip.has(el.id) && !el.locked && canBind(el) && (inside(el, p) || toPath(p, outline(el), true) <= reach))
      return el;
  }
}
function aim(el: El, b: Binding, from: Pt): Pt {
  if (b.fixedPoint) return at(el, b.fixedPoint);
  const c = center(el),
    f = b.focus ?? 0;
  if (!f) return c;
  const d: Pt = [c[0] - from[0], c[1] - from[1]];
  let best = c,
    most = -Infinity;
  for (const p of outline({ ...el, type: 'rectangle' })) {
    const q: Pt = [c[0] + (p[0] - c[0]) * Math.abs(f), c[1] + (p[1] - c[1]) * Math.abs(f)],
      side = (d[0] * (q[1] - c[1]) - d[1] * (q[0] - c[0])) * Math.sign(f);
    if (side > most) {
      most = side;
      best = q;
    }
  }
  return best;
}
function dock(el: El, b: Binding, from: Pt): Pt {
  const goal = aim(el, b, from),
    gap = b.gap ?? GAP;
  let a = from,
    z = isAuto(b.fixedPoint) ? goal : center(el);
  if (!isAuto(b.fixedPoint)) {
    const c = center(el),
      l = Math.hypot(goal[0] - c[0], goal[1] - c[1]) || 1;
    a = [
      c[0] + ((goal[0] - c[0]) / l) * (el.width + el.height),
      c[1] + ((goal[1] - c[1]) / l) * (el.width + el.height),
    ];
    z = c;
  } else if (inside(el, from)) return from;
  const far = a;
  for (let i = 0; i < 24; i++) {
    const m: Pt = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
    if (inside(el, m)) z = m;
    else a = m;
  }
  const l = Math.hypot(far[0] - a[0], far[1] - a[1]) || 1,
    k = Math.min(gap, l / 2) / l;
  return [a[0] + (far[0] - a[0]) * k, a[1] + (far[1] - a[1]) * k];
}
const SIDES: Pt[] = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
];
function ports(el: El | undefined, b: Binding | null | undefined, free: Pt): Port[] {
  if (!el || !b) return [{ at: free, side: null }];
  const box = bounds(el),
    gap = Math.min(b.gap ?? GAP, 14),
    w = box[2] - box[0],
    h = box[3] - box[1];
  const port = (side: Side, u: number, v: number): Port => {
    const edge =
      el.type === 'rectangle' || el.angle
        ? 0
        : el.type === 'diamond'
          ? Math.abs((side % 2 ? v : u) - 0.5)
          : el.type === 'ellipse'
            ? 0.5 - Math.sqrt(Math.max(0, 0.25 - ((side % 2 ? v : u) - 0.5) ** 2))
            : 0;
    const p: Pt = [box[0] + w * u, box[1] + h * v];
    if (side === 0) p[1] = box[1] + h * edge - gap;
    if (side === 2) p[1] = box[3] - h * edge + gap;
    if (side === 1) p[0] = box[2] - w * edge + gap;
    if (side === 3) p[0] = box[0] + w * edge - gap;
    return { at: p, side, box };
  };
  if (isAuto(b.fixedPoint)) return SIDES.map(([u, v], i) => port(i as Side, u, v));
  const [u, v] = b.fixedPoint!,
    gaps = [v, 1 - u, 1 - v, u],
    side = gaps.indexOf(Math.min(...gaps)) as Side,
    c = (n: number) => Math.min(1, Math.max(0, n));
  return [port(side, c(u), c(v))];
}
export function withPoints(el: El, world: Pt[]): Partial<El> {
  const o = world[0]!,
    points = world.map(p => [p[0] - o[0], p[1] - o[1]] as Pt),
    b = extent(points);
  return { x: o[0], y: o[1], points, width: b[2] - b[0], height: b[3] - b[1] };
}
export function worldPoints(el: El): Pt[] {
  const c = center(el);
  return (el.points ?? []).map(p => turn([p[0] + el.x, p[1] + el.y], c, el.angle));
}
export function reroute(
  scene: Scene,
  arrow: El,
  look: (id: string) => El | undefined = id => scene.get(id),
): Partial<El> | null {
  const a = arrow.startBinding ? look(arrow.startBinding.elementId) : undefined,
    b = arrow.endBinding ? look(arrow.endBinding.elementId) : undefined;
  const pts = worldPoints(arrow);
  if (pts.length < 2) return null;
  let next: Pt[];
  if (pathOf(arrow) === 'elbow') {
    const starts = ports(a, arrow.startBinding, pts[0]!),
      ends = ports(b, arrow.endBinding, pts.at(-1)!),
      all = [...starts, ...ends].map(p => p.at);
    const skip = new Set([a?.id, b?.id, arrow.id]),
      boxes: Box[] = [];
    for (const id of scene.near(grow(extent(all), 120))) {
      const el = scene.get(id)!;
      if (!skip.has(id) && canBind(el) && el.type !== 'text') boxes.push(bounds(el));
      if (boxes.length >= 24) break;
    }
    next = route(starts, ends, boxes);
  } else {
    next = pts.slice();
    const inner = pts.length > 2,
      ca = a && aim(a, arrow.startBinding!, pts[1]!),
      cb = b && aim(b, arrow.endBinding!, pts.at(-2)!);
    if (a) next[0] = dock(a, arrow.startBinding!, inner ? pts[1]! : (cb ?? pts.at(-1)!));
    if (b) next[next.length - 1] = dock(b, arrow.endBinding!, inner ? pts.at(-2)! : (ca ?? next[0]!));
  }
  if (next.length < 2) next = [pts[0]!, pts.at(-1)!];
  return { ...withPoints(arrow, next), angle: 0 };
}
export const straighten = (el: El): Partial<El> => {
  const w = worldPoints(el);
  return { ...withPoints(el, [w[0]!, w.at(-1)!]), angle: 0 };
};
export const cornered = (el: El): Partial<El> => {
  const w = worldPoints(el),
    a = w[0]!,
    b = w.at(-1)!,
    m = (a[0] + b[0]) / 2;
  return { ...withPoints(el, simplify([a, [m, a[1]], [m, b[1]], b])), angle: 0 };
};
function* anchors(el: El | undefined): Generator<[string, string]> {
  if (!el || el.isDeleted) return;
  if (el.startBinding) yield [el.startBinding.elementId, 'arrow'];
  if (el.endBinding) yield [el.endBinding.elementId, 'arrow'];
  if (el.containerId) yield [el.containerId, 'text'];
}
export const follow =
  (scene: Scene) =>
  (changes: [El | undefined, El][]): El[] => {
    const out = new Map<string, El>(),
      now = (id: string) => {
        const el = out.get(id) ?? scene.get(id);
        return el && !el.isDeleted ? el : undefined;
      };
    const patch = (id: string, change: Partial<El>) => {
      const el = out.get(id);
      out.set(id, el ? { ...el, ...change } : bump(scene.get(id)!, change));
    };
    const dirty = new Set(changes.map(([, el]) => el.id));
    for (const [before, el] of changes) {
      const was = new Map(anchors(before)),
        will = new Map(anchors(el));
      for (const id of was.keys())
        if (!will.has(id)) {
          const t = now(id);
          if (t?.boundElements?.some(b => b.id === el.id))
            patch(id, { boundElements: t.boundElements.filter(b => b.id !== el.id) });
        }
      for (const [id, type] of will) {
        const t = now(id);
        if (t && !t.boundElements?.some(b => b.id === el.id))
          patch(id, { boundElements: [...(t.boundElements ?? []), { id: el.id, type }] });
      }
      if (!moved(before, el)) continue;
      for (const id of scene.links.get(el.id) ?? []) {
        const link = now(id);
        if (!link || dirty.has(id)) continue;
        if (el.isDeleted) {
          if (link.containerId === el.id) patch(id, { isDeleted: true });
          else
            patch(id, {
              startBinding: link.startBinding?.elementId === el.id ? null : link.startBinding,
              endBinding: link.endBinding?.elementId === el.id ? null : link.endBinding,
            });
        } else if (link.containerId === el.id) patch(id, settle(link, el));
        else if (isLinear(link)) {
          const next = reroute(scene, link);
          if (next) patch(id, next);
        }
      }
    }
    return [...out.values()];
  };
export function fitBox(text: El, box: El): El[] {
  const next = { ...text, ...settle(text, box) } as El;
  if (isLinear(box) || next.height <= room(box)[1] + 0.5) return [next];
  const height = needed(box, next.height),
    grown = bump(box, { height });
  return [{ ...next, ...settle(next, grown) } as El, grown];
}
