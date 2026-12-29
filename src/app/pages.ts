import type { Box, El, Pt } from '../types';
import type { Page } from '../store';
import { merge, bump, uid } from '../scene';
import { bounds, overlaps } from '../geom';
import { create } from '../files';
import * as store from '../store';
import { get, say, set } from '../state';
import {
  CARD,
  cardId,
  current,
  editor,
  fitted,
  goTo,
  live,
  lookAway,
  pages,
  renderer,
  pageId,
  setPageId,
  scene,
  show,
  titled,
  view,
  wall,
  arrive,
  visit,
} from './world';
import { fetchImages, release } from './media';
import { flush, loaded, pageWords, savePageChange, trackVersions, unsavedOn } from './saving';
import { leaveThumb } from './thumbs';
import { connect, disconnect, sendMeta } from './share';

function expired(page: Page, els: El[]) {
  const old = Date.now() - 30 * 864e5,
    gone = els.filter(el => el.isDeleted && el.updated < old && !page.room);
  if (gone.length)
    void store
      .forget(
        page.id,
        gone.map(el => el.id),
      )
      .catch(() => {});
  return gone;
}
async function read(id: string, mine: number) {
  await flush();
  const pending = unsavedOn(id),
    stored = id === pageId ? null : await store.elements(id);
  if (mine !== visit) return;
  editor.stop();
  editor.text.finish();
  if (!stored) return [...scene.byId.values()];
  const all = new Map(stored.map(el => [el.id, el]));
  for (const el of merge(all, pending)) all.set(el.id, el);
  return [...all.values()];
}
export async function openPage(id: string, find?: string) {
  if (!pages.has(id)) return;
  const mine = arrive();
  editor.text.finish();
  if (id === pageId) disconnect();
  const els = await read(id, mine);
  if (!els) return;
  if (pageId && pageId !== id && get().mode === 'page') leaveThumb();
  void flush();
  disconnect();
  const page = pages.get(id)!,
    loading = enterPage(page, els, find);
  trackVersions(id, !els.length);
  if (page.room) {
    await loading;
    await connect(page);
  }
}
function enterPage(page: Page, els: El[], find?: string) {
  const gone = expired(page, els);
  setPageId(page.id);
  scene.load(gone.length ? els.filter(el => !gone.includes(el)) : els);
  loaded();
  set({
    mode: 'page',
    name: page.name,
    panel: null,
    tag: null,
    shared: 'off',
    people: 0,
    thread: null,
    undo: false,
    redo: false,
    empty: !scene.order.length,
  });
  show(scene, view, page.background);
  release();
  goTo(view, page.view ?? fitted(scene, view));
  if (find) revealText(find);
  titled(page.name);
  lookAway();
  try {
    localStorage.setItem('canvas-page', page.id);
  } catch {}
  return fetchImages(scene.list());
}
function revealText(find: string) {
  const q = find.toLowerCase(),
    el = scene
      .list()
      .find(o => o.type === 'text' && (o.originalText ?? o.text ?? '').toLowerCase().replace(/\s+/g, ' ').includes(q));
  if (!el) return;
  view.set(...view.around(bounds(el), 1.2));
  renderer.redraw();
  scene.select([el.containerId ?? el.id]);
}
function freeSpot(): Pt {
  const from = wall.get(cardId(pageId)),
    [x, y] = from ? [from.x, from.y] : [0, 0],
    taken = wall.list().map(bounds);
  for (let row = 0; ; row++)
    for (let col = row ? 0 : 1; col < 5; col++) {
      const a = x + col * (CARD[0] + 60),
        b = y + row * (CARD[1] + 100),
        box: Box = [a - 20, b - 20, a + CARD[0] + 20, b + CARD[1] + 60];
      if (!taken.some(t => overlaps(t, box))) return [a, b];
    }
}
export function addCard(page: Page) {
  const [x, y] = wall.order.length ? freeSpot() : [0, 0];
  wall.update([
    create('image', {
      id: cardId(page.id),
      x,
      y,
      width: CARD[0],
      height: CARD[1],
      fileId: 'page:' + page.id,
      customData: { page: page.id },
      index: wall.nextIndex(),
    }),
  ]);
}
export async function make(name: string, extra: Partial<Page> = {}, els: El[] = []) {
  const page: Page = {
    id: uid(),
    name,
    tags: get().mode === 'overview' && get().tag ? [get().tag!] : [],
    background: '#ffffff',
    edited: Date.now(),
    created: Date.now(),
    ...extra,
  };
  page.words = pageWords(els);
  pages.set(page.id, page);
  await store.savePage(page);
  if (els.length) await store.saveElements(page.id, els);
  addCard(page);
  return page;
}
export function unused(base = 'Untitled') {
  const names = new Set(live().map(p => p.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
export async function newPage(name = unused()) {
  const page = await make(name);
  await openPage(page.id);
}
export async function step(by: 1 | -1) {
  const list = inOrder().filter(p => !get().tag || p.tags.includes(get().tag!)),
    i = list.findIndex(p => p.id === pageId);
  if (list.length > 1) await openPage(list[(i + by + list.length) % list.length]!.id);
}
export const inOrder = () =>
  wall
    .list()
    .filter(el => pages.get(el.customData?.page ?? '') && !pages.get(el.customData!.page ?? '')!.deleted)
    .sort((a, b) => Math.round(a.y / 150) - Math.round(b.y / 150) || a.x - b.x)
    .map(el => pages.get(el.customData!.page ?? '')!);

const stamp = (page: Page) => {
  page.named = Math.max(Date.now(), (page.named ?? page.created) + 1);
};
export async function rename(page: Page, name: string) {
  const next = name.trim().slice(0, 200);
  if (!next || next === page.name) return;
  page.name = next;
  stamp(page);
  await savePageChange(page);
  if (page.id === pageId) {
    titled(next);
    sendMeta(page);
  }
}
export async function setPaper(color: string) {
  const page = current();
  page.background = color;
  page.edited = Date.now();
  stamp(page);
  show(scene, view, color);
  renderer.redraw();
  await savePageChange(page);
  sendMeta(page);
}
export const tidyTag = (t: string) => t.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase().slice(0, 40);
export async function toggleTag(list: Page[], raw: string) {
  const tag = tidyTag(raw);
  if (!tag || !list.length) return;
  const off = list.every(p => p.tags.includes(tag));
  for (const p of list) {
    p.tags = off ? p.tags.filter(t => t !== tag) : p.tags.includes(tag) ? p.tags : [...p.tags, tag];
    await savePageChange(p);
  }
}
export async function removePage(page = current()) {
  const card = wall.get(cardId(page.id));
  if (card) wall.patch([card.id], () => ({ isDeleted: true }));
  if (get().mode !== 'overview') {
    const rest = live();
    if (rest.length) await openPage(rest[0]!.id);
    else await newPage();
  }
  say(`Deleted “${page.name}”. You can restore it from search for 30 days.`);
}
export async function revive(page: Page) {
  delete page.deleted;
  await store.savePage(page);
  const old = wall.byId.get(cardId(page.id));
  if (old) wall.update([bump(old, { isDeleted: false })]);
  else addCard(page);
  await openPage(page.id);
}
