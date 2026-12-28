import type { El, Pt } from './types';
import { create } from './files';
import { fill, fontNumber, sloppy, stroke, type Slop } from './look';
import { reroute, worldPoints } from './links';
import { flow, LINE, needed, settle, WRAP } from './text';
import { layout } from './tidy';
import { union, bounds, inside, isLinear, isShape } from './geom';
import type { Scene } from './scene';
import { generateNKeysBetween } from 'fractional-indexing';

interface Node {
  id: string;
  label: string;
  type: string;
  round: boolean;
}
interface Edge {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
  bold: boolean;
  start: boolean;
  end: boolean;
}
interface Group {
  title: string;
  ids: Set<string>;
}
export const isMermaid = (s: string) =>
  /^\s*(?:```(?:mermaid)?\s*)?(?:---[\s\S]*?---\s*)?(?:%%.*\n\s*)*(?:graph|flowchart)(?:-elk)?\s*(?:TB|TD|BT|LR|RL)?\s*(?:;|\n|$)/.test(
    s,
  );
const SHAPES: [string, string, string, boolean][] = [
  ['(((', ')))', 'ellipse', false],
  ['((', '))', 'ellipse', false],
  ['([', '])', 'rectangle', true],
  ['[(', ')]', 'rectangle', true],
  ['[[', ']]', 'rectangle', false],
  ['{{', '}}', 'diamond', false],
  ['{', '}', 'diamond', false],
  ['[/', '/]', 'rectangle', false],
  ['[\\', '\\]', 'rectangle', false],
  ['[', ']', 'rectangle', false],
  ['(', ')', 'rectangle', true],
  ['>', ']', 'rectangle', false],
];
const plain = (s: string) =>
  s
    .trim()
    .replace(/^["`]+|["`]+$/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;|#quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
export function read(source: string) {
  const nodes = new Map<string, Node>(),
    edges: Edge[] = [],
    groups: Group[] = [],
    open: Group[] = [];
  const text = source.replace(/^\s*```(?:mermaid)?|```\s*$/g, '').replace(/^\s*---[\s\S]*?---/, '');
  const direction = (text.match(/(?:graph|flowchart)\S*\s+(TB|TD|BT|LR|RL)/)?.[1] ?? 'TB').replace('TD', 'TB') as
    'TB' | 'BT' | 'LR' | 'RL';
  const lines = text
    .replace(/%%.*$/gm, '')
    .split(/[;\n](?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const line of lines) {
    if (/^(graph|flowchart|direction|classDef|class|style|linkStyle|click|accTitle|accDescr)\b/.test(line)) continue;
    const sub = line.match(/^subgraph\s+(?:([\w-]+)\s*\[(.+)\]|(.+))$/);
    if (sub) {
      const g = { title: plain(sub[2] ?? sub[3] ?? ''), ids: new Set<string>() };
      groups.push(g);
      open.push(g);
      continue;
    }
    if (line === 'end') {
      open.pop();
      continue;
    }
    let i = 0;
    const skip = () => {
      while (line[i] === ' ' || line[i] === '\t') i++;
    };
    const node = (): string | null => {
      skip();
      const id = line.slice(i).match(/^[\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.>]))*/u)?.[0];
      if (!id) return null;
      i += id.length;
      const n = nodes.get(id) ?? { id, label: id, type: 'rectangle', round: false };
      nodes.set(id, n);
      for (const [a, b, type, round] of SHAPES)
        if (line.startsWith(a, i)) {
          const quoted = line.slice(i + a.length).match(/^\s*"/),
            from = i + a.length,
            end = quoted ? line.indexOf(b, line.indexOf('"', line.indexOf('"', from) + 1)) : line.indexOf(b, from);
          if (end < 0) continue;
          n.label = plain(line.slice(from, end)) || id;
          n.type = type;
          n.round = round;
          i = end + b.length;
          break;
        }
      i += line.slice(i).match(/^:::[\w-]+/)?.[0].length ?? 0;
      for (const g of open) g.ids.add(id);
      return id;
    };
    const list = () => {
      const out: string[] = [];
      for (;;) {
        const id = node();
        if (!id) break;
        out.push(id);
        skip();
        if (line[i] !== '&') break;
        i++;
      }
      return out;
    };
    let from = list();
    while (from.length && i < line.length) {
      skip();
      const m = line
        .slice(i)
        .match(
          /^([<ox]?)(--+|==+|-\.+-?)(?:(?=[^->=.\s|xo&])|\s+(?=[^-=>.|\s]))(.+?)\s*(--+|==+|\.+-)([>xo]?)(?=\s|$|\w)|^([<ox]?)(--+|==+|-\.+-|~~~+)([>xo]?)(?:\|([^|]*)\|)?/,
        );
      if (!m) break;
      const long = m[2] !== undefined,
        bar = long ? m[2]! : m[7]!;
      i += m[0].length;
      let label = long ? m[3]! : (m[9] ?? '');
      if (long) {
        const tail = line.slice(i).match(/^\|([^|]*)\|/);
        if (tail) {
          label = tail[1]!;
          i += tail[0].length;
        }
      }
      const to = list();
      for (const a of from)
        for (const b of to)
          if (!bar.startsWith('~'))
            edges.push({
              from: a,
              to: b,
              label: plain(label),
              dashed: bar.includes('.'),
              bold: bar.startsWith('='),
              start: !!(long ? m[1] : m[6]),
              end: !!(long ? m[5] : m[8]),
            });
      from = to;
    }
  }
  return { nodes: [...nodes.values()], edges, groups: groups.filter(g => g.ids.size), direction };
}
export function build(source: string, font: string, slop: Slop): El[] {
  const { nodes, edges, groups, direction } = read(source);
  if (!nodes.length) throw new Error('This Mermaid text has no shapes.');
  const size = 16,
    base = { strokeColor: stroke('ink'), strokeWidth: 2 },
    label = {
      fontSize: size,
      fontFamily: fontNumber(font),
      customData: { font },
      lineHeight: LINE,
      textAlign: 'center',
      verticalAlign: 'middle',
      autoResize: true,
    };
  const shapes = new Map<string, El>(),
    out: El[] = [],
    texts: El[] = [];
  for (const n of nodes) {
    const f = flow(n.label, font, size, 240),
      h = f.lines * size * LINE,
      probe = { type: n.type } as El,
      k = n.type === 'diamond' ? 2 : n.type === 'ellipse' ? Math.SQRT2 : 1;
    const width = Math.max(120, (f.width + 36) * k),
      height = Math.max(n.type === 'diamond' ? 110 : 64, needed(probe, h + 16));
    const el = create(n.type, {
      ...base,
      width,
      height,
      backgroundColor: fill('gray'),
      roundness: n.round ? { type: 3 } : null,
    });
    const text = create('text', { ...base, ...label, text: n.label, originalText: n.label, containerId: el.id });
    el.boundElements = [{ id: text.id, type: 'text' }];
    shapes.set(n.id, el);
    texts.push(text);
  }
  const at = layout(
    nodes.map(n => ({ id: n.id, w: shapes.get(n.id)!.width, h: shapes.get(n.id)!.height })),
    edges.filter(e => e.from !== e.to).map(e => [e.from, e.to, e.label ? flow(e.label, font, 14, WRAP).width + 40 : 0]),
    direction,
  );
  for (const [id, [x, y]] of at) Object.assign(shapes.get(id)!, { x, y });
  for (const g of groups) {
    const b = union([...g.ids].map(id => bounds(shapes.get(id)!))),
      frame = create('frame', {
        ...base,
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
  const byId = new Map([...shapes.values()].map(el => [el.id, el])),
    look = (id: string) => byId.get(id);
  const nowhere = { near: () => [...byId.keys()], get: look } as unknown as Scene;
  const arrows: El[] = [],
    bind = (el: El, fixedPoint: Pt) => ({ elementId: el.id, focus: 0, gap: 8, fixedPoint, mode: 'orbit' });
  const pairs = new Set<string>(),
    solid = [...shapes.values()];
  const cuts = (path: El, ends: El[]) => {
    const [p, q] = worldPoints(path) as [Pt, Pt],
      n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
    return solid.some(
      el =>
        !ends.includes(el) &&
        Array.from({ length: n + 1 }, (_, i) => i / n).some(t =>
          inside(el, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]),
        ),
    );
  };
  const placed: Pt[][] = [],
    turns = (a: Pt, b: Pt, c: Pt) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const clashes = (path: Pt[]) => {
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
  };
  const finish = (e: Edge, arrow: El) => {
    placed.push(worldPoints(arrow));
    for (const id of [e.from, e.to]) shapes.get(id)!.boundElements!.push({ id: arrow.id, type: 'arrow' });
    if (e.label) {
      const t = create('text', {
        ...base,
        ...label,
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
  };
  const late: [Edge, El, boolean][] = [];
  for (const e of edges) {
    if (e.from === e.to) continue;
    const a = shapes.get(e.from)!,
      b = shapes.get(e.to)!,
      pair = [e.from, e.to].sort().join('\n'),
      again = pairs.has(pair);
    const raw = create('arrow', {
      ...base,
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
    const arrow = { ...raw, ...reroute(nowhere, raw, look) } as El;
    pairs.add(pair);
    if (again || cuts(arrow, [a, b])) late.push([e, raw, again]);
    else finish(e, arrow);
  }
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
    const a = shapes.get(e.from)!,
      b = shapes.get(e.to)!,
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
        arrow = { ...el, ...reroute(nowhere, el, look) } as El;
      return { arrow, clash: clashes(worldPoints(arrow)) };
    });
    finish(e, tries.reduce((best, t) => (t.clash < best.clash ? t : best)).arrow);
  }
  const hosts = new Map([...byId]);
  const all = [
      ...out,
      ...shapes.values(),
      ...arrows,
      ...texts.map(t => ({ ...t, ...settle(t, hosts.get(t.containerId!)) })),
    ],
    keys = generateNKeysBetween(null, null, all.length);
  return all.map((el, i) => ({ ...el, ...(isShape(el) || isLinear(el) ? sloppy(el, slop) : null), index: keys[i]! }));
}
