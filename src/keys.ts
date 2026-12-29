import { restore } from './app/history';
import { back, walk } from './app/navigate';
import { enter } from './app/overview';
import { editor, run } from './app/world';
import { align, branch, cycle, endBranch, hop, insert, nudge, stretch } from './editor/arrange';
import { ARROWS, byName, COMMANDS, runs, type Command } from './commands';
import { get } from './state';

const page = () => get().mode === 'page';
const CODES: Record<string, string> = {
  '-': 'Minus',
  '.': 'Period',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '`': 'Backquote',
  Enter: 'Enter',
  Tab: 'Tab',
  Delete: 'Delete',
  Esc: 'Escape',
  F2: 'F2',
};
const table = new Map<string, Command>();
for (const c of COMMANDS) {
  if (!runs(c) || !c.keys || (c.hide && c.name !== 'Close or stop') || c.keys.endsWith('Arrow')) continue;
  const parts = c.keys.split(' '),
    key = parts.pop()!;
  if ('+/?#'.includes(key)) continue;
  table.set([...parts, CODES[key] ?? (/\d/.test(key) ? 'Digit' + key : 'Key' + key)].join(' '), c);
  if (/^\d$/.test(c.also ?? '')) table.set('Digit' + c.also, c);
}
const go = (c: Command, e: KeyboardEvent) => {
  if (c.when && !c.when()) return false;
  e.preventDefault();
  if (
    !e.repeat ||
    ['Undo', 'Redo', 'Zoom in', 'Zoom out', 'Next shape', 'Thinner', 'Thicker', 'Duplicate'].includes(c.name)
  )
    run(() => c.run(e));
  return true;
};
function arrowKey(e: KeyboardEvent, [dx, dy]: [number, number], ctrl: boolean) {
  if (e.altKey) {
    if (ctrl || !page() || !get().picked || (e.target as HTMLElement).matches?.('input, textarea')) return;
    e.preventDefault();
    hop(editor, dx, dy);
    return;
  }
  e.preventDefault();
  const far = e.shiftKey ? 5 : 1;
  if (!page()) {
    if (get().mode !== 'preview') walk(dx, dy);
  } else if (ctrl && e.shiftKey) {
    if (!align(editor, dx, dy)) stretch(editor, dx, dy);
  } else if (ctrl) {
    if (!e.repeat) branch(editor, dx, dy);
  } else if (get().picked) nudge(editor, dx * far, dy * far);
  else editor.view.pan(dx * 60, dy * 60);
}
function enterOverview(e: KeyboardEvent) {
  e.preventDefault();
  const el = editor.scene.picked()[0];
  if (get().mode === 'preview') run(restore);
  else if (el) enter(el);
}
function symbol(e: KeyboardEvent) {
  const named = {
    '?': 'All shortcuts',
    '/': 'Search',
    '+': 'Zoom in',
    '=': 'Zoom in',
    '#': get().mode === 'overview' ? 'Tag page' : '',
  }[e.key];
  return !!named && go(byName(named), e);
}
function typingKey(e: KeyboardEvent, ctrl: boolean) {
  if (!ctrl && !e.altKey) {
    if (e.key === 'Escape') {
      e.preventDefault();
      run(() => back());
    }
    return true;
  }
  return ctrl && e.code !== 'KeyK';
}
function passes(e: KeyboardEvent, target: HTMLElement, ctrl: boolean) {
  if (e.isComposing || e.defaultPrevented) return false;
  if (e.key === 'Alt') {
    e.preventDefault();
    return false;
  }
  const typing = target.matches?.('input, textarea');
  if (typing && e.getModifierState?.('AltGraph')) return false;
  if (typing && typingKey(e, ctrl)) return false;
  if (ctrl && e.code === 'KeyK' && !e.shiftKey && !e.altKey) {
    editor.text.finish();
    go(byName('Search'), e);
    return false;
  }
  if (!!target.closest?.('[data-panel]') && !ctrl && !e.altKey && e.key !== 'Escape') return false;
  const onPage = target === editor.host || target === document.body;
  return onPage || !(e.key === 'Enter' || e.key === ' ' || e.key === 'Tab');
}
function keydown(e: KeyboardEvent) {
  if (!ARROWS[e.key] && !['Control', 'Meta'].includes(e.key)) endBranch(editor);
  const target = e.target as HTMLElement,
    ctrl = e.ctrlKey || e.metaKey,
    mods = [ctrl && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean).join(' ');
  if (!passes(e, target, ctrl)) return;
  if (!ctrl && !e.altKey && symbol(e)) return;
  const arrow = ARROWS[e.key];
  if (arrow) return arrowKey(e, arrow, ctrl);
  if (e.code === 'Space' && !mods) {
    e.preventDefault();
    editor.hold(true);
    return;
  }
  if (e.key === 'Enter' && !mods && !page()) return enterOverview(e);
  if (e.key === 'Backspace') {
    go(byName('Delete'), e);
    return;
  }
  if (e.code === 'Tab' && !ctrl && !e.altKey) {
    if (e.shiftKey && !get().picked) return;
    if (page() && cycle(editor, e.shiftKey ? -1 : 1)) e.preventDefault();
    return;
  }
  if (e.key === 'Enter' && !mods && page() && insert(editor)) {
    e.preventDefault();
    return;
  }
  if (ctrl && e.shiftKey && e.code === 'KeyZ') {
    go(byName('Redo'), e);
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    if (!target.closest?.('[data-panel]')) editor.host.focus({ preventScroll: true });
    run(() => back());
    return;
  }
  const c = table.get((mods ? mods + ' ' : '') + e.code);
  if (c) go(c, e);
}
export function listen() {
  window.addEventListener('keydown', keydown);
  window.addEventListener('keyup', e => {
    if (e.key === 'Alt') e.preventDefault();
    if (e.key === 'Control' || e.key === 'Meta') endBranch(editor);
    if (e.code === 'Space') editor.hold(false);
  });
  window.addEventListener('blur', () => {
    editor.hold(false);
    endBranch(editor);
  });
  window.addEventListener('pointerdown', () => endBranch(editor), true);
}
