import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as Key, type ReactNode } from 'react';
import * as app from './app';
import { byName, COMMANDS, label, SECTIONS, toggle, type Command } from './commands';
import { ICONS, type Icon } from './icons';
import { ink, PathText } from './ink';
import { create } from './files';
import {
  COLORS,
  css,
  fill,
  FONTS,
  fontsHere,
  fontStack,
  groupOf,
  GROUPS,
  picked as stored,
  plain,
  type FontGroup,
  type Path,
  type Slop,
  type Style,
} from './look';
import type { Page } from './store';
import type { Pt } from './types';
import { WIDTHS } from './editor';
import { SIZES } from './text';
import { get, set, use, type Ends, type Tool } from './state';

const Svg = ({ name }: { name: Icon }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);
const fire = (name: string) => () => app.run(() => byName(name).run());
function Act({
  name,
  icon,
  cls = '',
  on,
  off,
  open,
  text,
}: {
  name: string;
  icon: Icon;
  cls?: string;
  on?: boolean;
  off?: boolean;
  open?: boolean;
  text?: string;
}) {
  const c = byName(name),
    t = text ?? name;
  return (
    <button
      className={`b ${cls}${on ? ' on' : ''}${open ? ' open' : ''}`}
      disabled={off}
      aria-label={t}
      aria-pressed={on}
      aria-expanded={open}
      title={c.keys ? `${t} (${label(c.keys)})` : t}
      onClick={fire(name)}
    >
      <Svg name={icon} />
    </button>
  );
}
const Sep = ({ cls = '' }) => <i className={'sep ' + cls} />;

const drawn = (points: Pt[], width: number, seed = 7, slop = 0) =>
  ink(
    create('line', { seed, points, strokeWidth: width, width: 1, height: 1, customData: { wobble: slop } }),
    true,
    () => new PathText(),
  ).map((l, i) => <path key={i + width + ':' + points[0]} d={l.path.d} strokeWidth={l.width} opacity={l.alpha} />);
const G = ({ children }: { children: ReactNode }) => (
  <svg className="g" viewBox="0 0 56 24" aria-hidden="true">
    {children}
  </svg>
);
const wave: Pt[] = Array.from({ length: 12 }, (_, i) => [6 + i * 4, 12 - Math.sin((i / 11) * Math.PI * 2) * 5]);
const bend: Pt[] = Array.from({ length: 11 }, (_, i) => {
  const t = i / 10;
  return [8 + 40 * t, 19 - 14 * (t * t * (3 - 2 * t))];
});
const tip = (x: number, y: number, k: number) => (
  <>
    {drawn(
      [
        [x, y],
        [x - k * 8, y - 6],
      ],
      1.6,
      3,
    )}
    {drawn(
      [
        [x, y],
        [x - k * 8, y + 6],
      ],
      1.6,
      5,
    )}
  </>
);
const flat: Pt[] = [
  [7, 12],
  [49, 12],
];
const STYLES: [Style, string, ReactNode][] = [
  ['pencil', 'Pencil', <G>{drawn(wave, 2.2)}</G>],
  [
    'pen',
    'Pen',
    <G>
      <path d="M6 12C13 3 21 3 28 12S43 21 50 12" strokeWidth="2" />
    </G>,
  ],
  [
    'marker',
    'Highlighter',
    <G>
      <path d="M12 12H44" stroke="var(--hl)" strokeWidth="13" />
    </G>,
  ],
  [
    'dashed',
    'Dashed',
    <G>
      <path d="M6 12H50" strokeWidth="2" strokeDasharray="6 6" />
    </G>,
  ],
];
const PATHS: [Path, string, ReactNode][] = [
  [
    'straight',
    'Straight',
    <G>
      {drawn(
        [
          [8, 19],
          [48, 5],
        ],
        2,
      )}
    </G>,
  ],
  ['curve', 'Curve', <G>{drawn(bend, 2)}</G>],
  [
    'elbow',
    'Elbow',
    <G>
      {drawn(
        [
          [8, 19],
          [28, 19],
          [28, 5],
          [48, 5],
        ],
        2,
      )}
    </G>,
  ],
];
const ENDS: [Ends, string, ReactNode][] = [
  ['none', 'No arrow', <G>{drawn(flat, 2)}</G>],
  [
    'arrow',
    'Arrow',
    <G>
      {drawn(flat, 2)}
      {tip(49, 12, 1)}
    </G>,
  ],
  [
    'both',
    'Both ends',
    <G>
      {drawn(flat, 2)}
      {tip(49, 12, 1)}
      {tip(7, 12, -1)}
    </G>,
  ],
];
const WIDE: [number, string, ReactNode][] = [
  [1, 'Thin', <G>{drawn(flat, 1)}</G>],
  [2, 'Medium', <G>{drawn(flat, 2.2)}</G>],
  [4, 'Bold', <G>{drawn(flat, 4)}</G>],
];
const SLOPS: [Slop, string, ReactNode][] = [
  [
    0,
    'Neat',
    <G>
      <path d="M7 12H49" strokeWidth="2" />
    </G>,
  ],
  [
    1,
    'Sketchy',
    <G>
      <path d="M7 13C16 9 22 15 31 12S43 10 49 12" strokeWidth="2" />
    </G>,
  ],
  [
    2,
    'Sloppy',
    <G>
      <path d="M7 14C15 5 20 19 29 11S42 7 49 13M8 11C18 16 24 7 34 13S45 14 48 10" strokeWidth="1.6" />
    </G>,
  ],
];
const FILLS: ['solid' | 'hatch', string, ReactNode][] = [
  [
    'solid',
    'Solid',
    <G>
      <rect x="14" y="3" width="28" height="18" rx="5" strokeWidth="1.6" fill="var(--ink)" />
    </G>,
  ],
  [
    'hatch',
    'Hatched',
    <G>
      <rect x="14" y="3" width="28" height="18" rx="5" strokeWidth="1.6" />
      <path d="M18 19L27 5M25 19L34 5M32 19L39 8" strokeWidth="1.2" />
    </G>,
  ],
];

