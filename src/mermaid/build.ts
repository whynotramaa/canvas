import type { El, Pt } from '../types';
import { create } from '../files';
import { fill, fontNumber, sloppy, stroke, type Slop } from '../look';
import { GAP, reroute, worldPoints } from '../links';
import { flow, LINE, needed, settle, WRAP } from '../text';
import { layout } from '../tidy';
import { union, bounds, inside, isLinear, isShape } from '../geom';
import type { Scene } from '../scene';
import { generateNKeysBetween } from 'fractional-indexing';
import { read, type Edge, type Group, type Node } from './read';

export const isMermaid = (s: string) =>
  /^\s*(?:```(?:mermaid)?\s*)?(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*(?:graph|flowchart)(?:-elk)?\s*(?:TB|TD|BT|LR|RL)?\s*(?:;|\n|$)/.test(
    s,
  );
const SIZE = 16;
const BASE = { strokeColor: stroke('ink'), strokeWidth: 2 };
const labelled = (font: string) => ({
  fontSize: SIZE,
  fontFamily: fontNumber(font),
  customData: { font },
  lineHeight: LINE,
  textAlign: 'center',
  verticalAlign: 'middle',
  autoResize: true,
});
function box(n: Node, font: string) {
  const f = flow(n.label, font, SIZE, 240),
    h = f.lines * SIZE * LINE,
    k = n.type === 'diamond' ? 2 : n.type === 'ellipse' ? Math.SQRT2 : 1;
  const width = Math.max(120, (f.width + 36) * k),
    height = Math.max(n.type === 'diamond' ? 110 : 64, needed(n.type, h + 16));
  const el = create(n.type, {
    ...BASE,
    width,
    height,
    backgroundColor: fill('gray'),
    roundness: n.round ? { type: 3 } : null,
  });
  const text = create('text', { ...BASE, ...labelled(font), text: n.label, originalText: n.label, containerId: el.id });
  el.boundElements = [{ id: text.id, type: 'text' }];
  return { el, text };
}

function frames(groups: Group[], shapes: Map<string, El>, texts: El[]) {
  const out: El[] = [];
  for (const g of groups) {
    const b = union([...g.ids].map(id => bounds(shapes.get(id)!))),
      frame = create('frame', {
        ...BASE,
        x: b[0] - 28,
        y: b[1] - 28,
        width: b[2] - b[0] + 56,
        height: b[3] - b[1] + 56,
        name: g.title,
      });
    out.push(frame);
    for (const id of g.ids) {
      const el = shapes.get(id)!;
      if (!el.frameId) {
        el.frameId = frame.id;
        texts.find(t => t.containerId === el.id)!.frameId = frame.id;
      }
    }
  }
  return out;
}

interface Wiring {
  font: string;
  shapes: Map<string, El>;
  byId: Map<string, El>;
  nowhere: Pick<Scene, 'near' | 'get'>;
  texts: El[];
  arrows: El[];
  placed: Pt[][];
}
const bind = (el: El, fixedPoint: Pt) => ({ elementId: el.id, focus: 0, gap: GAP, fixedPoint, mode: 'orbit' });

function cuts(path: El, ends: El[], solid: El[]) {
  const [p, q] = worldPoints(path) as [Pt, Pt],
    n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
  return solid.some(
    el =>
      !ends.includes(el) &&
      Array.from({ length: n + 1 }, (_, i) => i / n).some(t =>
        inside(el, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]),
      ),
  );
}

const turns = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
function clashes(path: Pt[], placed: Pt[][]) {
  let n = 0;
  for (const other of placed)
    for (let i = 1; i < path.length; i++)
      for (let k = 1; k < other.length; k++) {
        const a = path[i - 1]!,
          b = path[i]!,
          c = other[k - 1]!,
          d = other[k]!;
        if (turns(a, b, c) * turns(a, b, d) < 0 && turns(c, d, a) * turns(c, d, b) < 0) n++;
      }
  return n;
}

function finish(wiring: Wiring, e: Edge, arrow: El) {
  const { shapes, byId, texts, arrows, placed } = wiring;
  placed.push(worldPoints(arrow));
  for (const id of [e.from, e.to]) shapes.get(id)!.boundElements!.push({ id: arrow.id, type: 'arrow' });
  if (e.label) {
    const t = create('text', {
      ...BASE,
      ...labelled(wiring.font),
      fontSize: 14,
      strokeColor: stroke('gray'),
      text: e.label,
      originalText: e.label,
      containerId: arrow.id,
    });
    arrow.boundElements = [{ id: t.id, type: 'text' }];
    texts.push(t);
    byId.set(t.id, t);
  }
  arrows.push(arrow);
  byId.set(arrow.id, arrow);
}

function straight(e: Edge, a: El, b: El) {
  return create('arrow', {
    ...BASE,
    strokeWidth: e.bold ? 4 : 2,
    strokeStyle: e.dashed ? 'dashed' : 'solid',
    roughness: e.dashed ? 0 : 1,
    x: a.x + a.width / 2,
    y: a.y + a.height / 2,
    points: [
      [0, 0],
      [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2],
    ],
    startBinding: bind(a, [0.5, 0.5]),
    endBinding: bind(b, [0.5, 0.5]),
    startArrowhead: e.start ? 'arrow' : null,
    endArrowhead: e.end ? 'arrow' : null,
  });
}

function directArrows(wiring: Wiring, edges: Edge[]) {
  const { shapes, nowhere } = wiring,
    pairs = new Set<string>(),
    solid = [...shapes.values()],
    late: [Edge, El, boolean][] = [];
  for (const e of edges) {
    if (e.from === e.to) continue;
    const a = shapes.get(e.from)!,
      b = shapes.get(e.to)!,
      pair = [e.from, e.to].sort().join('\n'),
      again = pairs.has(pair);
    const raw = straight(e, a, b),
      arrow = { ...raw, ...reroute(nowhere, raw) } as El;
    pairs.add(pair);
    if (again || cuts(arrow, [a, b], solid)) late.push([e, raw, again]);
    else finish(wiring, e, arrow);
  }
  return late;
}

function elbowArrows(wiring: Wiring, late: [Edge, El, boolean][], direction: Direction) {
  const onward = { LR: [1, 0.5], RL: [0, 0.5], TB: [0.5, 1], BT: [0.5, 0] }[direction] as Pt,
    sides: Pt[] =
      onward[0] === 0.5
        ? [
            [1, 0.5],
            [0, 0.5],
          ]
        : [
            [0.5, 0],
            [0.5, 1],
          ];
  for (const [e, raw, again] of late) {
    const a = wiring.shapes.get(e.from)!,
      b = wiring.shapes.get(e.to)!,
      ahead =
        !again &&
        { LR: b.x > a.x + a.width, RL: b.x + b.width < a.x, TB: b.y > a.y + a.height, BT: b.y + b.height < a.y }[
          direction
        ];
    const ways: [Pt, Pt][] = [
      ...(ahead ? [[onward, [1 - onward[0], 1 - onward[1]]] as [Pt, Pt]] : []),
      ...sides.map(s => [s, s] as [Pt, Pt]),
    ];
    const tries = ways.map(([p, q]) => {
      const el = { ...raw, elbowed: true, startBinding: bind(a, p), endBinding: bind(b, q) } as El,
        arrow = { ...el, ...reroute(wiring.nowhere, el) } as El;
      return { arrow, clash: clashes(worldPoints(arrow), wiring.placed) };
    });
    finish(wiring, e, tries.reduce((best, t) => (t.clash < best.clash ? t : best)).arrow);
  }
}

type Direction = ReturnType<typeof read>['direction'];
export function build(source: string, font: string, slop: Slop): El[] {
  const { nodes, edges, groups, direction } = read(source);
  if (!nodes.length) throw new Error('This Mermaid text has no shapes.');
  const shapes = new Map<string, El>(),
    texts: El[] = [];
  for (const n of nodes) {
    const { el, text } = box(n, font);
    shapes.set(n.id, el);
    texts.push(text);
  }
  const at = layout(
    nodes.map(n => ({ id: n.id, w: shapes.get(n.id)!.width, h: shapes.get(n.id)!.height })),
    edges.filter(e => e.from !== e.to).map(e => [e.from, e.to, e.label ? flow(e.label, font, 14, WRAP).width + 40 : 0]),
    direction,
  );
  for (const [id, [x, y]] of at) Object.assign(shapes.get(id)!, { x, y });
  const out = frames(groups, shapes, texts),
    byId = new Map([...shapes.values()].map(el => [el.id, el])),
    nowhere = { near: () => [...byId.keys()], get: (id: string) => byId.get(id) },
    arrows: El[] = [],
    wiring: Wiring = { font, shapes, byId, nowhere, texts, arrows, placed: [] };
  elbowArrows(wiring, directArrows(wiring, edges), direction);
  const all = [
      ...out,
      ...shapes.values(),
      ...arrows,
      ...texts.map(t => ({ ...t, ...settle(t, byId.get(t.containerId!)) })),
    ],
    keys = generateNKeysBetween(null, null, all.length);
  return all.map((el, i) => ({ ...el, ...(isShape(el) || isLinear(el) ? sloppy(el, slop) : null), index: keys[i]! }));
}
