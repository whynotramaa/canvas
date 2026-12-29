import { useEffect, useState, type ReactNode } from 'react';
import { setPaper } from '../app/pages';
import { current, editor, run } from '../app/world';
import { cap } from '../commands';
import { WIDTHS } from '../editor/styling';
import {
  COLORS,
  css,
  fill,
  FONTS,
  fontsHere,
  fontStack,
  groupOf,
  GROUPS,
  stored,
  plain,
  weightOf,
  type FontGroup,
} from '../look';
import { use } from '../state';
import { SIZES } from '../text';
import { ENDS, FILLS, PATHS, SLOPS, STYLES, WIDE } from './glyphs';
import { Card, Row, Svg } from './parts';
import { hint } from './tips';

const PALES = COLORS.slice(1).map((c): [string, string] => [fill(c), cap(c)]);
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
            {...hint(text)}
            aria-pressed={hex === value}
            onClick={() => pick(hex)}
          >
            <i
              className={hex === 'transparent' ? 'nil' : ''}
              style={hex === 'transparent' ? undefined : { background: css(hex) }}
            />
          </button>
        ))}
        <label className={'back own' + (own ? ' on' : '')} {...hint('Your own colour')}>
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
export function PaperCard() {
  use(s => s.epoch);
  return (
    <Card name="Page background" cls="pop at-menu">
      <Backs name="Page" value={current().background} none={['#ffffff', 'White']} pick={c => run(() => setPaper(c))} />
    </Card>
  );
}
export function StyleCard() {
  const p = use(s => s.picked);
  if (!p) return null;
  const style = editor.style;
  return (
    <Card name={p.kind === 'line' ? 'Line style' : 'Shape style'} cls="pop">
      {p.fillable && <Backs value={p.back} none={['transparent', 'No fill']} pick={c => style.setBack(c)} />}
      {p.shaped && (
        <Row name="Pattern" list={FILLS} value={p.fill === 'none' ? null : p.fill} pick={v => style.setFill(v)} />
      )}
      {(p.shaped || p.kind === 'line' || p.arrows) && (
        <>
          <Row name="Style" list={STYLES} value={p.style} pick={v => style.setStyle(v)} />
          {p.slop !== null && <Row name="Sloppiness" list={SLOPS} value={p.slop} pick={v => style.setSlop(v)} />}
          {p.arrows && <Row name="Path" list={PATHS} value={p.path} pick={v => style.setPath(v)} />}
          {p.arrows && <Row name="Ends" list={ENDS} value={p.ends} pick={v => style.setEnds(v)} />}
          <Row
            name="Width"
            list={WIDE}
            value={WIDTHS.reduce((a, b) => (Math.abs(b - p.width) < Math.abs(a - p.width) ? b : a))}
            pick={v => style.setWidth(v)}
          />
        </>
      )}
    </Card>
  );
}
export function FontCard() {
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
              style={{ fontFamily: fontStack(f), fontWeight: weightOf(f) }}
              onClick={() => editor.style.setFont(f)}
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
          pick={v => editor.style.setSize(v)}
        />
      </div>
    </Card>
  );
}
