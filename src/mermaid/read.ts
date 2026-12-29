export interface Node {
  id: string;
  label: string;
  type: string;
  round: boolean;
}
export interface Edge {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
  bold: boolean;
  start: boolean;
  end: boolean;
}
export interface Group {
  title: string;
  ids: Set<string>;
}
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
class Line {
  i = 0;
  constructor(
    readonly text: string,
    private nodes: Map<string, Node>,
    private open: Group[],
  ) {}
  skip() {
    while (this.text[this.i] === ' ' || this.text[this.i] === '\t') this.i++;
  }
  private node(): string | null {
    this.skip();
    const id = this.text.slice(this.i).match(/^[\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.>]))*/u)?.[0];
    if (!id) return null;
    this.i += id.length;
    const n = this.nodes.get(id) ?? { id, label: id, type: 'rectangle', round: false };
    this.nodes.set(id, n);
    this.shape(n);
    this.i += this.text.slice(this.i).match(/^:::[\w-]+/)?.[0].length ?? 0;
    for (const g of this.open) g.ids.add(id);
    return id;
  }
  private shape(n: Node) {
    for (const [a, b, type, round] of SHAPES)
      if (this.text.startsWith(a, this.i)) {
        const quoted = this.text.slice(this.i + a.length).match(/^\s*"/),
          from = this.i + a.length,
          end = quoted
            ? this.text.indexOf(b, this.text.indexOf('"', this.text.indexOf('"', from) + 1))
            : this.text.indexOf(b, from);
        if (end < 0) continue;
        n.label = plain(this.text.slice(from, end)) || n.id;
        n.type = type;
        n.round = round;
        this.i = end + b.length;
        break;
      }
  }
  list() {
    const out: string[] = [];
    for (;;) {
      const id = this.node();
      if (!id) break;
      out.push(id);
      this.skip();
      if (this.text[this.i] !== '&') break;
      this.i++;
    }
    return out;
  }
}

const LABELLED_LINK =
  /^(?<start>[<ox]?)(?<bar>--+|==+|-\.+-?)(?:(?=[^->=.\s|xo&])|\s+(?=[^-=>.|\s]))(?<label>.+?)\s*(?:--+|==+|\.+-)(?<end>[>xo]?)(?=\s|$|\w)/;
const LINK = /^(?<start>[<ox]?)(?<bar>--+|==+|-\.+-|~~~+)(?<end>[>xo]?)(?:\|(?<label>[^|]*)\|)?/;
function readChain(line: Line, edges: Edge[]) {
  let from = line.list();
  while (from.length && line.i < line.text.length) {
    line.skip();
    const rest = line.text.slice(line.i),
      long = rest.match(LABELLED_LINK),
      m = long ?? rest.match(LINK);
    if (!m) break;
    const { start = '', bar = '', end = '', label: inline = '' } = m.groups!;
    line.i += m[0].length;
    let label = inline;
    if (long) {
      const tail = line.text.slice(line.i).match(/^\|([^|]*)\|/);
      if (tail) {
        label = tail[1]!;
        line.i += tail[0].length;
      }
    }
    const to = line.list();
    for (const a of from)
      for (const b of to)
        if (!bar.startsWith('~'))
          edges.push({
            from: a,
            to: b,
            label: plain(label),
            dashed: bar.includes('.'),
            bold: bar.startsWith('='),
            start: !!start,
            end: !!end,
          });
    from = to;
  }
}

function openGroup(line: string, groups: Group[], open: Group[]) {
  const sub = line.match(/^subgraph\s+(?:([\w-]+)\s*\[(.+)\]|(.+))$/);
  if (!sub) return false;
  const g = { title: plain(sub[2] ?? sub[3] ?? ''), ids: new Set<string>() };
  groups.push(g);
  open.push(g);
  return true;
}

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
    if (openGroup(line, groups, open)) continue;
    if (line === 'end') open.pop();
    else readChain(new Line(line, nodes, open), edges);
  }
  return { nodes: [...nodes.values()], edges, groups: groups.filter(g => g.ids.size), direction };
}
