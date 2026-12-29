import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { label } from '../commands';

const WAIT = 500,
  WARM = 400;
export const hint = (name: string, keys = '') => ({ 'data-tip': name, 'data-keys': label(keys) });

export function Tips() {
  const [on, setOn] = useState<HTMLElement | null>(null),
    box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let over: HTMLElement | null = null,
      timer: ReturnType<typeof setTimeout> | undefined,
      open = false,
      closed = -Infinity;
    const close = () => {
      clearTimeout(timer);
      if (open) closed = performance.now();
      open = false;
      setOn(null);
    };
    const enter = (target: EventTarget | null) => {
      const el = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
      if (el === over) return;
      close();
      over = el;
      if (!el) return;
      const show = () => {
        if (!el.isConnected) return;
        open = true;
        setOn(el);
      };
      if (performance.now() - closed < WARM) show();
      else timer = setTimeout(show, WAIT);
    };
    const stop = new AbortController(),
      listen = { signal: stop.signal, capture: true, passive: true };
    document.addEventListener('pointerover', e => e.pointerType !== 'touch' && enter(e.target), listen);
    document.documentElement.addEventListener('pointerleave', e => e.target === e.currentTarget && enter(null), listen);
    document.addEventListener(
      'focusin',
      e => enter((e.target as Element).matches(':focus-visible') ? e.target : null),
      listen,
    );
    for (const name of ['pointerdown', 'keydown', 'wheel'] as const) document.addEventListener(name, close, listen);
    window.addEventListener('blur', close, { signal: stop.signal });
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!on || !el) return;
    const r = on.getBoundingClientRect(),
      { offsetWidth: w, offsetHeight: h } = el,
      x = r.left + r.width / 2 - w / 2;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
    el.style.top = (r.top + r.height / 2 < innerHeight / 2 ? r.bottom + 8 : r.top - h - 8) + 'px';
    on.setAttribute('aria-describedby', 'tip');
    return () => on.removeAttribute('aria-describedby');
  }, [on]);
  if (!on) return null;
  const { tip, keys } = on.dataset;
  return (
    <div ref={box} id="tip" className="card tip" role="tooltip">
      {tip}
      {keys && (
        <span className="kk">
          {keys.split(' ').map(k => (
            <kbd key={k}>{k}</kbd>
          ))}
        </span>
      )}
    </div>
  );
}
