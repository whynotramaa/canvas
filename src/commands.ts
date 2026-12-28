import * as app from './app';
import { COLORS, fontsHere, type Color } from './look';
import { get, set, type Panel, type Tool } from './state';

export interface Command {
  name: string;
  keys: string;
  section?: Section;
  run(e?: KeyboardEvent): unknown;
  when?: () => boolean;
  hide?: boolean;
  find?: string;
  also?: string;
}
type Section = 'Tools' | 'Colours' | 'Lines' | 'Text' | 'Edit' | 'Pages and view';
export const SECTIONS: Section[] = ['Tools', 'Colours', 'Lines', 'Text', 'Edit', 'Pages and view'];
const ed = app.ed,
  page = () => get().mode === 'page',
  some = () => page() && !!get().picked,
  wall = () => get().mode === 'overview';
export const toggle = (panel: Panel) =>
  set({ panel: get().panel === panel ? null : panel, thread: null, quiet: false });
const peek = (panel: Panel) => {
  if (get().picked) set({ panel, quiet: true });
};
const tool = (name: string, keys: string, t: Tool, also?: string): Command => ({
  name,
  keys,
  also,
  section: 'Tools',
  run: () => ed().pick(t),
  when: page,
});
export const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const font = (name: string, keys: string, group: 'Handwritten' | 'Sans' | 'Serif' | 'Mono'): Command => ({
  name,
  keys,
  section: 'Text',
  when: page,
  find: name + ' font',
  run: async () => {
    ed().cycleFont(group, await fontsHere());
    if (get().picked?.words) peek('font');
  },
});
export const COMMANDS: Command[] = [
  tool('Select', 'V', 'select', '1'),
  tool('Rectangle', 'R', 'rectangle', '2'),
  tool('Diamond', 'D', 'diamond', '3'),
  tool('Ellipse', 'O', 'ellipse', '4'),
  tool('Arrow', 'A', 'arrow', '5'),
  tool('Line', 'L', 'line', '6'),
  tool('Pencil', 'P', 'pencil', '7'),
  tool('Text', 'T', 'text', '8'),
  tool('Image', 'I', 'image', '9'),
  tool('Eraser', 'E', 'eraser', '0'),
  tool('Hand', 'H', 'hand'),
  ...COLORS.map((c: Color, i): Command => ({
    name: cap(c),
    keys: `Shift ${i + 1}`,
    section: 'Colours',
    when: page,
    run: () => ed().setColor(c),
  })),
  {
    name: 'Fill on or off',
    keys: 'Alt I',
    section: 'Colours',
    when: page,
    run: () => {
      ed().toggleFill();
      if (get().picked?.fillable) peek('style');
    },
  },
  {
    name: 'Background',
    keys: 'B',
    section: 'Colours',
    find: 'Background fill colour',
    when: () => page() && !!get().picked?.fillable,
    run: () => toggle('style'),
  },
  { name: 'Page background', keys: '', find: 'Page background colour', when: page, run: () => set({ panel: 'paper' }) },
  {
    name: 'Pencil',
    keys: 'Alt P',
    section: 'Lines',
    find: 'Pencil line',
    when: page,
    run: () => ed().setStyle('pencil'),
  },
  { name: 'Pen', keys: 'Alt O', section: 'Lines', find: 'Pen line', when: page, run: () => ed().setStyle('pen') },
  { name: 'Highlighter', keys: 'Alt M', section: 'Lines', when: page, run: () => ed().setStyle('marker') },
  {
    name: 'Dashed',
    keys: 'Alt -',
    section: 'Lines',
    find: 'Dashed line',
    when: page,
    run: () => ed().setStyle('dashed'),
  },
  {
    name: 'Sloppiness',
    keys: 'S',
    section: 'Lines',
    when: page,
    run: () => {
      ed().cycleSlop();
      if (get().picked?.slop != null) peek('style');
    },
  },
  {
    name: 'Next path',
    keys: 'Alt L',
    section: 'Lines',
    when: page,
    run: () => {
      ed().cyclePath();
      if (get().picked?.arrows) peek('style');
    },
  },
  {
    name: 'Next arrow end',
    keys: 'Alt .',
    section: 'Lines',
    when: page,
    run: () => {
      ed().cycleEnds();
      if (get().picked?.arrows) peek('style');
    },
  },
  { name: 'Thinner', keys: '[', section: 'Lines', when: page, run: () => ed().step(-1) },
  { name: 'Thicker', keys: ']', section: 'Lines', when: page, run: () => ed().step(1) },
  {
    name: 'Edit text',
    keys: 'Enter',
    section: 'Text',
    when: some,
    run: () => {
      const el = ed().scene.picked()[0];
      if (el) ed().write(el);
    },
  },
  font('Handwritten', 'Alt W', 'Handwritten'),
  font('Sans', 'Alt A', 'Sans'),
  font('Serif', 'Alt R', 'Serif'),
  font('Mono', 'Alt X', 'Mono'),
  { name: 'Smaller', keys: '[', section: 'Text', hide: true, run() {} },
  { name: 'Larger', keys: ']', section: 'Text', hide: true, run() {} },
  { name: 'Undo', keys: 'Ctrl Z', section: 'Edit', run: () => app.undo() },
  { name: 'Redo', keys: 'Ctrl Y', section: 'Edit', run: () => app.redo() },
  { name: 'Copy', keys: 'Ctrl C', section: 'Edit', hide: true, run() {} },
  { name: 'Paste', keys: 'Ctrl V', section: 'Edit', hide: true, run() {} },
  { name: 'Duplicate', keys: 'Ctrl D', section: 'Edit', when: some, run: () => ed().copyHere(20, 20) },
  { name: 'Group or ungroup', keys: 'Ctrl G', section: 'Edit', when: some, run: () => ed().group() },
  {
    name: 'Select all',
    keys: 'Ctrl A',
    section: 'Edit',
    run: () => {
      if (page()) ed().all();
      else if (wall()) ed().scene.select(ed().scene.order);
    },
  },
  { name: 'Delete', keys: 'Delete', section: 'Edit', when: () => some() || wall(), run: () => app.erase() },
  { name: 'Next shape', keys: 'Tab', section: 'Edit', when: page, run: () => ed().cycle(1) },
  { name: 'Add a joined shape', keys: 'Ctrl Arrow', section: 'Edit', when: some, run: () => ed().sprout(1, 0) },
  { name: 'Resize', keys: 'Ctrl Shift Arrow', section: 'Edit', hide: true, run() {} },
  { name: 'Tidy', keys: 'Alt Z', section: 'Edit', when: () => page() || wall(), run: () => app.arrange() },
  { name: 'More', keys: 'Alt Y', section: 'Edit', when: some, run: () => toggle('more') },
  { name: 'All pages', keys: '`', section: 'Pages and view', run: () => app.overview() },
  { name: 'New page', keys: 'Alt N', section: 'Pages and view', run: () => app.newPage() },
  { name: 'Previous page', keys: 'Alt J', section: 'Pages and view', when: page, run: () => app.step(-1) },
  { name: 'Next page', keys: 'Alt K', section: 'Pages and view', when: page, run: () => app.step(1) },
  {
    name: 'Rename page',
    keys: 'F2',
    section: 'Pages and view',
    when: () => page() || wall(),
    run: () => {
      if (page() || app.chosen().length) set({ panel: 'rename' });
    },
  },
  {
    name: 'Tag page',
    keys: '#',
    section: 'Pages and view',
    when: () => page() || wall(),
    run: () => {
      if (page() || app.chosen().length) set({ panel: 'tags' });
    },
  },
  { name: 'Search', keys: 'Ctrl K', also: '/', section: 'Pages and view', hide: false, run: () => toggle('search') },
  { name: 'Share', keys: 'Alt U', section: 'Pages and view', when: page, run: () => toggle('share') },
  { name: 'Comment', keys: 'Alt C', section: 'Pages and view', when: page, run: () => app.comment() },
  {
    name: 'Light or dark',
    keys: 'Alt T',
    section: 'Pages and view',
    find: 'Light or dark mode theme',
    run: () => app.flipTheme(),
  },
  { name: 'Menu', keys: 'Alt Q', section: 'Pages and view', run: () => toggle('menu') },
  { name: 'Zoom in', keys: '+', section: 'Pages and view', run: () => ed().view.zoom(1.25) },
  { name: 'Zoom out', keys: '-', section: 'Pages and view', run: () => ed().view.zoom(0.8) },
  { name: 'Back to content', keys: '', when: () => page() && get().away, run: () => app.fit() },
  { name: 'Fit page', keys: 'Shift 0', section: 'Pages and view', run: () => app.fit() },
  { name: 'Actual size', keys: 'Shift 9', section: 'Pages and view', run: () => app.zoomTo(1) },
  { name: 'Close or stop', keys: 'Esc', section: 'Pages and view', hide: true, run: () => app.back() },
  { name: 'All shortcuts', keys: '?', section: 'Pages and view', run: () => toggle('keys') },
  {
    name: 'Open file',
    keys: '',
    find: 'Open file import excalidraw',
    run: () => app.choose('.excalidraw,.json', f => f[0] && app.openFile(f[0])),
  },
  { name: 'Save file', keys: '', find: 'Save file download excalidraw', when: page, run: () => app.saveFile() },
  { name: 'Export PNG', keys: '', when: page, run: () => app.output('png') },
  { name: 'Export SVG', keys: '', when: page, run: () => app.output('svg') },
  { name: 'Version history', keys: '', when: page, run: () => app.versions() },
  { name: 'Put in a frame', keys: 'Alt G', section: 'Edit', when: some, run: () => app.toFrame() },
  { name: 'Bring to front', keys: 'Alt ]', section: 'Edit', when: some, run: () => app.order(true) },
  { name: 'Send to back', keys: 'Alt [', section: 'Edit', when: some, run: () => app.order(false) },
  { name: 'Delete this page', keys: '', when: page, run: () => app.removePage() },
];
export const byName = (name: string) => COMMANDS.find(c => c.name === name)!;
const mac = /Mac|iP(hone|ad|od)/.test(navigator.platform);
export const label = (keys: string) =>
  mac ? keys.replace('Ctrl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧') : keys;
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
  if (!c.keys || (c.hide && c.name !== 'Close or stop') || c.keys.endsWith('Arrow')) continue;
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
    app.run(() => c.run(e));
  return true;
};
export const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
export function listen() {
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented) return;
    if (e.key === 'Alt') {
      e.preventDefault();
      return;
    }
    const target = e.target as HTMLElement,
      typing = target.matches?.('input, textarea'),
      ctrl = e.ctrlKey || e.metaKey,
      mods = [ctrl && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean).join(' ');
    if (e.getModifierState?.('AltGraph')) {
      if (typing) return;
    }
    if (typing && !ctrl && !e.altKey) {
      if (e.key === 'Escape') {
        e.preventDefault();
        app.run(() => app.back());
      }
      return;
    }
    if (typing && ctrl && e.code !== 'KeyK') return;
    const inPanel = !!target.closest?.('[data-panel]');
    if (ctrl && e.code === 'KeyK' && !e.shiftKey && !e.altKey) {
      ed().finish();
      go(byName('Search'), e);
      return;
    }
    if (inPanel && !ctrl && !e.altKey && e.key !== 'Escape') return;
    if (target !== ed().host && target !== document.body && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab'))
      return;
    if (!ctrl && !e.altKey) {
      const named = {
        '?': 'All shortcuts',
        '/': 'Search',
        '+': 'Zoom in',
        '=': 'Zoom in',
        '#': wall() ? 'Tag page' : '',
      }[e.key];
      if (named && go(byName(named), e)) return;
    }
    const arrow = ARROWS[e.key];
    if (arrow) {
      if (e.altKey) return;
      e.preventDefault();
      if (!page()) {
        if (get().mode !== 'preview') app.walk(...arrow);
      } else if (ctrl && e.shiftKey) ed().stretch(...arrow);
      else if (ctrl) ed().sprout(...arrow);
      else if (get().picked) ed().nudge(arrow[0] * (e.shiftKey ? 5 : 1), arrow[1] * (e.shiftKey ? 5 : 1));
      else ed().view.pan(arrow[0] * 60, arrow[1] * 60);
      return;
    }
    if (e.code === 'Space' && !mods) {
      e.preventDefault();
      ed().hold(true);
      return;
    }
    if (e.key === 'Enter' && !mods && get().mode !== 'page') {
      e.preventDefault();
      const el = ed().scene.picked()[0];
      if (get().mode === 'preview') app.run(app.restore);
      else if (el) app.enter(el);
      return;
    }
    if (e.key === 'Backspace') {
      go(byName('Delete'), e);
      return;
    }
    if (e.code === 'Tab' && !ctrl && !e.altKey) {
      if (e.shiftKey && !get().picked) return;
      if (page() && ed().cycle(e.shiftKey ? -1 : 1)) e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && !mods && page() && ed().insert()) {
      e.preventDefault();
      return;
    }
    if (ctrl && e.shiftKey && e.code === 'KeyZ') {
      go(byName('Redo'), e);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!inPanel) ed().host.focus({ preventScroll: true });
      app.run(() => app.back());
      return;
    }
    const c = table.get((mods ? mods + ' ' : '') + e.code);
    if (c) go(c, e);
  });
  window.addEventListener('keyup', e => {
    if (e.key === 'Alt') e.preventDefault();
    if (e.code === 'Space') ed().hold(false);
  });
  window.addEventListener('blur', () => ed().hold(false));
}
