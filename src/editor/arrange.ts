import type { Box, El, Pt } from '../types';
import type { Editor } from './editor';
import { generateKeyBetween } from 'fractional-indexing';
import { bump, uid } from '../scene';
import { bounds, center, contains, isLinear, isShape, overlaps, union } from '../geom';
import { copyOf, create } from '../files';
import { stroke } from '../look';
import { bindTo, fitBox, reroute } from '../links';
import { joining, shaping } from './draw';

const after = (key: string) => generateKeyBetween(key, null);
export function remove(ed: Editor) {
  const ids = ed.kids(ed.scene.selected);
  ed.scene.patch(
    [...ids].filter(id => !ed.scene.get(id)?.locked),
    () => ({ isDeleted: true }),
  );
}
export function withLabels(ed: Editor, ids: Iterable<string>) {
  const out: El[] = [];
  for (const id of ed.kids(new Set(ids))) {
    const el = ed.scene.get(id);
    if (!el) continue;
    out.push(el);
    const t = ed.label(el);
    if (t) out.push(t);
  }
  return [...new Map(out.map(el => [el.id, el])).values()];
}
export function add(ed: Editor, els: El[]) {
  let last = ed.scene.nextIndex();
  const out = els.map(el => ({ ...el, index: (last = after(last)) }));
  ed.scene.update(out);
  ed.scene.select(
    out.filter(el => !el.containerId && !(el.frameId && out.some(f => f.id === el.frameId))).map(el => el.id),
  );
}
export function copyHere(ed: Editor, dx: number, dy: number) {
  const els = withLabels(ed, ed.scene.selected);
  if (els.length) add(ed, copyOf(els, dx, dy));
}
export function group(ed: Editor) {
  const els = withLabels(ed, ed.scene.selected),
    p = ed.style.summary();
  if (!p) return;
  if (p.grouped) {
    const g = els[0]!.groupIds.at(-1);
    ed.scene.patch(
      els.map(el => el.id),
      el => ({ groupIds: el.groupIds.filter(x => x !== g) }),
    );
  } else if (p.count > 1) {
    const id = uid();
    ed.scene.patch(
      els.map(el => el.id),
      el => ({ groupIds: [...el.groupIds, id] }),
    );
  }
  ed.scene.onSelect();
}
export function selectAll(ed: Editor) {
  ed.scene.select(
    ed.scene
      .list()
      .filter(el => !el.containerId && !el.locked && el.type !== 'comment')
      .map(el => el.id),
  );
}
export function cycle(ed: Editor, by: 1 | -1) {
  const list = ed.scene.list().filter(el => !el.containerId && !el.locked && el.type !== 'comment');
  const last = [...ed.scene.selected].at(-1),
    i = last ? list.findIndex(el => el.id === last) : by > 0 ? -1 : list.length,
    el = list[i + by];
  if (!el) {
    ed.scene.select([]);
    return false;
  }
  ed.inGroup = el.groupIds.at(-1) ?? null;
  ed.scene.select([el.id]);
  reveal(ed, [el]);
  return true;
}
export function insert(ed: Editor) {
  const type = ed.tool,
    a = ed.view.area(),
    p: Pt = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
  if (!['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'text'].includes(type)) return false;
  const taken = (box: Box) =>
    ed.scene.near(box).some(id => {
      const el = ed.scene.get(id)!;
      return el.type !== 'frame' && overlaps(bounds(el), box);
    });
  while (taken([p[0] - 90, p[1] - 65, p[0] + 90, p[1] + 65])) p[0] += 40;
  if (type === 'text') {
    ed.text.writeAt(p);
    return true;
  }
  if (type !== 'arrow' && type !== 'line') {
    shaping(ed, p, type).up(p, {} as PointerEvent);
    reveal(ed, ed.scene.picked());
    return true;
  }
  const act = joining(ed, [p[0] - 90, p[1]], type);
  act.move([p[0] + 90, p[1]], { ctrlKey: true } as PointerEvent);
  act.up(p, {} as PointerEvent);
  reveal(ed, ed.scene.picked());
  return true;
}
export function stretch(ed: Editor, dx: number, dy: number) {
  ed.scene.patch(ed.scene.selected, el =>
    isShape(el) || el.type === 'frame' || el.type === 'image'
      ? { width: Math.max(20, el.width + dx * 10), height: Math.max(20, el.height + dy * 10) }
      : null,
  );
  ed.scene.onSelect();
}
const loose = (ed: Editor, ids: Set<string>) =>
  [...ids].filter(id => {
    const el = ed.scene.get(id);
    return el && !el.locked && !(el.containerId && ids.has(el.containerId));
  });
export function align(ed: Editor, dx: number, dy: number) {
  const units = new Map<string, El[]>();
  for (const el of ed.scene.picked()) {
    if (el.locked || (isLinear(el) && (el.startBinding || el.endBinding))) continue;
    const group = el.groupIds.at(-1),
      key = group && group !== ed.inGroup ? group : el.id;
    units.set(key, [...(units.get(key) ?? []), el]);
  }
  if (units.size < 2) return false;
  const boxes = [...units.values()].map(els => ({ els, box: union(els.map(bounds)) })),
    all = union(boxes.map(b => b.box)),
    side = (dx ? 0 : 1) + (dx + dy > 0 ? 2 : 0),
    by = new Map<string, number>();
  for (const { els, box } of boxes)
    for (const id of loose(ed, ed.kids(new Set(els.map(el => el.id))))) by.set(id, all[side]! - box[side]!);
  ed.scene.patch(by.keys(), el => (dx ? { x: el.x + by.get(el.id)! } : { y: el.y + by.get(el.id)! }));
  ed.scene.onSelect();
  return true;
}
export function reshape(ed: Editor) {
  const types = ['rectangle', 'diamond', 'ellipse'],
    shapes = ed.scene.picked().filter(el => isShape(el) && !el.locked);
  if (!shapes.length) return;
  const type = types[(types.indexOf(shapes[0]!.type) + 1) % 3]!;
  ed.scene.update(
    shapes.flatMap(el => {
      const next = bump(el, { type }),
        label = ed.label(el);
      if (!label) return [next];
      const [text, grown] = fitBox(bump(label, {}), next);
      return [grown ?? next, text!];
    }),
  );
  ed.scene.onSelect();
}
export function hop(ed: Editor, dx: number, dy: number) {
  const from = ed.scene.picked()[0];
  if (!from) return;
  const at = center(from),
    joined = (el: El) => {
      const arrows = isLinear(el) ? [el] : [...(ed.scene.links.get(el.id) ?? [])].map(id => ed.scene.get(id));
      return arrows
        .flatMap(a => [a?.startBinding, a?.endBinding])
        .map(b => b && b.elementId !== el.id && ed.scene.get(b.elementId))
        .filter(o => !!o);
    };
  const nearest = (els: El[], slack: number) => {
    let best: El | undefined,
      least = Infinity;
    for (const el of els) {
      const c = center(el),
        x = c[0] - at[0],
        y = c[1] - at[1],
        along = x * dx + y * dy,
        across = Math.abs(x * dy) + Math.abs(y * dx);
      if (el.id !== from.id && along > 1 && across <= along * slack && along + across * 2 < least) {
        least = along + across * 2;
        best = el;
      }
    }
    return best;
  };
  const next = joined(from),
    best = nearest(next, 1) ?? nearest(next.flatMap(joined), 1) ?? nearest(next, Infinity);
  if (!best) return;
  ed.inGroup = best.groupIds.at(-1) ?? null;
  ed.scene.select([best.id]);
  reveal(ed, [best]);
}
export function reveal(ed: Editor, els: El[]) {
  const b = union(els.map(bounds)),
    a = ed.view.area();
  if (!contains(a, b)) {
    const z = Math.min(ed.view.z, ed.view.around(b)[2]);
    ed.view.set((b[0] + b[2]) / 2 - ed.view.w / z / 2, (b[1] + b[3]) / 2 - ed.view.h / z / 2, z);
  }
}
export function nudge(ed: Editor, dx: number, dy: number) {
  ed.scene.patch(
    [...ed.kids(ed.scene.selected)].filter(id => {
      const el = ed.scene.get(id);
      return (
        el &&
        !(el.containerId && ed.scene.selected.has(el.containerId)) &&
        !(isLinear(el) && (el.startBinding || el.endBinding))
      );
    }),
    el => ({ x: el.x + dx, y: el.y + dy }),
    ed.scene.selected,
  );
}
let fan: { from: string; dir: string; ids: string[] } | null = null;
export function branch(ed: Editor, dx: number, dy: number) {
  const o = fan ? ed.scene.get(fan.from) : ed.scene.picked().find(el => isShape(el));
  if (!o) return;
  const dir = dx + ':' + dy;
  if (!fan) ed.scene.begin();
  if (fan?.dir !== dir) fan = { from: o.id, dir, ids: [] };
  const { ids } = fan,
    spots = fanned(ed, o, [dx, dy], ids),
    [x, y] = spots.at(-1)!,
    index = after(ed.scene.nextIndex()),
    { id: _i, boundElements: _b, ...rest } = o;
  const box = create(o.type, {
    ...rest,
    x,
    y,
    index,
    boundElements: null,
    seed: Math.floor(Math.random() * 2 ** 31),
    version: 1,
  });
  const arrow = joiner(ed, o, box, [dx, dy], after(index));
  ed.scene.patch(ids, el => ({ x: spots[ids.indexOf(el.id)]![0], y: spots[ids.indexOf(el.id)]![1] }));
  ed.scene.update([box]);
  ed.scene.update([{ ...arrow, ...reroute(ed.scene, arrow) } as El]);
  ids.push(box.id);
  reveal(
    ed,
    ids.map(id => ed.scene.get(id)).filter(el => !!el),
  );
}
export function endBranch(ed: Editor) {
  if (!fan) return;
  const [first] = fan.ids;
  fan = null;
  ed.scene.end();
  ed.scene.select([first!]);
}
export function sprout(ed: Editor, dx: number, dy: number) {
  branch(ed, dx, dy);
  endBranch(ed);
}
function fanned(ed: Editor, o: El, [dx, dy]: Pt, own: string[]): Pt[] {
  const n = own.length + 1,
    out: Pt = [o.x + dx * (o.width + 90), o.y + dy * (o.height + 80)],
    step = (dx ? o.height : o.width) + 40,
    at = (i: number, slide: number): Pt => {
      const off = (i - (n - 1) / 2 + slide / 2) * step;
      return dx ? [out[0], out[1] + off] : [out[0] + off, out[1]];
    };
  const taken = ([x, y]: Pt) => {
    const box: Box = [x - 20, y - 20, x + o.width + 20, y + o.height + 20];
    return ed.scene.near(box).some(id => {
      const el = ed.scene.get(id)!;
      return isShape(el) && !own.includes(id) && overlaps(bounds(el), box);
    });
  };
  const all = (slide: number) => Array.from({ length: n }, (_, i) => at(i, slide));
  for (let k = 0; k < 80; k++) {
    const spots = all(Math.ceil(k / 2) * (k % 2 ? 1 : -1));
    if (!spots.some(taken)) return spots;
  }
  return all(0);
}

function joiner(ed: Editor, from: El, to: El, [dx, dy]: Pt, index: string): El {
  const side = (u: number, v: number): Pt => [0.5 + u / 2, 0.5 + v / 2];
  const style = ed.style.next,
    bent = style.path === 'elbow',
    arrow = {
      ...ed.style.base('arrow'),
      points: [
        [0, 0],
        [1, 1],
      ],
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: bent,
      roundness: null,
      strokeColor: stroke(style.color),
      index,
      startBinding: { ...bindTo(from, [0, 0]), fixedPoint: bent ? side(dx, dy) : [0.5, 0.5] },
      endBinding: { ...bindTo(to, [0, 0]), fixedPoint: bent ? side(-dx, -dy) : [0.5, 0.5] },
    } as El;
  return arrow;
}
