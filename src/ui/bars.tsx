import type { Icon } from '../icons';
import { cap, label, toggle } from '../commands';
import { editor } from '../app/world';
import { COLORS, type Color } from '../look';
import { use, type Panel, type Picked, type Tool } from '../state';
import { bend, drawn, Glyph, STYLES, tip } from './glyphs';
import { Act, fire, Sep, Svg } from './parts';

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
export function Toolbar() {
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
function Colours({ color }: { color: Color | null }) {
  return (
    <div className="cols" role="group" aria-label="Colour">
      {COLORS.map((c, i) => (
        <button
          key={c}
          className={'c' + (c === color ? ' on' : '')}
          aria-pressed={c === color}
          aria-label={c}
          title={`${cap(c)} (${label('Shift')} ${i + 1})`}
          onClick={() => editor.style.setColor(c)}
        >
          <i style={{ background: `var(--d-${c})` }} />
        </button>
      ))}
    </div>
  );
}
function PanelButton(props: { open: boolean; panel: Panel; name: string; title: string; icon: Icon }) {
  return (
    <button
      className={'b' + (props.open ? ' open' : '')}
      aria-label={props.name}
      title={props.title}
      aria-expanded={props.open}
      onClick={() => toggle(props.panel)}
    >
      <Svg name={props.icon} />
    </button>
  );
}

function LineButton({ p, open }: { p: Picked; open: boolean }) {
  return (
    <button
      className={'b lab' + (open ? ' open' : '')}
      aria-expanded={open}
      aria-label="Line style"
      title={`Line style (${label('Alt L')})`}
      onClick={() => toggle('style')}
    >
      {p.arrows ? (
        <Glyph>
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
        </Glyph>
      ) : (
        STYLES.find(s => s[0] === p.style)![2]
      )}
    </button>
  );
}

export function Selection() {
  const p = use(s => s.picked),
    panel = use(s => s.panel);
  if (!p) return null;
  return (
    <div className="card tray props" role="toolbar" aria-label="Selection">
      {p.kind !== 'image' && (
        <>
          <Colours color={p.color} />
          <Sep />
        </>
      )}
      {p.kind === 'line' && <LineButton p={p} open={panel === 'style'} />}
      {p.fillable && p.kind !== 'line' && (
        <PanelButton
          panel="style"
          open={panel === 'style'}
          name="Background and line"
          title="Background and line (B)"
          icon="fill"
        />
      )}
      {(p.kind === 'text' || (p.kind === 'shape' && p.words)) && (
        <PanelButton panel="font" open={panel === 'font'} name="Font" title={`Font (${label('Alt W')})`} icon="font" />
      )}
      {(p.kind !== 'image' || p.fillable) && <Sep />}
      <PanelButton panel="more" open={panel === 'more'} name="More" title={`More (${label('Alt Y')})`} icon="more" />
    </div>
  );
}

export function Zoom() {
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
export function Undo({ cls }: { cls: string }) {
  const undo = use(s => s.undo),
    redo = use(s => s.redo);
  return (
    <div className={cls}>
      <Act name="Undo" icon="undo" off={!undo} />
      <Act name="Redo" icon="redo" off={!redo} />
    </div>
  );
}
