import { arrange, choose, openFile, order, output, saveFile, toFrame } from './app/board';
import { comment } from './app/comments';
import { versions } from './app/history';
import { back, erase, fit, redo, undo, zoomTo } from './app/navigate';
import { chosen, overview } from './app/overview';
import { newPage, removePage, step } from './app/pages';
import { flipTheme } from './app/theme';
import { editor } from './app/world';
import { copyHere, cycle, group, reshape, selectAll, sprout } from './editor/arrange';
import { COLORS, fontsHere, type Color } from './look';
import { get, say, set, type Panel, type Tool } from './state';
export interface Shortcut {
  name: string;
  keys: string;
  section?: Section;
}
export interface Command extends Shortcut {
  run(e?: KeyboardEvent): unknown;
  when?: () => boolean;
  hide?: boolean;
  find?: string;
  also?: string;
}
type Section = 'Tools' | 'Colours' | 'Lines' | 'Text' | 'Edit' | 'Flowcharts' | 'Pages and view';
export const SECTIONS: Section[] = ['Tools', 'Colours', 'Lines', 'Text', 'Edit', 'Flowcharts', 'Pages and view'];
const page = () => get().mode === 'page',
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
  run: () => editor.pick(t),
  when: page,
});
export const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const fontCommand = (name: string, keys: string, group: 'Handwritten' | 'Sans' | 'Serif' | 'Mono'): Command => ({
  name,
  keys,
  section: 'Text',
  when: page,
  find: name + ' font',
  run: async () => {
    editor.style.cycleFont(group, await fontsHere());
    if (get().picked?.words) peek('font');
  },
});
export const COMMANDS: (Command | Shortcut)[] = [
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
    run: () => editor.style.setColor(c),
  })),
  {
    name: 'Fill on or off',
    keys: 'Alt I',
    section: 'Colours',
    when: page,
    run: () => {
      editor.style.toggleFill();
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
    run: () => editor.style.setStyle('pencil'),
  },
  {
    name: 'Pen',
    keys: 'Alt O',
    section: 'Lines',
    find: 'Pen line',
    when: page,
    run: () => editor.style.setStyle('pen'),
  },
  { name: 'Highlighter', keys: 'Alt M', section: 'Lines', when: page, run: () => editor.style.setStyle('marker') },
  {
    name: 'Dashed',
    keys: 'Alt -',
    section: 'Lines',
    find: 'Dashed line',
    when: page,
    run: () => editor.style.setStyle('dashed'),
  },
  {
    name: 'Sloppiness',
    keys: 'S',
    section: 'Lines',
    when: page,
    run: () => {
      editor.style.cycleSlop();
      if (get().picked?.slop != null) peek('style');
    },
  },
  {
    name: 'Next path',
    keys: 'Alt L',
    section: 'Lines',
    when: page,
    run: () => {
      editor.style.cyclePath();
      if (get().picked?.arrows) peek('style');
    },
  },
  {
    name: 'Next arrow end',
    keys: 'Alt .',
    section: 'Lines',
    when: page,
    run: () => {
      editor.style.cycleEnds();
      if (get().picked?.arrows) peek('style');
    },
  },
  { name: 'Thinner', keys: '[', section: 'Lines', when: page, run: () => editor.style.step(-1) },
  { name: 'Thicker', keys: ']', section: 'Lines', when: page, run: () => editor.style.step(1) },
  {
    name: 'Edit text',
    keys: 'Enter',
    section: 'Text',
    when: some,
    run: () => {
      const el = editor.scene.picked()[0];
      if (el) editor.text.write(el);
    },
  },
  fontCommand('Handwritten', 'Alt W', 'Handwritten'),
  fontCommand('Sans', 'Alt A', 'Sans'),
  fontCommand('Serif', 'Alt R', 'Serif'),
  fontCommand('Mono', 'Alt X', 'Mono'),
  { name: 'Smaller', keys: '[', section: 'Text' },
  { name: 'Larger', keys: ']', section: 'Text' },
  { name: 'Undo', keys: 'Ctrl Z', section: 'Edit', run: () => undo() },
  { name: 'Redo', keys: 'Ctrl Y', section: 'Edit', run: () => redo() },
  { name: 'Copy', keys: 'Ctrl C', section: 'Edit' },
  { name: 'Paste', keys: 'Ctrl V', section: 'Edit' },
  { name: 'Duplicate', keys: 'Ctrl D', section: 'Edit', when: some, run: () => copyHere(editor, 20, 20) },
  { name: 'Copy by dragging', keys: 'Alt Drag', section: 'Edit' },
  {
    name: 'Copy style',
    keys: 'Ctrl Alt C',
    section: 'Edit',
    when: some,
    run: () => {
      if (editor.style.copyStyle()) say('Style copied.');
    },
  },
  {
    name: 'Paste style',
    keys: 'Ctrl Alt V',
    section: 'Edit',
    when: some,
    run: () => {
      if (!editor.style.pasteStyle()) say('Copy a style first.');
    },
  },
  { name: 'Group or ungroup', keys: 'Ctrl G', section: 'Edit', when: some, run: () => group(editor) },
  {
    name: 'Select all',
    keys: 'Ctrl A',
    section: 'Edit',
    run: () => {
      if (page()) selectAll(editor);
      else if (wall()) editor.scene.select(editor.scene.order);
    },
  },
  { name: 'Delete', keys: 'Delete', section: 'Edit', when: () => some() || wall(), run: () => erase() },
  { name: 'Next shape', keys: 'Tab', section: 'Flowcharts', when: page, run: () => cycle(editor, 1) },
  {
    name: 'Add a joined shape',
    keys: 'Ctrl Arrow',
    section: 'Flowcharts',
    when: some,
    run: () => sprout(editor, 1, 0),
  },
  { name: 'Add several', keys: 'Ctrl Arrow Arrow', section: 'Flowcharts' },
  { name: 'Go to a joined shape', keys: 'Alt Arrow', section: 'Flowcharts' },
  {
    name: 'Change shape',
    keys: 'C',
    section: 'Flowcharts',
    find: 'Change shape to diamond ellipse rectangle',
    when: () => page() && !!get().picked?.shaped,
    run: () => reshape(editor),
  },
  { name: 'Resize', keys: 'Ctrl Shift Arrow', section: 'Edit' },
  { name: 'Line up several', keys: 'Ctrl Shift Arrow', section: 'Flowcharts' },
  { name: 'Tidy', keys: 'Alt Z', section: 'Flowcharts', when: () => page() || wall(), run: () => arrange() },
  { name: 'More', keys: 'Alt Y', section: 'Edit', when: some, run: () => toggle('more') },
  { name: 'All pages', keys: '`', section: 'Pages and view', run: () => overview() },
  { name: 'New page', keys: 'Alt N', section: 'Pages and view', run: () => newPage() },
  { name: 'Previous page', keys: 'Alt J', section: 'Pages and view', when: page, run: () => step(-1) },
  { name: 'Next page', keys: 'Alt K', section: 'Pages and view', when: page, run: () => step(1) },
  {
    name: 'Rename page',
    keys: 'F2',
    section: 'Pages and view',
    when: () => page() || wall(),
    run: () => {
      if (page() || chosen().length) set({ panel: 'rename' });
    },
  },
  {
    name: 'Tag page',
    keys: '#',
    section: 'Pages and view',
    when: () => page() || wall(),
    run: () => {
      if (page() || chosen().length) set({ panel: 'tags' });
    },
  },
  { name: 'Search', keys: 'Ctrl K', also: '/', section: 'Pages and view', run: () => toggle('search') },
  { name: 'Share', keys: 'Alt U', section: 'Pages and view', when: page, run: () => toggle('share') },
  { name: 'Comment', keys: 'Alt C', section: 'Pages and view', when: page, run: () => comment() },
  {
    name: 'Light or dark',
    keys: 'Alt T',
    section: 'Pages and view',
    find: 'Light or dark mode theme',
    run: () => flipTheme(),
  },
  { name: 'Menu', keys: 'Alt Q', section: 'Pages and view', run: () => toggle('menu') },
  { name: 'Zoom in', keys: '+', section: 'Pages and view', run: () => editor.view.zoom(1.25) },
  { name: 'Zoom out', keys: '-', section: 'Pages and view', run: () => editor.view.zoom(0.8) },
  { name: 'Back to content', keys: '', when: () => page() && get().away, run: () => fit() },
  { name: 'Fit page', keys: 'Shift 0', section: 'Pages and view', run: () => fit() },
  { name: 'Actual size', keys: 'Shift 9', section: 'Pages and view', run: () => zoomTo(1) },
  { name: 'Close or stop', keys: 'Esc', section: 'Pages and view', hide: true, run: () => back() },
  { name: 'All shortcuts', keys: '?', section: 'Pages and view', run: () => toggle('keys') },
  {
    name: 'Open file',
    keys: '',
    find: 'Open file import excalidraw',
    run: () => choose('.excalidraw,.json', f => f[0] && openFile(f[0])),
  },
  { name: 'Save file', keys: '', find: 'Save file download excalidraw', when: page, run: () => saveFile() },
  { name: 'Export PNG', keys: '', when: page, run: () => output('png') },
  { name: 'Export SVG', keys: '', when: page, run: () => output('svg') },
  { name: 'Version history', keys: '', when: page, run: () => versions() },
  { name: 'Put in a frame', keys: 'Alt G', section: 'Edit', when: some, run: () => toFrame() },
  { name: 'Bring to front', keys: 'Alt ]', section: 'Edit', when: some, run: () => order(true) },
  { name: 'Send to back', keys: 'Alt [', section: 'Edit', when: some, run: () => order(false) },
  { name: 'Delete this page', keys: '', when: page, run: () => removePage() },
];
export const runs = (c: Command | Shortcut): c is Command => 'run' in c;
export const byName = (name: string) => COMMANDS.find(c => c.name === name) as Command;
const mac = /Mac|iP(hone|ad|od)/.test(navigator.platform);
export const label = (keys: string) =>
  mac ? keys.replace('Ctrl', '⌘').replace('Alt', '⌥').replace('Shift', '⇧') : keys;
export const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
