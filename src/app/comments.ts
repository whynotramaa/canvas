import type { Note, Pt } from '../types';
import { bounds } from '../geom';
import { create } from '../files';
import { get, set } from '../state';
import { editor, pointerSpot, renderer, scene, shown } from './world';
import { myName } from './share';

let draftPin: Pt | null = null;
export function comment() {
  const el = scene.picked()[0];
  draftPin = el ? [bounds(el)[2], bounds(el)[1]] : pointerSpot();
  set({ panel: 'comment', thread: null });
}
export const thread = (id: string) => scene.get(id);
export function reply(text: string) {
  const note: Note = { by: myName() || 'Guest', text: text.trim().slice(0, 4000), at: Date.now() },
    id = get().thread;
  if (!note.text) return;
  if (id && scene.get(id)) {
    scene.patch([id], el => ({ notes: [...(el.notes ?? []), note] }));
    set({ epoch: get().epoch + 1 });
    return;
  }
  const [x, y] = draftPin ?? editor.middle(),
    el = create('comment', { x, y, notes: [note], index: scene.nextIndex() });
  scene.update([el]);
  set({ thread: el.id, panel: 'comment' });
  renderer.touch();
}
export function resolve() {
  const id = get().thread;
  if (id) scene.patch([id], () => ({ isDeleted: true }));
  set({ thread: null, panel: null });
  renderer.touch();
}
export const pinSpot = (): Pt => {
  const el = get().thread ? scene.get(get().thread!) : null;
  return editor.view.screen(...(el ? ([el.x, el.y] as Pt) : (draftPin ?? editor.middle())));
};
export const cardSpot = () => {
  const el = shown.picked()[0];
  if (!el) return null;
  const [x, y] = editor.view.screen(el.x, el.y + el.height);
  return { x, y, w: el.width * editor.view.z };
};