function roam(e: Key<HTMLElement>) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d || ((e.target as HTMLElement).matches('input:not([type=color]), textarea') && d[0])) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input')],
    from = document.activeElement?.getBoundingClientRect();
  if (!from) return;
  e.stopPropagation();
  let best: HTMLElement | null = null,
    least = Infinity;
  for (const el of all) {
    const r = el.getBoundingClientRect(),
      x = r.left + r.width / 2 - from.left - from.width / 2,
      y = r.top + r.height / 2 - from.top - from.height / 2,
      along = x * d[0]! + y * d[1]!,
      across = Math.abs(x * d[1]!) + Math.abs(y * d[0]!);
    if (along > 4 && along + across * 3 < least) {
      least = along + across * 3;
      best = el;
    }
  }
  if (!best) return;
  e.preventDefault();
  best.focus();
}
function Card({
  name,
  cls,
  children,
  style,
  modal,
}: {
  name: string;
  cls: string;
  children: ReactNode;
  style?: React.CSSProperties;
  modal?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null,
      box = ref.current!;
    if (!get().quiet && !app.ed().writing)
      (
        box.querySelector<HTMLElement>('input:not([type=color]), [aria-pressed="true"], [aria-selected="true"]') ??
        box.querySelector('button')
      )?.focus({ preventScroll: true });
    return () => {
      if (!document.activeElement || document.activeElement === document.body || box.contains(document.activeElement))
        (back && back.isConnected && !back.closest('[data-panel]') ? back : app.ed().host).focus({
          preventScroll: true,
        });
    };
  }, []);
  return (
    <div
      ref={ref}
      className={'card ' + cls}
      role="dialog"
      aria-label={name}
      aria-modal={modal}
      tabIndex={modal ? -1 : undefined}
      data-panel
      style={style}
      onKeyDown={e => (modal && e.key === 'Tab' ? e.preventDefault() : roam(e))}
    >
      {children}
    </div>
  );
}
function Row<T>({
  name,
  list,
  value,
  pick,
}: {
  name: string;
  list: [T, string, ReactNode][];
  value: T;
  pick: (v: T) => void;
}) {
  return (
    <div className="r">
      <span>{name}</span>
      <div className="seg" role="group" aria-label={name}>
        {list.map(([v, l, x]) => (
          <button
            key={l}
            className={'o' + (v === value ? ' on' : '')}
            aria-label={l}
            title={l}
            aria-pressed={v === value}
            onClick={() => pick(v)}
          >
            {x}
          </button>
        ))}
      </div>
    </div>
  );
}
const PALES = COLORS.slice(1).map((c): [string, string] => [fill(c), c[0]!.toUpperCase() + c.slice(1)]);
function Backs({
  name = 'Fill',
  value,
  none,
  pick,
}: {
  name?: string;
  value: string;
  none: [string, string];
  pick: (hex: string) => void;
}) {
  const list = [none, ...PALES],
    own = !list.some(([hex]) => hex === value);
  return (
    <div className="r">
      <span>{name}</span>
      <div className="seg backs" role="group" aria-label="Background colour">
        {list.map(([hex, text]) => (
          <button
            key={hex}
            className={'back' + (hex === value ? ' on' : '')}
            aria-label={text}
            title={text}
            aria-pressed={hex === value}
            onClick={() => pick(hex)}
          >
            <i
              className={hex === 'transparent' ? 'nil' : ''}
              style={hex === 'transparent' ? undefined : { background: css(hex) }}
            />
          </button>
        ))}
        <label className={'back own' + (own ? ' on' : '')} title="Your own colour">
          <i style={own ? { background: css(value) } : undefined}>{!own && <Svg name="plus" />}</i>
          <input
            key={css(value)}
            type="color"
            aria-label="Your own colour"
            defaultValue={value === 'transparent' ? '#ffffff' : plain(css(value))}
            ref={el => {
              if (el) el.onchange = () => pick(stored(el.value));
            }}
          />
        </label>
      </div>
    </div>
  );
}
function PaperCard() {
  use(s => s.epoch);
  return (
    <Card name="Page background" cls="pop at-menu">
      <Backs
        name="Page"
        value={app.current().background}
        none={['#ffffff', 'White']}
        pick={c => app.run(() => app.setPaper(c))}
      />
    </Card>
  );
}
function StyleCard() {
  const p = use(s => s.picked);
  if (!p) return null;
  const e = app.ed();
  return (
    <Card name={p.kind === 'line' ? 'Line style' : 'Shape style'} cls="pop">
      {p.fillable && <Backs value={p.back} none={['transparent', 'No fill']} pick={c => e.setBack(c)} />}
      {p.shaped && (
        <Row name="Pattern" list={FILLS} value={p.fill === 'none' ? null! : p.fill} pick={v => e.setFill(v)} />
      )}
      {(p.shaped || p.kind === 'line' || p.arrows) && (
        <>
          <Row name="Style" list={STYLES} value={p.style} pick={v => e.setStyle(v)} />
          {p.slop !== null && <Row name="Sloppiness" list={SLOPS} value={p.slop} pick={v => e.setSlop(v)} />}
          {p.arrows && <Row name="Path" list={PATHS} value={p.path} pick={v => e.setPath(v)} />}
          {p.arrows && <Row name="Ends" list={ENDS} value={p.ends} pick={v => e.setEnds(v)} />}
          <Row
            name="Width"
            list={WIDE}
            value={WIDTHS.reduce((a, b) => (Math.abs(b - p.width) < Math.abs(a - p.width) ? b : a))}
            pick={v => e.setWidth(v)}
          />
        </>
      )}
    </Card>
  );
}
function FontCard() {
  const p = use(s => s.picked),
    [group, setGroup] = useState<FontGroup>(groupOf(p?.font ?? 'Gaegu')),
    [here, setHere] = useState<Set<string> | null>(null);
  useEffect(() => {
    void fontsHere().then(setHere);
  }, []);
  if (!p) return null;
  const size = SIZES.reduce((a, b) => (Math.abs(b - p.size) < Math.abs(a - p.size) ? b : a));
  return (
    <Card name="Font" cls="pop fonts">
      <div className="seg tabs" role="tablist">
        {GROUPS.map(g => (
          <button
            key={g}
            className={'o' + (g === group ? ' on' : '')}
            role="tab"
            aria-selected={g === group}
            onClick={() => setGroup(g)}
          >
            {g}
          </button>
        ))}
      </div>
      <div className="fl" role="group" aria-label={group + ' fonts'}>
        {FONTS[group]
          .filter(f => !here || here.has(f))
          .map(f => (
            <button
              key={f}
              className={'f' + (f === p.font ? ' on' : '')}
              aria-pressed={f === p.font}
              style={{ fontFamily: fontStack(f), fontWeight: f === 'Gaegu' ? 700 : 400 }}
              onClick={() => app.ed().setFont(f)}
            >
              {f}
            </button>
          ))}
      </div>
      <div className="sizes">
        <Row
          name="Size"
          list={SIZES.map((z, i): [number, string, ReactNode] => [
            z,
            ['Small', 'Medium', 'Large', 'Extra large'][i]!,
            ['S', 'M', 'L', 'XL'][i],
          ])}
          value={size}
          pick={v => app.ed().setSize(v)}
        />
      </div>
    </Card>
  );
}
const Item = ({ name, run, text, danger }: { name?: string; run?: () => unknown; text?: string; danger?: boolean }) => {
  const c: Command | undefined = name ? byName(name) : undefined;
  return (
    <button
      className={'item' + (danger ? ' danger' : '')}
      onClick={() => {
        set({ panel: null });
        app.run(() => (run ?? c!.run)());
      }}
    >
      <span>{text ?? name}</span>
    </button>
  );
};
const Rule = () => <hr />;
function MenuCard() {
  const page = use(s => s.mode) === 'page';
  return (
    <Card name="Menu" cls="list at-menu">
      <Item name="New page" />
      <Item name="All pages" text={page ? 'All pages' : 'Back to the page'} />
      <Item name="Search" run={() => set({ panel: 'search' })} />
      <Rule />
      <Item name="Open file" text="Open file…" />
      {page && (
        <>
          <Item name="Save file" />
          <Item name="Export PNG" />
          <Item name="Export SVG" />
        </>
      )}
      <Rule />
      {page && (
        <>
          <Item name="Rename page" run={() => set({ panel: 'rename' })} />
          <Item text="Tags" run={() => set({ panel: 'tags' })} />
          <Item name="Page background" />
        </>
      )}
      <Item name="Tidy" />
      {page && (
        <>
          <Item name="Comment" run={() => app.comment()} />
          <Item name="Version history" />
        </>
      )}
      <Item name="Light or dark" text={get().dark ? 'Light mode' : 'Dark mode'} />
      <Item name="All shortcuts" run={() => set({ panel: 'keys' })} />
      {page && (
        <>
          <Rule />
          <Item name="Delete this page" danger />
        </>
      )}
    </Card>
  );
}
function MoreCard() {
  const p = use(s => s.picked);
  if (!p) return null;
  const e = app.ed();
  return (
    <Card name="More" cls="list at-dock">
      {(p.kind === 'shape' || p.kind === 'text' || p.arrows) && p.count === 1 && <Item name="Edit text" />}
      {p.kind !== 'image' && p.kind !== 'line' && !p.words && <Item text="Next font" run={byName('Handwritten').run} />}
      <Item name="Duplicate" />
      {(p.count > 1 || p.grouped) && <Item name="Group or ungroup" text={p.grouped ? 'Ungroup' : 'Group'} />}
      <Item name="Bring to front" />
      <Item name="Send to back" />
      <Rule />
      <Item name="Put in a frame" />
      {p.count > 1 && <Item name="Tidy" />}
      <Item name="Comment" run={() => app.comment()} />
      {p.kind === 'shape' && p.count === 1 && <Item text="Add a joined shape" run={() => e.sprout(1, 0)} />}
      <Rule />
      <Item name="Delete" danger />
    </Card>
  );
}
const EXTRA: [string, Icon][] = [
  ['Hand', 'hand'],
  ['Diamond', 'diamond'],
  ['Ellipse', 'ellipse'],
  ['Line', 'line'],
  ['Image', 'image'],
];
const ToolsCard = () => (
  <Card name="More tools" cls="list at-dock">
    {EXTRA.map(([n, i]) => (
      <button key={n} className="item" onClick={fire(n)}>
        <Svg name={i} />
        <span>{n}</span>
      </button>
    ))}
  </Card>
);

