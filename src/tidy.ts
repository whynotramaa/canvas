import dagre from '@dagrejs/dagre';
import type { Box, El } from './types';
import { bounds, canBind, isLinear, overlaps, union } from './geom';
import { bump, type Scene } from './scene';

interface Unit {
  id: string;
  els: El[];
  box: Box;
}
export function layout(
  nodes: { id: string; w: number; h: number }[],
  edges: [string, string, number?][],
  direction: 'LR' | 'RL' | 'TB' | 'BT',
) {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: direction, nodesep: 50, ranksep: 80, edgesep: 30 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: n.w, height: n.h });
  edges.forEach(([a, b, w], i) => g.setEdge(a, b, { width: w ?? 0, height: w ? 24 : 0, labelpos: 'c' }, String(i)));
  dagre.layout(g);
  return new Map(
    nodes.map(n => {
      const p = g.node(n.id);
      return [n.id, [p.x - n.w / 2, p.y - n.h / 2] as [number, number]];
    }),
  );
}
export function tidy(scene: Scene, ids: Set<string>) {
  const chosen = scene
    .list()
    .filter(
      el =>
        (!ids.size || ids.has(el.id)) &&
        !el.locked &&
        !el.containerId &&
        el.type !== 'comment' &&
        !(el.frameId && (!ids.size || ids.has(el.frameId))),
    );
  const units = new Map<string, Unit>(),
    home = new Map<string, string>();
  for (const el of chosen) {
    if (isLinear(el) && (el.startBinding || el.endBinding)) continue;
    const key = el.groupIds.at(-1) ?? el.id,
      u = units.get(key),
      kids = el.type === 'frame' ? scene.list().filter(k => k.frameId === el.id && !k.containerId) : [];
    if (u) u.els.push(el, ...kids);
    else units.set(key, { id: key, els: [el, ...kids], box: [0, 0, 0, 0] });
    for (const e of [el, ...kids]) home.set(e.id, key);
  }
  for (const u of units.values()) u.box = union(u.els.map(bounds));
  const edges: [string, string][] = [];
  for (const el of scene.list()) {
    const a = home.get(el.startBinding?.elementId ?? ''),
      b = home.get(el.endBinding?.elementId ?? '');
    if (isLinear(el) && a && b && a !== b) edges.push([a, b]);
  }
  const parent = new Map([...units.keys()].map(k => [k, k]));
  const root = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  for (const [a, b] of edges) parent.set(root(a), root(b));
  const sets = new Map<string, Unit[]>();
  for (const u of units.values()) {
    const r = root(u.id);
    sets.set(r, [...(sets.get(r) ?? []), u]);
  }
  const moves = new Map<string, [number, number]>(),
    placed: Box[] = [];
  const groups = [...sets.values()]
    .filter(s => s.length > 1 || s[0]!.els.some(canBind) || ids.size)
    .sort((a, b) => b.length - a.length);
  const loose = units.size > 1 && groups.every(s => s.length === 1) && units.size === groups.length;
  if (loose) {
    const list = groups.map(s => s[0]!).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]),
      start = union(list.map(u => u.box)),
      cols = Math.ceil(Math.sqrt(list.length * 1.4));
    let y = start[1];
    const rows: Unit[][] = [];
    for (let i = 0; i < list.length; i += cols) rows.push(list.slice(i, i + cols).sort((a, b) => a.box[0] - b.box[0]));
    const widths = Array.from({ length: cols }, (_, c) =>
      Math.max(0, ...rows.map(r => (r[c] ? r[c]!.box[2] - r[c]!.box[0] : 0))),
    );
    for (const row of rows) {
      let x = start[0];
      row.forEach((u, c) => {
        moves.set(u.id, [x - u.box[0], y - u.box[1]]);
        x += widths[c]! + 60;
      });
      y += Math.max(...row.map(u => u.box[3] - u.box[1])) + 60;
    }
  } else
    for (const set of groups) {
      const old = union(set.map(u => u.box)),
        spots = new Map<string, [number, number]>();
      if (set.length > 1) {
        const inner = edges.filter(([a]) => root(a) === root(set[0]!.id));
        let dx = 0,
          dy = 0;
        for (const [a, b] of inner) {
          const p = units.get(a)!.box,
            q = units.get(b)!.box;
          dx += q[0] + q[2] - p[0] - p[2];
          dy += q[1] + q[3] - p[1] - p[3];
        }
        const at = layout(
          set.map(u => ({ id: u.id, w: u.box[2] - u.box[0], h: u.box[3] - u.box[1] })),
          inner,
          Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'RL' : 'LR') : dy < 0 ? 'BT' : 'TB',
        );
        for (const u of set) spots.set(u.id, at.get(u.id)!);
      } else spots.set(set[0]!.id, [old[0], old[1]]);
      const now = union(
        set.map(u => {
          const [x, y] = spots.get(u.id)!;
          return [x, y, x + u.box[2] - u.box[0], y + u.box[3] - u.box[1]] as Box;
        }),
      );
      const sx = old[0] - now[0];
      let sy = old[1] - now[1];
      const area = (): Box => [now[0] + sx, now[1] + sy, now[2] + sx, now[3] + sy];
      for (let hit; (hit = placed.find(b => overlaps(b, area())));) sy = hit[3] + 60 - now[1];
      placed.push(area());
      for (const u of set) {
        const [x, y] = spots.get(u.id)!;
        moves.set(u.id, [x + sx - u.box[0], y + sy - u.box[1]]);
      }
    }
  const out: El[] = [];
  for (const [id, [dx, dy]] of moves)
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
      for (const el of units.get(id)!.els) out.push(bump(el, { x: el.x + dx, y: el.y + dy }));
  scene.update(out);
  return out.length;
}
