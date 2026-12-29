import type { El } from '../types';
import { get, say, set } from '../state';
import { remove, reveal } from '../editor/arrange';
import { editor, fitted, renderer, scene, wall, pageId, shown } from './world';
import { openPage } from './pages';
import { leave, showTag } from './overview';
import { versions } from './history';

export async function back() {
  const { panel, mode, thread, tag } = get();
  if (panel || thread) {
    set({ panel: null, thread: null });
    renderer.touch();
    return;
  }
  if (editor.busy) {
    editor.stop();
    return;
  }
  if (get().note?.bad) {
    set({ note: null });
    return;
  }
  if (mode === 'preview') {
    set({ mode: 'page' });
    await versions();
    return;
  }
  if (mode === 'history') {
    await openPage(pageId);
    return;
  }
  if (mode === 'overview') {
    if (tag) showTag(null);
    else await leave();
    return;
  }
  if (editor.tool !== 'select') {
    editor.pick('select');
    return;
  }
  scene.select([]);
  editor.inGroup = null;
}
export function walk(dx: number, dy: number) {
  const list = shown.list(),
    at = shown.picked()[0];
  if (!at) {
    if (list[0]) shown.select([list[0].id]);
    return;
  }
  let best: El | null = null,
    least = Infinity;
  for (const el of list) {
    const x = el.x - at.x,
      y = el.y - at.y,
      along = x * dx + y * dy,
      across = Math.abs(x * dy) + Math.abs(y * dx);
    if (el.id !== at.id && along > 20 && along + across * 2 < least) {
      least = along + across * 2;
      best = el;
    }
  }
  if (best) {
    shown.select([best.id]);
    reveal(editor, [best]);
  }
}
export function zoomTo(z: number) {
  const camera = editor.view;
  camera.zoom(z / camera.z);
}
export const fit = () => editor.view.glide(fitted(shown, editor.view, shown === scene ? 2 : 1));
export function undo() {
  if (get().mode === 'page' || get().mode === 'overview') {
    editor.stop();
    shown.undo();
  }
}
export function redo() {
  if (get().mode === 'page' || get().mode === 'overview') shown.redo();
}
export function erase() {
  if (get().mode === 'overview') {
    const n = shown.selected.size;
    if (shown === wall) wall.patch(wall.selected, () => ({ isDeleted: true }));
    if (n)
      say(
        n > 1
          ? `Deleted ${n} pages. Press Ctrl Z to bring them back.`
          : 'Deleted the page. Press Ctrl Z to bring it back.',
      );
  } else if (get().mode === 'page') remove(editor);
}
