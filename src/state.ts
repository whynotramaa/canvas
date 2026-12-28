import { useSyncExternalStore } from 'react';
import type { Color, Path, Style, Slop } from './look';

export type Tool =
  'select' | 'hand' | 'rectangle' | 'diamond' | 'ellipse' | 'arrow' | 'line' | 'pencil' | 'text' | 'image' | 'eraser';
export type Mode = 'page' | 'overview' | 'history' | 'preview';
export type Panel =
  'menu' | 'style' | 'font' | 'more' | 'tools' | 'search' | 'keys' | 'share' | 'tags' | 'rename' | 'comment' | 'paper';
export type Ends = 'none' | 'arrow' | 'both';
export interface Picked {
  kind: 'line' | 'shape' | 'text' | 'image';
  count: number;
  color: Color | null;
  fill: 'none' | 'solid' | 'hatch';
  style: Style;
  path: Path;
  ends: Ends;
  width: number;
  font: string;
  size: number;
  words: boolean;
  back: string;
  fillable: boolean;
  shaped: boolean;
  slop: Slop | null;
  grouped: boolean;
  arrows: boolean;
}
export interface State {
  mode: Mode;
  tool: Tool;
  panel: Panel | null;
  zoom: number;
  undo: boolean;
  redo: boolean;
  name: string;
  picked: Picked | null;
  note: { text: string; bad?: boolean } | null;
  shared: 'off' | 'joining' | 'on' | 'lost';
  people: number;
  tag: string | null;
  empty: boolean;
  away: boolean;
  epoch: number;
  thread: string | null;
  quiet: boolean;
  dark: boolean;
}
let state: State = {
  mode: 'page',
  tool: 'select',
  panel: null,
  zoom: 1,
  undo: false,
  redo: false,
  name: '',
  picked: null,
  note: null,
  shared: 'off',
  people: 0,
  tag: null,
  empty: false,
  away: false,
  epoch: 0,
  thread: null,
  quiet: false,
  dark: false,
};
const hear = new Set<() => void>();
export const get = () => state;
export function set(patch: Partial<State>) {
  let same = true;
  for (const k in patch)
    if (!Object.is(patch[k as keyof State], state[k as keyof State])) {
      same = false;
      break;
    }
  if (same) return;
  state = { ...state, ...patch };
  for (const f of hear) f();
}
const listen = (f: () => void) => {
  hear.add(f);
  return () => {
    hear.delete(f);
  };
};
export const use = <T>(pick: (s: State) => T): T => useSyncExternalStore(listen, () => pick(state));
let timer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, bad = false) {
  clearTimeout(timer);
  set({ note: { text, bad } });
  if (!bad) timer = setTimeout(() => set({ note: null }), 3500);
}
