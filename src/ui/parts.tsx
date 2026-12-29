import { useEffect, useRef, type KeyboardEvent as Key, type ReactNode } from 'react';
import { editor, run as guard } from '../app/world';
import { ARROWS, byName, label, type Command } from '../commands';
import { ICONS, type Icon } from '../icons';
import { get, set } from '../state';

export const Svg = ({ name }: { name: Icon }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);
export const fire = (name: string) => () => guard(() => byName(name).run());
export function Act({
  name,
  icon,
  cls = '',
  on,
  off,
  open,
}: {
  name: string;
  icon: Icon;
  cls?: string;
  on?: boolean;
  off?: boolean;
  open?: boolean;
}) {
  const c = byName(name);
  return (
    <button
      className={`b ${cls}${on ? ' on' : ''}${open ? ' open' : ''}`}
      disabled={off}
      aria-label={name}
      aria-pressed={on}
      aria-expanded={open}
      title={c.keys ? `${name} (${label(c.keys)})` : name}
      onClick={fire(name)}
    >
      <Svg name={icon} />
    </button>
  );
}
export const Sep = ({ cls = '' }) => <i className={'sep ' + cls} />;

function roam(e: Key<HTMLElement>) {
  const d = ARROWS[e.key];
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
export function Card({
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
    if (!get().quiet && !editor.text.writing)
      (
        box.querySelector<HTMLElement>('input:not([type=color]), [aria-pressed="true"], [aria-selected="true"]') ??
        box.querySelector('button')
      )?.focus({ preventScroll: true });
    return () => {
      if (!document.activeElement || document.activeElement === document.body || box.contains(document.activeElement))
        (back && back.isConnected && !back.closest('[data-panel]') ? back : editor.host).focus({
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
export function Row<T>({
  name,
  list,
  value,
  pick,
}: {
  name: string;
  list: [T, string, ReactNode][];
  value: T | null;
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
export const Item = ({
  name,
  run,
  text,
  danger,
}: {
  name?: string;
  run?: () => unknown;
  text?: string;
  danger?: boolean;
}) => {
  const c: Command | undefined = name ? byName(name) : undefined;
  return (
    <button
      className={'item' + (danger ? ' danger' : '')}
      onClick={() => {
        set({ panel: null });
        guard(() => (run ?? c!.run)());
      }}
    >
      <span>{text ?? name}</span>
    </button>
  );
};
export const Rule = () => <hr />;
