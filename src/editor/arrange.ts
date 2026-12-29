import type { Box, El, Pt } from '../types';
import type { Editor } from './editor';
import { generateKeyBetween } from 'fractional-indexing';
import { uid } from '../scene';
import { bounds, contains, isLinear, isShape, overlaps, union } from '../geom';
import { copyOf, create } from '../files';
import { stroke } from '../look';
import { bindTo, reroute } from '../links';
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
export function sprout(ed: Editor, dx: number, dy: number) {
  const o = ed.scene.picked().find(el => isShape(el));
  if (!o) return;
  const [x, y] = freeBeside(ed, o, dx, dy);
  const index = after(ed.scene.nextIndex()),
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
  ed.scene.begin();
  ed.scene.update([box]);
  ed.scene.update([{ ...arrow, ...reroute(ed.scene, arrow) } as El]);
  ed.scene.end();
  ed.scene.select([box.id]);
  reveal(ed, [box]);
}
function freeBeside(ed: Editor, o: El, dx: number, dy: number): Pt {
  const step = dx ? o.width + 90 : o.height + 80,
    across = dx ? o.height + 40 : o.width + 40;
  let x = o.x + dx * step,
    y = o.y + dy * step,
    n = 0;
  const taken = () =>
    ed.scene
      .near([x - 10, y - 10, x + o.width + 10, y + o.height + 10])
      .some(id => isShape(ed.scene.get(id)!) && overlaps(bounds(ed.scene.get(id)!), [x, y, x + o.width, y + o.height]));
  while (taken() && n < 40) {
    n++;
    const k = Math.ceil(n / 2) * (n % 2 ? 1 : -1) * across;
    if (dx) y = o.y + k;
    else x = o.x + k;
  }
  return [x, y];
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
