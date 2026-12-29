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
let unsaved = new Map<string, Map<string, El>>(),
  timer: ReturnType<typeof setTimeout> | undefined,
  saving: Promise<void> = Promise.resolve(),
  lastSaved: El[] = [];
const versioned = new Map<string, number>(),
  failed = new Set<string>();
const batchOf = (page: string) => {
  let batch = unsaved.get(page);
  if (!batch) unsaved.set(page, (batch = new Map()));
  return batch;
};
export function queue(els: El[]) {
  const batch = batchOf(pageId);
  for (const el of els) batch.set(el.id, el);
  clearTimeout(timer);
  timer = setTimeout(save, 300);
}
const save = () => {
  if (editor.busy) timer = setTimeout(save, 300);
  else void flush();
};
export function flush(): Promise<void> {
  clearTimeout(timer);
  const batches = unsaved;
  unsaved = new Map();
  for (const [id, batch] of batches) {
    const page = pages.get(id);
    if (page) write(page, [...batch.values()]);
  }
  return saving;
}
function write(page: Page, els: El[]) {
  const open = page.id === pageId;
  if (open && els.length) page.edited = Date.now();
  if (open && els.some(el => el.type === 'text')) page.words = pageWords(scene.list());
  if (open && get().mode === 'page') page.view = [view.x, view.y, view.z];
  const snap = open && els.length > 0 && Date.now() - (versioned.get(page.id) ?? 0) > 6e5;
  saving = saving.then(() => put(page, els));
  if (snap && lastSaved.length) {
    const kept = lastSaved;
    versioned.set(page.id, Date.now());
    idle(() => keepVersion(page, kept));
  }
  if (open && els.length) lastSaved = scene.list();
}
async function put(page: Page, els: El[]) {
  try {
    if (els.length) await store.saveElements(page.id, els);
    await store.savePage(page);
    failed.delete(page.id);
    if (!failed.size && get().note?.bad && get().note!.text.startsWith('Could not save')) set({ note: null });
  } catch {
    failed.add(page.id);
    const batch = batchOf(page.id);
    for (const el of els) if (!batch.has(el.id)) batch.set(el.id, el);
    say('Could not save. This browser may be out of space. Use Save file in the menu to keep your work.', true);
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 5000);
  }
}
export const unsavedOn = (page: string) => [...(unsaved.get(page)?.values() ?? [])];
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
  for (const el of els) unsaved.get(pageId)?.delete(el.id);
};
export const hasUnsaved = () => !!unsaved.get(pageId)?.size;
let viewTimer: ReturnType<typeof setTimeout> | undefined;
export function queueView() {
  batchOf(pageId);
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
