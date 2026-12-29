import type { El } from '../types';
import type { Page } from '../store';
import * as store from '../store';
import { get, say, set } from '../state';
import { editor, pages, renderer, run, scene, view, pageId } from './world';

export const pageWords = (els: El[]) =>
  els
    .flatMap(el => (el.type === 'text' ? [(el.originalText ?? el.text ?? '').replace(/\s+/g, ' ')] : []))
    .join('\n')
    .slice(0, 40000);
let unsaved = new Map<string, El>(),
  timer: ReturnType<typeof setTimeout> | undefined,
  saving: Promise<void> = Promise.resolve(),
  metaDirty = false,
  lastSaved: El[] = [];
const versioned = new Map<string, number>();
export function queue(els: El[]) {
  for (const el of els) unsaved.set(el.id, el);
  metaDirty = true;
  clearTimeout(timer);
  timer = setTimeout(save, 300);
}
const save = () => {
  if (editor.busy) timer = setTimeout(save, 300);
  else void flush();
};
export function flush(): Promise<void> {
  clearTimeout(timer);
  if (!unsaved.size && !metaDirty) return saving;
  const batch = unsaved,
    page = pages.get(pageId);
  unsaved = new Map();
  metaDirty = false;
  if (!page) return saving;
  if (batch.size) page.edited = Date.now();
  if ([...batch.values()].some(el => el.type === 'text')) page.words = pageWords(scene.list());
  if (get().mode === 'page') page.view = [view.x, view.y, view.z];
  const els = [...batch.values()],
    snap = batch.size > 0 && Date.now() - (versioned.get(page.id) ?? 0) > 6e5;
  saving = saving.then(async () => {
    try {
      if (els.length) await store.saveElements(page.id, els);
      await store.savePage(page);
      if (get().note?.bad && get().note!.text.startsWith('Could not save')) set({ note: null });
    } catch {
      if (page.id === pageId) for (const el of els) if (!unsaved.has(el.id)) unsaved.set(el.id, el);
      metaDirty = true;
      say('Could not save. This browser may be out of space. Use Save file in the menu to keep your work.', true);
      timer = setTimeout(() => void flush(), 5000);
    }
  });
  if (snap && lastSaved.length) {
    const kept = lastSaved;
    versioned.set(page.id, Date.now());
    idle(() => keepVersion(page, kept));
  }
  if (batch.size) lastSaved = scene.list();
  return saving;
}
export const idle = (f: () => unknown) =>
  'requestIdleCallback' in window
    ? requestIdleCallback(() => run(f), { timeout: 4000 })
    : setTimeout(() => run(f), 200);
export async function keepVersion(page: Page, elements: El[]) {
  if (!elements.length) return;
  const at = Date.now();
  versioned.set(page.id, at);
  await store.saveVersion({ id: `${page.id}:${at}`, page: page.id, at, elements, background: page.background });
}
export const loaded = () => {
  lastSaved = scene.list();
};
export const forgetUnsaved = (els: El[]) => {
  for (const el of els) unsaved.delete(el.id);
};
export const hasUnsaved = () => unsaved.size > 0;
let viewTimer: ReturnType<typeof setTimeout> | undefined;
export function queueView() {
  metaDirty = true;
  clearTimeout(viewTimer);
  viewTimer = setTimeout(() => {
    if (!editor.busy) void flush();
  }, 1500);
}
export function trackVersions(id: string, empty: boolean) {
  if (versioned.has(id)) return;
  versioned.set(id, Date.now());
  void store
    .versionTimes(id)
    .then(t => versioned.set(id, t.length ? Math.max(...t) : empty ? 0 : Date.now()))
    .catch(() => {});
}
export async function savePageChange(page: Page) {
  await store.savePage(page);
  if (get().mode === 'overview') renderer.refresh();
  const renamed = get().mode === 'page' && page.id === pageId;
  set({ epoch: get().epoch + 1, ...(renamed && { name: page.name }) });
}