const TOOLS: ([string, Icon, Tool, string?] | null)[] = [
  ['Select', 'select', 'select'],
  ['Hand', 'hand', 'hand', 'wide'],
  null,
  ['Rectangle', 'rectangle', 'rectangle'],
  ['Diamond', 'diamond', 'diamond', 'wide'],
  ['Ellipse', 'ellipse', 'ellipse', 'wide'],
  ['Arrow', 'arrow', 'arrow'],
  ['Line', 'line', 'line', 'wide'],
  null,
  ['Pencil', 'pencil', 'pencil'],
  ['Text', 'text', 'text'],
  ['Image', 'image', 'image', 'wide'],
  ['Eraser', 'eraser', 'eraser'],
];
function Toolbar() {
  const tool = use(s => s.tool),
    panel = use(s => s.panel),
    hidden = !TOOLS.some(t => t && t[2] === tool && !t[3]);
  return (
    <nav className="card tray tools" aria-label="Tools">
      {TOOLS.map((t, i) =>
        t ? <Act key={t[0]} name={t[0]} icon={t[1]} on={tool === t[2]} cls={t[3]} /> : <Sep key={i} cls="wide" />,
      )}
      <button
        className={`b phone${hidden ? ' on' : ''}${panel === 'tools' ? ' open' : ''}`}
        aria-label="More tools"
        aria-expanded={panel === 'tools'}
        onClick={() => toggle('tools')}
      >
        <Svg name="tools" />
      </button>
    </nav>
  );
}
function Selection() {
  const p = use(s => s.picked),
    panel = use(s => s.panel);
  if (!p) return null;
  return (
    <div className="card tray props" role="toolbar" aria-label="Selection">
      {p.kind !== 'image' && (
        <>
          <div className="cols" role="group" aria-label="Colour">
            {COLORS.map((c, i) => (
              <button
                key={c}
                className={'c' + (c === p.color ? ' on' : '')}
                aria-pressed={c === p.color}
                aria-label={c}
                title={`${c[0]!.toUpperCase() + c.slice(1)} (${label('Shift')} ${i + 1})`}
                onClick={() => app.ed().setColor(c)}
              >
                <i style={{ background: `var(--d-${c})` }} />
              </button>
            ))}
          </div>
          <Sep />
        </>
      )}
      {p.kind === 'line' && (
        <button
          className={'b lab' + (panel === 'style' ? ' open' : '')}
          aria-expanded={panel === 'style'}
          aria-label="Line style"
          title={`Line style (${label('Alt L')})`}
          onClick={() => toggle('style')}
        >
          {p.arrows ? (
            <G>
              {drawn(
                p.path === 'elbow'
                  ? [
                      [5, 19],
                      [26, 19],
                      [26, 6],
                      [49, 6],
                    ]
                  : p.path === 'curve'
                    ? bend
                    : [
                        [7, 12],
                        [49, 12],
                      ],
                2,
              )}
              {p.ends !== 'none' &&
                tip(p.path === 'curve' ? 48 : 49, p.path === 'elbow' ? 6 : p.path === 'curve' ? 5 : 12, 1)}
            </G>
          ) : (
            STYLES.find(s => s[0] === p.style)![2]
          )}
        </button>
      )}
      {p.fillable && p.kind !== 'line' && (
        <button
          className={'b' + (panel === 'style' ? ' open' : '')}
          aria-label="Background and line"
          title="Background and line (B)"
          aria-expanded={panel === 'style'}
          onClick={() => toggle('style')}
        >
          <Svg name="fill" />
        </button>
      )}
      {(p.kind === 'text' || (p.kind === 'shape' && p.words)) && (
        <button
          className={'b' + (panel === 'font' ? ' open' : '')}
          aria-label="Font"
          title={`Font (${label('Alt W')})`}
          aria-expanded={panel === 'font'}
          onClick={() => toggle('font')}
        >
          <Svg name="font" />
        </button>
      )}
      {(p.kind !== 'image' || p.fillable) && <Sep />}
      <button
        className={'b' + (panel === 'more' ? ' open' : '')}
        aria-label="More"
        title={`More (${label('Alt Y')})`}
        aria-expanded={panel === 'more'}
        onClick={() => toggle('more')}
      >
        <Svg name="more" />
      </button>
    </div>
  );
}
function Zoom() {
  const zoom = use(s => s.zoom);
  return (
    <div className="card tray corner right wide">
      <Act name="Zoom out" icon="minus" cls="near" />
      <button className="b zoom" title={`Actual size (${label('Shift 9')})`} onClick={fire('Actual size')}>
        {Math.round(zoom * 100)}%
      </button>
      <Act name="Zoom in" icon="plus" cls="near" />
    </div>
  );
}
function Undo({ cls }: { cls: string }) {
  const undo = use(s => s.undo),
    redo = use(s => s.redo);
  return (
    <div className={cls}>
      <Act name="Undo" icon="undo" off={!undo} />
      <Act name="Redo" icon="redo" off={!redo} />
    </div>
  );
}
function Head() {
  const mode = use(s => s.mode),
    name = use(s => s.name),
    panel = use(s => s.panel),
    shared = use(s => s.shared),
    people = use(s => s.people),
    tag = use(s => s.tag),
    dark = use(s => s.dark);
  const page = mode === 'page';
  return (
    <header className="strip">
      <div className="card tray">
        {mode === 'history' || mode === 'preview' ? (
          <button className="b" aria-label="Back" title="Back (Esc)" onClick={() => app.run(app.back)}>
            <Svg name="back" />
          </button>
        ) : (
          <Act name="Menu" icon="menu" open={panel === 'menu'} />
        )}
        <Sep />
        {page ? (
          <button className="name" title={`All pages (\`)`} onClick={fire('All pages')}>
            <Svg name="pages" />
            <span>{name}</span>
          </button>
        ) : (
          <h1 className="name">
            <span>{mode === 'history' ? `Versions of ${name}` : name}</span>
          </h1>
        )}
        {tag && (
          <button className="b text tagged" title="Show all pages" onClick={() => app.showTag(null)}>
            #{tag}
          </button>
        )}
      </div>
      <div className="grow" />
      {page && <Undo cls="phone pair" />}
      {mode === 'overview' && (
        <button className="card b text wide" title={`Tidy (${label('Alt Z')})`} onClick={fire('Tidy')}>
          Tidy
        </button>
      )}
      <Act name="Light or dark" icon={dark ? 'sun' : 'moon'} cls="card wide" />
      {(page || mode === 'overview') && <Act name="Search" icon="search" cls={'card' + (page ? ' wide' : '')} />}
      {page && (
        <button
          className="share"
          aria-expanded={panel === 'share'}
          title={`Share (${label('Alt U')})`}
          onClick={() => toggle('share')}
        >
          {shared === 'on'
            ? people > 1
              ? `Shared, ${people} here`
              : 'Shared'
            : shared === 'lost'
              ? 'Reconnecting'
              : 'Share'}
        </button>
      )}
      {mode === 'overview' && (
        <button className="share" onClick={fire('New page')}>
          New page
        </button>
      )}
      {mode === 'preview' && (
        <button className="share" onClick={() => app.run(app.restore)}>
          Restore
        </button>
      )}
    </header>
  );
}
const Bold = ({ text, q }: { text: string; q: string }) => {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  return i < 0 || !q ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
};
function Mini({ page }: { page: Page }) {
  const [url, setUrl] = useState(''),
    dark = use(s => s.dark);
  useEffect(() => {
    let u = '',
      live = true;
    void app
      .thumbUrl(page)
      .then(x => {
        u = x;
        if (live) setUrl(x);
        else URL.revokeObjectURL(x);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [page.id, dark]);
  return <span className="mini">{url && <img src={url} alt="" />}</span>;
}
interface Hit {
  id: string;
  body: ReactNode;
  run: () => unknown;
  cmd?: boolean;
}
function Search() {
  const [q, setQ] = useState(''),
    [at, setAt] = useState(0),
    list = useRef<HTMLUListElement>(null),
    t = q.trim().toLowerCase(),
    hits: Hit[] = [];
  const pages = [...app.pages.values()].sort((a, b) => b.edited - a.edited),
    hash = t.startsWith('#') ? t.slice(1) : null;
  const add = (p: Page, sub: ReactNode, find?: string) =>
    hits.push({
      id: p.id,
      run: () => app.openPage(p.id, find),
      body: (
        <>
          <Mini page={p} />
          <div>
            <b>{p.name}</b>
            <p>{sub}</p>
          </div>
        </>
      ),
    });
  const seen = new Set<string>(),
    alive = pages.filter(p => !p.deleted),
    labels = (p: Page) => p.tags.map(x => '#' + x).join(' ');
  for (const p of alive)
    if (
      hits.length < 8 &&
      (hash !== null
        ? p.tags.some(x => x.startsWith(hash))
        : p.name.toLowerCase().includes(t) || p.tags.some(x => x.includes(t)))
    ) {
      seen.add(p.id);
      add(p, labels(p));
    }
  if (t && hash === null)
    for (const p of alive) {
      if (hits.length >= 8) break;
      const i = seen.has(p.id) || !p.words ? -1 : p.words.toLowerCase().indexOf(t);
      if (i < 0) continue;
      const from = p.words!.lastIndexOf('\n', i) + 1,
        end = p.words!.indexOf('\n', i),
        start = Math.max(from, i - 30);
      add(
        p,
        <>
          “<Bold text={p.words!.slice(start, Math.min(end < 0 ? Infinity : end, i + 80))} q={t} />”
        </>,
        t,
      );
    }
  if (t && hash === null) {
    for (const c of COMMANDS)
      if (
        hits.length < 14 &&
        !c.hide &&
        c.name !== 'Search' &&
        (c.find ?? c.name).toLowerCase().includes(t) &&
        (!c.when || c.when())
      )
        hits.push({
          id: 'c-' + (c.find ?? c.name),
          cmd: true,
          run: () => c.run(),
          body: <div>{c.find && c.section ? c.find : c.name}</div>,
        });
    for (const p of pages)
      if (p.deleted && hits.length < 16 && (p.name.toLowerCase().includes(t) || 'restore deleted'.includes(t)))
        hits.push({
          id: 'r-' + p.id,
          cmd: true,
          run: () => app.revive(p),
          body: (
            <div>
              Restore “{p.name}”, deleted {app.when(p.deleted)}
            </div>
          ),
        });
    hits.push({
      id: 'new',
      cmd: true,
      run: () => app.newPage(q.trim()),
      body: (
        <>
          <span className="ic">
            <Svg name="newpage" />
          </span>
          <div>New page named “{q.trim()}”</div>
        </>
      ),
    });
  }
  const i = Math.min(at, hits.length - 1),
    go = (h?: Hit) => {
      if (!h) return;
      set({ panel: null });
      app.run(h.run);
    };
  useLayoutEffect(() => {
    list.current?.children[i]?.scrollIntoView({ block: 'nearest' });
  }, [i]);
  return (
    <Card name="Search and commands" cls="menu" modal>
      <div className="q">
        <Svg name="search" />
        <input
          value={q}
          placeholder="Search pages, text and commands"
          aria-label="Search"
          role="combobox"
          aria-expanded="true"
          aria-controls="hits"
          aria-activedescendant={hits[i] ? 'hit-' + i : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={e => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={e => {
            const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (d) {
              e.preventDefault();
              e.stopPropagation();
              setAt((i + d + hits.length) % (hits.length || 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              go(hits[i]);
            }
          }}
        />
      </div>
      <ul id="hits" role="listbox" ref={list}>
        {hits.map((h, n) => (
          <li
            key={h.id}
            id={'hit-' + n}
            role="option"
            aria-selected={n === i}
            className={(h.cmd ? 'cmd' : '') + (n === i ? ' at' : '')}
            onPointerMove={() => n !== i && setAt(n)}
            onClick={() => go(h)}
          >
            {h.body}
          </li>
        ))}
      </ul>
      {!hits.length && <p className="none">{hash !== null ? 'No page has this tag.' : 'Nothing found.'}</p>}
    </Card>
  );
}
function Keys() {
  return (
    <Card name="Keyboard shortcuts" cls="keys" modal>
      <header>
        <h1>Keyboard shortcuts</h1>
        <button className="plain" onClick={() => set({ panel: null })}>
          Close
        </button>
      </header>
      <div className="kg">
        {SECTIONS.map(s => (
          <section key={s}>
            <h2>{s}</h2>
            <dl>
              {COMMANDS.filter(c => c.section === s).map(c => (
                <div key={c.name}>
                  <dt>{c.name}</dt>
                  <dd className="kk">
                    {label(c.keys)
                      .split(' ')
                      .map(k => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    {c.also && (
                      <>
                        <span>or</span>
                        <kbd>{c.also}</kbd>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Card>
  );
}
function Share() {
  use(s => s.epoch);
  const shared = use(s => s.shared),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState(false),
    [error, setError] = useState(''),
    link = app.shareLink(),
    owner = app.current()?.room?.owner,
    main = useRef<HTMLButtonElement>(null),
    linked = useRef(!!link);
  useEffect(() => {
    if (linked.current !== !!link && document.activeElement === document.body) main.current?.focus();
    linked.current = !!link;
  }, [link]);
  const attempt = (f: () => Promise<void>) => {
    setError('');
    return f().catch(e => {
      if (get().panel !== 'share') throw e;
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    });
  };
  const job = (f: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    app.run(() => attempt(f).finally(() => setBusy(false)));
  };
  const copy = () =>
    app.run(() =>
      attempt(async () => {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }),
    );
  if (!SHARE_URL)
    return (
      <Card name="Share this page" cls="form at-share">
        <h2>Share this page</h2>
        <p>Live links are not set up on this site yet. Save the page as a file and send that instead.</p>
        <div className="acts">
          <button
            className="share"
            onClick={() => {
              set({ panel: null });
              fire('Save file')();
            }}
          >
            Save file
          </button>
        </div>
      </Card>
    );
  return (
    <Card name="Share this page" cls="form at-share">
      <h2>Share this page</h2>
      <p>Anyone with the link can view and edit. The drawing is encrypted, and only the link can open it.</p>
      <label>
        Your name
        <input
          defaultValue={app.myName()}
          maxLength={40}
          placeholder="Guest"
          onBlur={e => app.setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              app.setName(e.currentTarget.value);
              if (!link) job(app.share);
              else copy();
            }
          }}
        />
      </label>
      {link ? (
        <>
          <label>
            Link
            <input readOnly value={link} onFocus={e => e.target.select()} />
          </label>
          <div className="acts">
            <button className="plain" aria-disabled={busy} onClick={() => job(app.unshare)}>
              {owner ? 'Stop sharing' : 'Leave'}
            </button>
            <button ref={main} className="share" aria-live="polite" onClick={copy}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          {shared === 'lost' && (
            <p role="status">Trying to reach the sharing server. Your changes are saved here and will be sent.</p>
          )}
        </>
      ) : (
        <div className="acts">
          <button ref={main} className="share" aria-disabled={busy} onClick={() => job(app.share)}>
            {busy ? 'Creating link' : 'Create link'}
          </button>
        </div>
      )}
      {error && (
        <p className="fail" role="alert">
          {error}
        </p>
      )}
    </Card>
  );
}
const near = (): { cls: string; style?: React.CSSProperties } => {
  const c = get().mode === 'overview' && app.cardSpot();
  return c
    ? {
        cls: 'small',
        style: {
          left: Math.max(8, Math.min(innerWidth - 280, c.x - 8)),
          top: Math.max(72, Math.min(innerHeight - 320, c.y + 4)),
        },
      }
    : { cls: 'small at-menu' };
};
const targets = () => (get().mode === 'overview' ? app.chosen() : [app.current()]);
function Rename() {
  use(s => s.epoch);
  const page = targets()[0],
    done = useRef(false);
  if (!page) return null;
  const save = (v: string) => {
    if (!done.current) {
      done.current = true;
      app.run(() => app.rename(page, v));
      set({ panel: null });
    }
  };
  return (
    <Card name="Rename page" {...near()}>
      <input
        aria-label="Page name"
        defaultValue={page.name}
        maxLength={200}
        onFocus={e => e.target.select()}
        onBlur={e => save(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') save(e.currentTarget.value);
          if (e.key === 'Escape') done.current = true;
        }}
      />
    </Card>
  );
}
function Tags() {
  use(s => s.epoch);
  const list = targets(),
    [q, setQ] = useState(''),
    t = q.trim().replace(/^#/, '').toLowerCase(),
    all = app.tags().filter(x => x.includes(t));
  if (!list.length) return null;
  const flip = (tag: string) => {
    app.run(() => app.toggleTag(list, tag));
    setQ('');
  };
  return (
    <Card name="Tags" {...near()}>
      <input
        aria-label="Tag"
        placeholder="Type a tag"
        value={q}
        maxLength={40}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && t) {
            e.preventDefault();
            flip(t);
          }
        }}
      />
      {all.map(x => {
        const on = list.every(p => p.tags.includes(x));
        return (
          <button key={x} className="item" aria-pressed={on} onClick={() => flip(x)}>
            <span>#{x}</span>
            {on && <Svg name="check" />}
          </button>
        );
      })}
      {t && !all.includes(t.replace(/\s+/g, '-')) && (
        <button className="item" onClick={() => flip(t)}>
          <span>Add #{t.replace(/\s+/g, '-')}</span>
        </button>
      )}
    </Card>
  );
}
function Thread() {
  use(s => s.epoch);
  const id = use(s => s.thread),
    el = id ? app.thread(id) : null,
    [x, y] = app.pinSpot(),
    [q, setQ] = useState('');
  const send = () => {
    if (q.trim()) {
      app.reply(q);
      setQ('');
    }
  };
  return (
    <Card
      name="Comment"
      cls="form thread"
      style={{
        left: Math.max(8, Math.min(innerWidth - 308, x + 22)),
        top: Math.max(72, Math.min(innerHeight - 300, y)),
      }}
    >
      {el?.notes?.length ? (
        <ol>
          {el.notes.map((n, i) => (
            <li key={i}>
              <b>{n.by}</b> <time>{app.when(n.at)}</time>
              <p>{n.text}</p>
            </li>
          ))}
        </ol>
      ) : null}
      <input
        aria-label={el ? 'Reply' : 'Comment'}
        placeholder={el ? 'Reply' : 'Write a comment'}
        value={q}
        onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="acts">
        {el && (
          <button className="plain" onClick={app.resolve}>
            Resolve
          </button>
        )}
        <button className="share" disabled={!q.trim()} onClick={send}>
          {el ? 'Reply' : 'Comment'}
        </button>
      </div>
    </Card>
  );
}
export function Ui() {
  const mode = use(s => s.mode),
    panel = use(s => s.panel),
    note = use(s => s.note),
    empty = use(s => s.empty),
    away = use(s => s.away),
    picked = use(s => !!s.picked),
    thread = use(s => s.thread),
    page = mode === 'page';
  use(s => s.dark);
  return (
    <div
      className="ui"
      onPointerDown={e => {
        const t = e.target as HTMLElement;
        if (t.closest('button') || t.closest('.tray')) {
          if (!(document.activeElement as HTMLElement | null)?.closest('[data-panel]')) e.preventDefault();
        }
      }}
    >
      <Head />
      {empty && (page || mode === 'overview') && (
        <p className="blank">
          {page ? (
            <>
              <span className="wide">Press R and drag to draw a box, or press ? for every shortcut.</span>
              <span className="phone">Pick a tool below and drag to draw.</span>
            </>
          ) : (
            'No pages. Make one to start drawing.'
          )}
        </p>
      )}
      {page && <Undo cls="card tray corner left wide" />}
      {page && (
        <div className="dock">
          {away && !panel && (
            <button className="card b text" onClick={fire('Back to content')}>
              Back to content
            </button>
          )}
          {picked && panel === 'style' && <StyleCard />}
          {picked && panel === 'font' && <FontCard />}
          {picked && panel === 'more' && <MoreCard />}
          {panel === 'tools' && <ToolsCard />}
          <Selection />
          <Toolbar />
        </div>
      )}
      <Zoom />
      {panel === 'menu' && <MenuCard />}
      {panel === 'paper' && page && <PaperCard />}
      {panel === 'share' && <Share />}
      {panel === 'rename' && <Rename />}
      {panel === 'tags' && <Tags />}
      {panel === 'comment' && page && <Thread key={thread ?? 'new'} />}
      {(panel === 'search' || panel === 'keys') && <div className="veil" onPointerDown={() => set({ panel: null })} />}
      {panel === 'search' && <Search />}
      {panel === 'keys' && <Keys />}
      <div className={'note' + (note?.bad ? ' bad' : '')} role={note?.bad ? 'alert' : 'status'}>
        {note && (
          <div className="card">
            {note.text}
            {note.bad && (
              <button className="plain" onClick={() => set({ note: null })}>
                Close
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
