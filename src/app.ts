import { generateNKeysBetween } from 'fractional-indexing';
import type { Box, El, FileData, Note, Pt } from './types';
import { bump, nonce, Scene, uid } from './scene';
import { View } from './view';
import { Renderer } from './render';
import { Editor } from './editor';
import { bounds, overlaps, union } from './geom';
import { paper, css, desk, setPage, stroke, swatch, theme, COLORS, type Color } from './look';
import { follow } from './links';
import { forgetMetrics, settle } from './text';
import { clip, forgetInk, picture, UI, type Env } from './paint';
import { copyOf, create, decode, download, parse, serialize, takeImage } from './files';
import * as store from './store';
import type { Page, Version } from './store';
import type { Link, Message, Peer } from './sync';
import { get, say, set } from './state';

export const pages = new Map<string, Page>();
const files = new Map<string, FileData>();
const images = new Map<string, CanvasImageSource>();
const scene = new Scene(),
  wall = new Scene(),
  past = new Scene();
const view = new View(),
  wallView = new View(),
  pastView = new View();
let active = scene,
  now = '',
  renderer: Renderer,
  editor: Editor;
let link: Link | null = null,
  wallSaved: [number, number, number] | null = null,
  previewed: Version | null = null,
  history: Version[] = [];
const peers = new Map<number, Peer>();
export const CARD: Pt = [320, 200];
const cardId = (page: string) => 'card-' + page;
export const current = () => pages.get(now)!;
export const ed = () => editor;
export const live = () => [...pages.values()].filter(p => !p.deleted);
export const tags = () => [...new Set(live().flatMap(p => p.tags))].sort((a, b) => a.localeCompare(b));

const env: Env = {
  get: id => active.get(id),
  image: id => images.get(id),
  background: '#ffffff',
  card: el => {
    const page = pages.get(el.customData?.page),
      snap = el.customData?.snap;
    if (page) {
      const tag = get().tag;
      return { name: page.name, tags: page.tags, dim: !!tag && !page.tags.includes(tag) };
    }
    if (snap)
      return { name: snap === 'now' ? 'Now' : when(history.find(v => v.id === snap)?.at ?? 0), tags: [], dim: false };
  },
};
export const when = (at: number) => {
  const old = new Date(at).getFullYear() !== new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    ...(old ? { year: 'numeric' } : { weekday: 'short' }),
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);
};
const words = (els: El[]) =>
  els
    .flatMap(el => (el.type === 'text' ? [(el.originalText ?? el.text ?? '').replace(/\s+/g, ' ')] : []))
    .join('\n')
    .slice(0, 40000);
const fail = (e: unknown) => say(e instanceof Error ? e.message : 'Something went wrong.', true);
export const run = (job: () => unknown) => {
  try {
    void Promise.resolve(job()).catch(fail);
  } catch (e) {
    fail(e);
  }
};

let dirty = new Map<string, El>(),
  timer: ReturnType<typeof setTimeout> | undefined,
  saving: Promise<void> = Promise.resolve(),
  metaDirty = false,
  before: El[] = [];
const versioned = new Map<string, number>(),
  stored = new Set<string>();
function queue(els: El[]) {
  for (const el of els) dirty.set(el.id, el);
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
  if (!dirty.size && !metaDirty) return saving;
  const batch = dirty,
    page = pages.get(now);
  dirty = new Map();
  metaDirty = false;
  if (!page) return saving;
  if (batch.size) page.edited = Date.now();
  if ([...batch.values()].some(el => el.type === 'text')) page.words = words(scene.list());
  if (get().mode === 'page') page.view = [view.x, view.y, view.z];
  const els = [...batch.values()],
    snap = batch.size > 0 && Date.now() - (versioned.get(page.id) ?? 0) > 6e5;
  saving = saving.then(async () => {
    try {
      if (els.length) await store.saveElements(page.id, els);
      await store.savePage(page);
      if (get().note?.bad && get().note!.text.startsWith('Could not save')) set({ note: null });
    } catch {
      if (page.id === now) for (const el of els) if (!dirty.has(el.id)) dirty.set(el.id, el);
      metaDirty = true;
      say('Could not save. This browser may be out of space. Use Save file in the menu to keep your work.', true);
      timer = setTimeout(() => void flush(), 5000);
    }
  });
  if (snap && before.length) {
    const kept = before;
    versioned.set(page.id, Date.now());
    idle(() => keepVersion(page, kept));
  }
  if (batch.size) before = scene.list();
  return saving;
}
const idle = (f: () => unknown) =>
  'requestIdleCallback' in window
    ? requestIdleCallback(() => run(f), { timeout: 4000 })
    : setTimeout(() => run(f), 200);
async function keepVersion(page: Page, elements: El[]) {
  if (!elements.length) return;
  const at = Date.now();
  versioned.set(page.id, at);
  await store.saveVersion({ id: `${page.id}:${at}`, page: page.id, at, elements, background: page.background });
}

async function need(els: El[]) {
  const ids = [
    ...new Set(
      els
        .filter(el => el.type === 'image' && el.fileId && !el.isDeleted && !images.has(el.fileId))
        .map(el => el.fileId!),
    ),
  ];
  await Promise.all(
    ids.map(async id => {
      let f = files.get(id);
      if (!f) {
        f = await store.file(id);
        if (f) stored.add(id);
      }
      if (!f) return;
      files.set(id, f);
      try {
        images.set(id, await decode(f.dataURL));
      } catch {}
    }),
  );
  return ids.length > 0;
}
const fetchImages = (els: El[]) =>
  need(els).then(
    any => {
      if (any) renderer.refresh();
    },
    () => {},
  );
async function keepFiles(list: FileData[]) {
  await store.saveFiles(list);
  for (const f of list) stored.add(f.id);
}
function release() {
  const used = new Set(scene.list().map(el => el.fileId));
  for (const id of images.keys()) if (!used.has(id)) images.delete(id);
  for (const id of files.keys()) if (!used.has(id) && stored.has(id)) files.delete(id);
  history = [];
  previewed = null;
  past.load([]);
  forgetInk();
}

const thumbKey = (id: string) => id + (theme.dark ? '|dark|neat' : '|light|neat');
const drawThumb = (els: El[], background: string) => {
  const map = new Map(els.map(el => [el.id, el])),
    shown = els.filter(el => !el.isDeleted && el.type !== 'comment'),
    box = union(shown.map(bounds)),
    pad = Math.max(box[2] - box[0], (box[3] - box[1]) * 1.6, 300) * 0.07,
    canvas = picture(
      shown,
      [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
      640,
      400,
      { ...env, get: id => map.get(id), background: css(background) },
      css(background),
    );
  for (const el of shown) if (!scene.byId.has(el.id)) forgetInk(el.id);
  return canvas;
};
const blobOf = (c: HTMLCanvasElement) => new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.85));
const fresh = new Map<string, number>();
function leaveThumb() {
  const page = pages.get(now);
  if (!page) return;
  const canvas = drawThumb(scene.list(), page.background),
    key = thumbKey(page.id);
  images.set('page:' + page.id, canvas);
  fresh.set(key, page.edited);
  void blobOf(canvas)
    .then(b => b && store.saveThumb(key, page.edited, b))
    .catch(() => {});
}
async function loadThumb(page: Page): Promise<void> {
  const key = thumbKey(page.id);
  if (fresh.get(key) === page.edited && images.has('page:' + page.id)) return;
  const kept = await store.thumb(key),
    bitmap = kept && kept.at === page.edited ? await createImageBitmap(kept.blob) : null;
  if (key !== thumbKey(page.id)) return loadThumb(page);
  if (bitmap) images.set('page:' + page.id, bitmap);
  else {
    const els = (await store.elements(page.id))
      .filter(el => !el.isDeleted)
      .sort((a, b) => (a.index < b.index ? -1 : 1));
    await need(els);
    if (key !== thumbKey(page.id)) return loadThumb(page);
    const canvas = drawThumb(els, page.background);
    images.set('page:' + page.id, canvas);
    void blobOf(canvas)
      .then(b => b && store.saveThumb(key, page.edited, b))
      .catch(() => {});
  }
  fresh.set(key, page.edited);
}
async function loadThumbs() {
  for (const page of live()) {
    if (get().mode !== 'overview') return;
    const had = fresh.get(thumbKey(page.id)) === page.edited;
    await loadThumb(page).catch(() => {});
    const box = wall.box.get(cardId(page.id));
    if (!had && box && active !== past) renderer.changed([box], []);
    if (!had && editor.narrow()) renderer.refresh();
  }
}
export async function thumbUrl(page: Page) {
  if (page.id === now && get().mode === 'page' && (dirty.size || fresh.get(thumbKey(now)) !== page.edited))
    leaveThumb();
  else await loadThumb(page);
  const image = images.get('page:' + page.id);
  if (!image) return '';
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 400;
  c.getContext('2d')!.drawImage(image, 0, 0);
  const blob = await blobOf(c);
  return blob ? URL.createObjectURL(blob) : '';
}
const ground = (background: string) => {
  const bare = active === scene || (active === past && get().mode === 'preview');
  env.background = css(background);
  setPage(bare ? env.background : desk());
  document.documentElement.style.setProperty('--page', bare ? env.background : 'var(--desk)');
};

function show(s: Scene, v: View, background = '#ffffff') {
  active = s;
  editor.use(s);
  editor.view = v;
  renderer.show(s, v);
  ground(background);
}
function goTo(v: View, spot: [number, number, number], glide = false) {
  if (glide) return v.glide(spot);
  v.set(...spot);
  renderer.redraw();
  return Promise.resolve();
}
export const fitted = (s = active, v = editor.view, limit = 1): [number, number, number] => {
  const list = s.list().filter(el => el.type !== 'comment');
  return list.length ? v.around(union(list.map(bounds)), limit) : [-v.w / 2, -v.h / 2, 1];
};

let awayTimer: ReturnType<typeof setTimeout> | undefined;
function lookAway() {
  awayTimer ??= setTimeout(() => {
    awayTimer = undefined;
    const away = get().mode === 'page' && scene.order.length > 0 && !scene.any(view.area());
    if (away !== get().away) set({ away });
  }, 120);
}
const titled = (name: string) => {
  document.title = `${name} · Canvas`;
};
export async function openPage(id: string, find?: string) {
  if (!pages.has(id)) return;
  editor.finish();
  if (now && now !== id && get().mode === 'page') leaveThumb();
  await flush();
  link?.close();
  link = null;
  peers.clear();
  const page = pages.get(id)!,
    els = await store.elements(id),
    old = Date.now() - 30 * 864e5,
    gone = els.filter(el => el.isDeleted && el.updated < old && !page.room);
  if (gone.length)
    void store
      .forget(
        id,
        gone.map(el => el.id),
      )
      .catch(() => {});
  now = id;
  scene.load(gone.length ? els.filter(el => !gone.includes(el)) : els);
  before = scene.list();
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
  if (find) reveal(find);
  titled(page.name);
  lookAway();
  try {
    localStorage.setItem('canvas-page', id);
  } catch {}
  const loading = fetchImages(scene.list());
  if (!versioned.has(id)) {
    versioned.set(id, Date.now());
    void store
      .versionTimes(id)
      .then(t => versioned.set(id, t.length ? Math.max(...t) : els.length ? 0 : Date.now()))
      .catch(() => {});
  }
  if (page.room) {
    await loading;
    await connect(page);
  }
}
function reveal(find: string) {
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
  const from = wall.get(cardId(now)),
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
function addCard(page: Page) {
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
async function make(name: string, extra: Partial<Page> = {}, els: El[] = []) {
  const page: Page = {
    id: uid(),
    name,
    tags: get().mode === 'overview' && get().tag ? [get().tag!] : [],
    background: '#ffffff',
    edited: Date.now(),
    created: Date.now(),
    ...extra,
  };
  page.words = words(els);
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
    i = list.findIndex(p => p.id === now);
  if (list.length > 1) await openPage(list[(i + by + list.length) % list.length]!.id);
}
const inOrder = () =>
  wall
    .list()
    .filter(el => pages.get(el.customData?.page) && !pages.get(el.customData!.page)!.deleted)
    .sort((a, b) => Math.round(a.y / 150) - Math.round(b.y / 150) || a.x - b.x)
    .map(el => pages.get(el.customData!.page)!);

export async function overview() {
  if (get().mode === 'overview') return leave();
  editor.stop();
  editor.finish();
  editor.pick('select');
  const from = get().mode;
  if (from === 'page') {
    leaveThumb();
    await flush();
  }
  set({ mode: 'overview', panel: null, tag: null, name: 'Pages', thread: null, note: null });
  const small = editor.narrow();
  if (small) layPhone();
  const s = small ? past : wall,
    v = small ? pastView : wallView;
  show(s, v);
  s.select([cardId(now)]);
  const card = s.get(cardId(now)),
    goal: [number, number, number] = small ? [0, -74, 1] : (wallSaved ?? fitted(wall, wallView));
  if (!small && card) {
    const a: Box = [goal[0], goal[1], goal[0] + v.w / goal[2], goal[1] + v.h / goal[2]];
    if (!overlaps(bounds(card), a)) goal.splice(0, 3, ...v.around(bounds(card), goal[2]));
  }
  goTo(v, goal);
  void loadThumbs();
  if (card && from === 'page') {
    v.set(...cover(v, card));
    await v.glide(goal);
  }
  set({ empty: !live().length });
}
const cover = (v: View, card: El): [number, number, number] => {
  const z = Math.max(v.w / card.width, v.h / card.height);
  return [card.x + card.width / 2 - v.w / z / 2, card.y + card.height / 2 - v.h / z / 2, z];
};
function layPhone() {
  const w = (view.w - 32) / 2,
    h = (w * CARD[1]) / CARD[0],
    list = inOrder(),
    keys = wall.list().map(el => el.index);
  past.load(
    list.map((p, i) => ({
      ...create('image', {
        id: cardId(p.id),
        x: 8 + (i % 2) * (w + 16),
        y: Math.floor(i / 2) * (h + 76),
        width: w,
        height: h,
        fileId: 'page:' + p.id,
        customData: { page: p.id },
      }),
      index: keys[i]!,
    })),
  );
}
const clampPhone = () => {
  if (get().mode !== 'overview' || active !== past) return;
  const end = Math.max(0, ...past.list().map(el => el.y + el.height + 90)),
    low = -74,
    high = Math.max(low, end - pastView.h);
  pastView.x = 0;
  pastView.z = 1;
  pastView.y = Math.max(low, Math.min(high, pastView.y));
};
async function leave(id = now) {
  if (!pages.has(id) || pages.get(id)!.deleted) id = live()[0]?.id ?? '';
  if (!id) return newPage();
  if (active === wall) wallSaved = [wallView.x, wallView.y, wallView.z];
  const card = active.get(cardId(id)),
    v = editor.view,
    tag = get().tag;
  if (card) await v.glide(cover(v, card));
  await openPage(id);
  set({ tag });
}
export function enter(el: El) {
  const page = el.customData?.page,
    snap = el.customData?.snap;
  if (page) run(() => leave(page));
  else if (snap === 'now') run(() => openPage(now));
  else if (snap) preview(snap);
}
export const chosen = () =>
  active
    .picked()
    .map(el => pages.get(el.customData?.page))
    .filter((p): p is Page => !!p);
const same = async (page: Page) => {
  await store.savePage(page);
  if (get().mode === 'overview') renderer.refresh();
  set({ epoch: get().epoch + 1, ...(get().mode === 'page' && page.id === now && { name: page.name }) });
};
const stamp = (page: Page) => {
  page.named = Math.max(Date.now(), (page.named ?? page.created) + 1);
};
export async function rename(page: Page, name: string) {
  const next = name.trim().slice(0, 200);
  if (!next || next === page.name) return;
  page.name = next;
  stamp(page);
  await same(page);
  if (page.id === now) {
    titled(next);
    link?.send({ meta: metaOf(page) });
  }
}
export async function setPaper(color: string) {
  const page = current();
  page.background = color;
  page.edited = Date.now();
  stamp(page);
  show(scene, view, color);
  renderer.redraw();
  await same(page);
  link?.send({ meta: metaOf(page) });
}
export const tidyTag = (t: string) => t.trim().replace(/^#+/, '').replace(/\s+/g, '-').toLowerCase().slice(0, 40);
export async function toggleTag(list: Page[], raw: string) {
  const tag = tidyTag(raw);
  if (!tag || !list.length) return;
  const off = list.every(p => p.tags.includes(tag));
  for (const p of list) {
    p.tags = off ? p.tags.filter(t => t !== tag) : p.tags.includes(tag) ? p.tags : [...p.tags, tag];
    await same(p);
  }
}
export function showTag(tag: string | null) {
  set({ tag: get().tag === tag ? null : tag });
  renderer.refresh();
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

const snaps = () => [{ id: 'now', elements: scene.list(), background: current().background }, ...history];
export async function versions() {
  if (get().mode !== 'page') return;
  leaveThumb();
  await flush();
  history = await store.versions(now);
  await fetchImages(history.flatMap(v => v.elements));
  if (!history.length) {
    say('No older versions yet. Canvas keeps one every 10 minutes while you draw.');
    return;
  }
  const list = snaps();
  set({ mode: 'history', panel: null, name: current().name, tag: null });
  const map = list.map((v, i) => {
    images.set('snap:' + v.id, drawThumb(v.elements, v.background));
    return create('image', {
      id: 'snap-' + v.id.replace(':', '-'),
      index: 'a' + String(i).padStart(3, '0') + 'V',
      x: i * 380,
      y: 0,
      width: CARD[0],
      height: CARD[1],
      fileId: 'snap:' + v.id,
      customData: { snap: v.id },
    });
  });
  past.load(map);
  show(past, pastView);
  past.select([map[0]!.id]);
  goTo(
    pastView,
    editor.narrow()
      ? [-20, -pastView.h / 2 + 120, 1]
      : pastView.around([0, 0, Math.min(map.length, 4) * 380 - 60, 260]),
  );
}
function preview(id: string) {
  previewed = history.find(v => v.id === id) ?? null;
  if (!previewed) return;
  set({ mode: 'preview', name: when(previewed.at) });
  past.load(previewed.elements);
  show(past, pastView, previewed.background);
  goTo(pastView, fitted(past, pastView));
  fetchImages(previewed.elements);
}
export async function restore() {
  const v = previewed;
  if (!v) return;
  await keepVersion(current(), scene.list());
  const keep = new Set(v.elements.map(el => el.id));
  await openPage(now);
  scene.begin();
  scene.update([
    ...scene
      .list()
      .filter(el => !keep.has(el.id))
      .map(el => bump(el, { isDeleted: true })),
    ...v.elements.map(el => ({
      ...el,
      version: Math.max(el.version, scene.byId.get(el.id)?.version ?? 0) + 1,
      versionNonce: nonce(),
      updated: Date.now(),
    })),
  ]);
  scene.end();
  goTo(view, fitted());
  await flush();
  say(`Restored the version from ${when(v.at)}.`);
}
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
    await openPage(now);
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

const usedFiles = (els: El[]) =>
  Object.fromEntries(
    els.flatMap(el => (el.fileId && files.has(el.fileId) ? [[el.fileId, files.get(el.fileId)!]] : [])),
  );
export async function saveFile() {
  await need(scene.list());
  const p = current();
  download(
    new Blob([serialize(scene.list(), usedFiles(scene.list()), p.background, p.rest)], { type: 'application/json' }),
    p.name + '.excalidraw',
  );
}
export async function openFile(f: File) {
  const doc = parse(await f.text());
  for (const [id, file] of Object.entries(doc.files)) files.set(id, file);
  await keepFiles(Object.values(doc.files));
  const page = await make(
    unused(f.name.replace(/\.(excalidraw|json)$/i, '') || 'Untitled'),
    { background: doc.background, rest: doc.rest },
    doc.elements,
  );
  await openPage(page.id);
}
export function choose(accept: string, take: (f: File[]) => unknown) {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = accept;
  i.multiple = accept.includes('image');
  i.onchange = () => run(() => take([...(i.files ?? [])]));
  i.click();
}
export async function output(kind: 'png' | 'svg') {
  const list = scene.selected.size
    ? editor.withLabels(scene.selected)
    : scene.list().filter(el => el.type !== 'comment');
  if (!list.length) {
    say('There is nothing to export yet.');
    return;
  }
  await need(list);
  const m = await import('./export');
  download(kind === 'png' ? await m.png(list, env) : await m.svg(list, env, files), `${current().name}.${kind}`);
}
let pointer: Pt | null = null;
const spot = () => {
  const a = view.area();
  return pointer && pointer[0] > a[0] && pointer[0] < a[2] && pointer[1] > a[1] && pointer[1] < a[3]
    ? pointer
    : editor.middle();
};
export async function addImages(list: Blob[], at = spot()) {
  const out: El[] = [];
  for (const blob of list) {
    const { file, image } = await takeImage(blob),
      k = Math.min(
        1,
        (view.w * 0.6) / view.z / (image.naturalWidth || 300),
        (view.h * 0.6) / view.z / (image.naturalHeight || 200),
      );
    files.set(file.id, file);
    images.set(file.id, image);
    await keepFiles([file]);
    const width = (image.naturalWidth || 300) * k,
      height = (image.naturalHeight || 200) * k;
    out.push(
      create('image', {
        fileId: file.id,
        status: 'saved',
        scale: [1, 1],
        crop: null,
        x: at[0] - width / 2 + out.length * 24,
        y: at[1] - height / 2 + out.length * 24,
        width,
        height,
        strokeColor: 'transparent',
      }),
    );
  }
  editor.add(out);
  editor.pick('select');
  scene.select(out.map(el => el.id));
}
function insert(els: El[], at: Pt) {
  const b = union(els.map(bounds));
  editor.add(copyOf(els, at[0] - (b[0] + b[2]) / 2, at[1] - (b[1] + b[3]) / 2));
}
export async function pasteText(text: string, at = spot()) {
  if (/^\s*\{/.test(text)) {
    let raw: any = null;
    try {
      raw = JSON.parse(text);
    } catch {}
    if (raw && Array.isArray(raw.elements) && String(raw.type).startsWith('excalidraw')) {
      const doc = parse(text),
        list = doc.elements.filter(el => !el.isDeleted);
      for (const [id, f] of Object.entries(doc.files)) files.set(id, f);
      await keepFiles(Object.values(doc.files));
      if (list.length) {
        insert(list, at);
        fetchImages(list);
      }
      return;
    }
  }
  if (/^\s*(```|---|%%|graph|flowchart)/.test(text)) {
    const m = await import('./mermaid');
    if (m.isMermaid(text)) {
      await document.fonts.load(`700 20px "${editor.next.font}"`);
      insert(m.build(text, editor.next.font, editor.next.wobble), editor.middle());
      editor.reveal(scene.picked());
      return;
    }
  }
  if (!text.trim()) return;
  const el = editor.base('text') as El,
    n = editor.next,
    t = {
      ...el,
      text,
      originalText: text.trimEnd(),
      fontSize: n.size,
      fontFamily: 5,
      customData: { font: n.font },
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      lineHeight: 1.25,
      autoResize: true,
      backgroundColor: 'transparent',
      opacity: 100,
      strokeColor: stroke(n.color),
      x: at[0],
      y: at[1],
    } as El;
  const done = { ...t, ...settle(t) } as El;
  editor.add([{ ...done, x: at[0] - done.width / 2, y: at[1] - done.height / 2 }]);
}
function copyData() {
  const els = editor.withLabels(scene.selected);
  return JSON.stringify({ type: 'excalidraw/clipboard', elements: els, files: usedFiles(els) });
}

export async function arrange() {
  const { tidy } = await import('./tidy');
  if (get().mode === 'overview') {
    if (active !== wall) return;
    tidy(wall, new Set(wall.selected.size > 1 ? wall.selected : []));
    await wallView.glide(fitted(wall, wallView));
  } else if (get().mode === 'page' && !tidy(scene, new Set(scene.selected.size > 1 ? scene.selected : [])))
    say('Everything is already tidy.');
}
export function toFrame() {
  const els = editor.withLabels(scene.selected).filter(el => el.type !== 'frame');
  if (!els.length) return;
  const b = union(els.map(bounds)),
    f = create('frame', {
      x: b[0] - 32,
      y: b[1] - 32,
      width: b[2] - b[0] + 64,
      height: b[3] - b[1] + 64,
      name: 'Frame',
      index: scene.nextIndex(),
    });
  scene.begin();
  scene.update([f]);
  scene.patch(
    els.map(el => el.id),
    () => ({ frameId: f.id }),
  );
  scene.end();
  scene.select([f.id]);
}
export function order(front: boolean) {
  const ids = new Set(editor.withLabels(scene.selected).map(el => el.id)),
    all = scene.list(),
    mine = all.filter(el => ids.has(el.id));
  if (!mine.length || mine.length === all.length) return;
  const keys = front
    ? generateNKeysBetween(all.at(-1)!.index, null, mine.length)
    : generateNKeysBetween(null, all[0]!.index, mine.length);
  scene.update(mine.map((el, i) => bump(el, { index: keys[i]! })));
}
export function walk(dx: number, dy: number) {
  const list = active.list(),
    at = active.picked()[0];
  if (!at) {
    if (list[0]) active.select([list[0].id]);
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
    active.select([best.id]);
    editor.reveal([best]);
  }
}

const metaOf = (p: Page) => ({ name: p.name, background: p.background, at: p.named ?? p.created });
const me = (() => {
  try {
    return JSON.parse(localStorage.getItem('canvas-me') ?? '') as { name: string; color: Color };
  } catch {
    return { name: '', color: COLORS[2 + Math.floor(Math.random() * 5)]! };
  }
})();
export const myName = () => me.name;
export function setName(name: string) {
  me.name = name.trim().slice(0, 40);
  try {
    localStorage.setItem('canvas-me', JSON.stringify(me));
  } catch {}
  tellPeer(true);
}
export const shareLink = () => {
  const r = current()?.room;
  return r ? `${location.origin}${location.pathname}#${r.id}.${r.key}` : '';
};
let soon = new Map<string, El>(),
  recent = new Map<string, El>(),
  sendTimer: ReturnType<typeof setTimeout> | undefined,
  peerAt = 0;
function broadcast(els: El[]) {
  if (!link) return;
  for (const el of els) {
    soon.set(el.id, el);
    recent.set(el.id, el);
  }
  sendTimer ??= setTimeout(() => {
    sendTimer = undefined;
    const hold = editor.busy,
      list = [...(hold ? recent : soon).values()];
    recent = new Map();
    if (!hold) soon = new Map();
    link?.send({ els: list, files: hold ? undefined : Object.values(usedFiles(list)) }, hold);
    if (hold) broadcast([]);
  }, 60);
}
function tellPeer(force = false) {
  if (!link || !pointer || (!force && performance.now() - peerAt < 50)) return;
  peerAt = performance.now();
  link.send({ peer: { name: me.name || 'Guest', color: me.color, x: pointer[0], y: pointer[1] } }, true);
}
async function connect(page: Page) {
  if (!SHARE_URL) return;
  const { Link } = await import('./sync');
  if (now !== page.id) return;
  link?.close();
  link = new Link(SHARE_URL, page.room!.id, page.room!.key, {
    take: (m: Message) => {
      if (now !== page.id) return;
      if (m.files) {
        for (const f of m.files) if (f.dataURL?.startsWith('data:image/')) files.set(f.id, f);
        void keepFiles(m.files).catch(() => {});
        images.size && m.files.forEach(f => images.delete(f.id));
        fetchImages(scene.list());
      }
      if (m.els) {
        const got = scene.receive(m.els);
        fetchImages(got);
      }
      if (m.meta && m.meta.at > (page.named ?? page.created)) {
        const { name, background, at } = m.meta;
        page.named = at;
        if (/^#[0-9a-f]{6}$/i.test(background) && background !== page.background) {
          page.background = background;
          if (get().mode === 'page') {
            show(scene, view, background);
            renderer.redraw();
          }
        }
        if (name && name !== page.name) {
          page.name = String(name).slice(0, 200);
          titled(page.name);
        }
        void same(page);
      }
    },
    peer: (id, p) => {
      if (p) peers.set(id, p);
      else peers.delete(id);
      renderer.touch();
    },
    people: n => set({ people: n }),
    status: s => {
      if (now !== page.id) return;
      if (s === 'gone') {
        say('This link no longer works. The page is still saved in this browser.', true);
        delete page.room;
        void store.savePage(page);
        link?.close();
        link = null;
        set({ shared: 'off', people: 0 });
        return;
      }
      if (s !== 'on') peers.clear();
      set({ shared: s });
    },
    fail: locked => {
      if (now !== page.id) return;
      if (!locked) return say('Some shared changes could not be read or sent. Your drawing is still saved here.', true);
      say('This link cannot read the shared page, so your changes stay in this browser and are not sent.', true);
      set({ shared: 'off', people: 0 });
    },
    all: () => ({
      els: [...scene.byId.values()],
      files: Object.values(usedFiles(scene.list())),
      ...((page.room?.owner || page.named) && { meta: metaOf(page) }),
    }),
  });
}
export async function share() {
  const page = current();
  if (page.room) return;
  if (!SHARE_URL) throw new Error('Sharing is not set up on this site.');
  const { openRoom, secret } = await import('./sync'),
    room = { id: secret(), key: secret(), owner: secret(24) };
  await openRoom(SHARE_URL, room.id, room.owner);
  page.room = room;
  await need(scene.list());
  await store.savePage(page);
  await connect(page);
  set({ epoch: get().epoch + 1 });
}
export async function unshare() {
  const page = current(),
    room = page.room;
  if (!room) return;
  if (room.owner) {
    const { closeRoom } = await import('./sync');
    link?.close();
    link = null;
    await closeRoom(SHARE_URL, room.id, room.owner).catch(async e => {
      await connect(page);
      throw e;
    });
  }
  link?.close();
  link = null;
  peers.clear();
  delete page.room;
  await store.savePage(page);
  set({ shared: 'off', people: 0, epoch: get().epoch + 1 });
}
async function join(hash: string) {
  const m = hash.match(/^#([\w-]{16,64})\.([\w-]{20,64})$/);
  if (!m) return false;
  window.history.replaceState(null, '', location.pathname + location.search);
  if (!SHARE_URL) {
    say('Sharing is not set up on this site.', true);
    return false;
  }
  const old = live().find(p => p.room?.id === m[1]);
  await openPage((old ?? (await make(unused('Shared page'), { created: 0, room: { id: m[1]!, key: m[2]! } }))).id);
  return true;
}

let draftPin: Pt | null = null;
export function comment() {
  const el = scene.picked()[0];
  draftPin = el ? [bounds(el)[2], bounds(el)[1]] : spot();
  set({ panel: 'comment', thread: null });
}
const ruler = document.createElement('canvas').getContext('2d')!;
function below(p: Pt, twice: boolean) {
  const el = active
      .list()
      .find(o => p[0] >= o.x && p[0] <= o.x + o.width && p[1] > o.y + o.height + 4 && p[1] < o.y + o.height + 54),
    page = el && pages.get(el.customData?.page);
  if (!el || !page) return false;
  if (p[1] > el.y + el.height + 32) {
    ruler.font = `400 13px ${UI}`;
    let x = el.x;
    for (const tag of page.tags) {
      const w = ruler.measureText(clip('#' + tag, el.x + el.width - x, s => ruler.measureText(s).width)).width;
      if (p[0] >= x - 4 && p[0] < x + w + 4) {
        if (!twice) showTag(tag);
        return true;
      }
      x += w + 8;
    }
  }
  if (editor.narrow()) {
    if (!twice) enter(el);
    return true;
  }
  active.select([el.id]);
  if (twice) set({ panel: 'rename' });
  return true;
}
export const thread = (id: string) => scene.get(id);
export function reply(text: string) {
  const note: Note = { by: me.name || 'Guest', text: text.trim().slice(0, 4000), at: Date.now() },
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
  const el = active.picked()[0];
  if (!el) return null;
  const [x, y] = editor.view.screen(el.x, el.y + el.height);
  return { x, y, w: el.width * editor.view.z };
};

function wire(s: Scene, v: View) {
  s.follow = follow(s);
  s.onSelect = () => {
    if (active !== s) return;
    set({ picked: get().mode === 'page' ? editor.summary() : null, undo: s.canUndo, redo: s.canRedo });
    renderer.touch();
  };
  v.onChange = () => {
    if (editor.view !== v) return;
    clampPhone();
    renderer.moved();
    editor.place();
    lookAway();
    set({ zoom: Math.round(v.z * 100) / 100 });
    if (s === scene && get().mode === 'page') {
      metaDirty = true;
      clearTimeout(viewTimer);
      viewTimer = setTimeout(() => {
        if (!editor.busy) void flush();
      }, 1500);
    }
    if (get().thread || get().panel === 'tags' || get().panel === 'rename') set({ epoch: get().epoch + 1 });
  };
}
let viewTimer: ReturnType<typeof setTimeout> | undefined;
const media = matchMedia('(prefers-color-scheme: dark)');
export function flipTheme() {
  const dark = !theme.dark;
  try {
    if (dark === media.matches) localStorage.removeItem('canvas-theme');
    else localStorage.setItem('canvas-theme', dark ? 'dark' : 'light');
  } catch {}
  retheme(dark);
}
const showTheme = () => {
  document.documentElement.dataset.theme = theme.dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', paper());
  set({ dark: theme.dark, epoch: get().epoch + 1 });
};
function retheme(dark: boolean) {
  theme.dark = dark;
  showTheme();
  const { mode } = get();
  ground((mode === 'preview' ? previewed?.background : pages.get(now)?.background) ?? '#ffffff');
  fresh.clear();
  for (const id of pages.keys()) images.delete('page:' + id);
  if (mode === 'history') for (const v of snaps()) images.set('snap:' + v.id, drawThumb(v.elements, v.background));
  renderer.redraw();
  editor.place();
  if (mode === 'overview') void loadThumbs();
}

export function mount(host: HTMLElement) {
  theme.dark = document.documentElement.dataset.theme === 'dark';
  showTheme();
  const wanted = () => {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem('canvas-theme');
    } catch {}
    return kept ? kept === 'dark' : media.matches;
  };
  const recheck = () => {
    if (wanted() !== theme.dark) retheme(wanted());
  };
  media.addEventListener('change', recheck);
  window.addEventListener('storage', e => {
    if (!e.key || e.key === 'canvas-theme') recheck();
  });
  renderer = new Renderer(host, scene, view, env);
  editor = new Editor(host, scene, view, renderer);
  editor.copier = copyOf;
  wire(scene, view);
  wire(wall, wallView);
  wire(past, pastView);
  scene.onChange = (boxes, els, source) => {
    if (source === 'load') editor.pins.clear();
    for (const el of els) if (el.isDeleted) forgetInk(el.id);
    for (const el of els)
      if (el.type === 'comment')
        if (el.isDeleted) editor.pins.delete(el.id);
        else editor.pins.add(el.id);
    if (source !== 'load') {
      if (active === scene) renderer.changed(boxes, els);
      if (now) queue(els);
      if (source === 'local') broadcast(els);
      if (source === 'remote' && get().thread) set({ epoch: get().epoch + 1 });
      set({ empty: !scene.order.length });
      lookAway();
    }
  };
  wall.onChange = (boxes, els, source) => {
    if (active === wall) renderer.changed(boxes, els);
    if (source !== 'local') return;
    for (const el of els) {
      const page = pages.get(el.customData?.page);
      if (page && !!page.deleted !== el.isDeleted) {
        if (el.isDeleted) page.deleted = Date.now();
        else delete page.deleted;
        void store.savePage(page).catch(fail);
      }
    }
    set({ empty: get().mode === 'overview' && !live().length });
    void store.saveElements('overview', els).catch(fail);
  };
  editor.onOpen = enter;
  editor.onBelow = below;
  editor.onPin = id => {
    set({ thread: id, panel: 'comment' });
    renderer.touch();
  };
  editor.onImage = () => choose('image/*', addImages);
  editor.onPointer = p => {
    if (active === scene) {
      pointer = p;
      tellPeer();
    }
  };
  editor.extras = ctx => {
    if (active !== scene) return;
    for (const p of peers.values()) {
      const [x, y] = view.screen(p.x, p.y),
        color = swatch(COLORS.includes(p.color as Color) ? (p.color as Color) : 'blue', theme.dark),
        name = String(p.name).slice(0, 40);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 15);
      ctx.lineTo(x + 8.5, y + 9);
      ctx.lineTo(x + 15, y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.font = `500 12px ${UI}`;
      const w = ctx.measureText(name).width;
      ctx.beginPath();
      ctx.roundRect(x + 12, y + 14, w + 14, 22, 8);
      ctx.fill();
      ctx.fillStyle = theme.dark ? '#1b1b1f' : '#ffffff';
      ctx.fillText(name, x + 19, y + 29);
    }
  };
  renderer.busy = () => peers.size > 0 || editor.shows;
  document.fonts.addEventListener('loadingdone', () => {
    forgetMetrics();
    renderer.refresh();
    editor.place();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      editor.finish();
      void flush();
    }
  });
  window.addEventListener('pagehide', () => void flush());
  const typing = (e: Event) => e.target instanceof HTMLElement && e.target.matches('input, textarea');
  document.addEventListener('copy', e => {
    if (typing(e) || get().mode !== 'page' || !scene.selected.size) return;
    e.preventDefault();
    e.clipboardData!.setData('text/plain', copyData());
  });
  document.addEventListener('cut', e => {
    if (typing(e) || get().mode !== 'page' || !scene.selected.size) return;
    e.preventDefault();
    e.clipboardData!.setData('text/plain', copyData());
    editor.remove();
  });
  document.addEventListener('paste', e => {
    if (typing(e) || get().mode !== 'page') return;
    e.preventDefault();
    const list = [...e.clipboardData!.files].filter(f => f.type.startsWith('image/')),
      text = e.clipboardData!.getData('text/plain');
    run(() => (list.length ? addImages(list) : pasteText(text)));
  });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => {
    e.preventDefault();
    const list = [...e.dataTransfer!.files],
      at = editor.at(e),
      pics = list.filter(f => f.type.startsWith('image/')),
      docs = list.filter(f => /\.(excalidraw|json)$/i.test(f.name));
    run(async () => {
      for (const f of docs) await openFile(f);
      if (pics.length && get().mode === 'page') await addImages(pics, at);
      if (list.length && !pics.length && !docs.length) say('Canvas opens .excalidraw files and images.');
    });
  });
  window.addEventListener('hashchange', () => run(() => join(location.hash)));
  store.listen(({ page, els, meta }) => {
    if (page === 'overview') {
      if (els) wall.receive(els);
      return;
    }
    if (meta) {
      pages.set(
        page,
        page === now
          ? Object.assign(pages.get(page) ?? meta, {
              name: meta.name,
              tags: meta.tags,
              named: meta.named,
              room: meta.room,
              deleted: meta.deleted,
            })
          : meta,
      );
      if (page === now && get().mode === 'page') {
        const p = pages.get(page)!;
        if (p.background !== meta.background) {
          p.background = meta.background;
          show(scene, view, p.background);
          renderer.redraw();
        }
        set({ name: meta.name });
      }
    }
    if (els && page === now) {
      const got = scene.receive(els);
      for (const el of got) dirty.delete(el.id);
      fetchImages(got);
    }
  });
}
export async function start() {
  try {
    for (const p of await store.pages()) pages.set(p.id, p);
    wall.load(await store.elements('overview'));
  } catch {
    say(
      'This browser blocks storage, so your drawing will be lost when you close the tab. Use Save file in the menu.',
      true,
    );
  }
  for (const p of live()) if (!wall.get(cardId(p.id))) addCard(p);
  if (
    await join(location.hash).catch(e => {
      fail(e);
      return false;
    })
  )
    return;
  let last = '';
  try {
    last = localStorage.getItem('canvas-page') ?? '';
  } catch {}
  const page = pages.get(last)?.deleted ? undefined : pages.get(last);
  const first =
    page ?? live().sort((a, b) => b.edited - a.edited)[0] ?? (await make('Untitled').catch(() => live()[0]!));
  await openPage(first.id).catch(() => {
    now = first.id;
    set({ name: first.name, empty: true });
    goTo(view, [-view.w / 2, -view.h / 2, 1]);
  });
  idle(() => store.clean());
}
export function zoomTo(z: number) {
  const v = editor.view;
  v.zoom(z / v.z);
}
export const fit = () => editor.view.glide(fitted(active, editor.view, active === scene ? 2 : 1));
export function undo() {
  if (get().mode === 'page' || get().mode === 'overview') {
    editor.stop();
    active.undo();
  }
}
export function redo() {
  if (get().mode === 'page' || get().mode === 'overview') active.redo();
}
export function erase() {
  if (get().mode === 'overview') {
    const n = active.selected.size;
    if (active === wall) wall.patch(wall.selected, () => ({ isDeleted: true }));
    if (n)
      say(
        n > 1
          ? `Deleted ${n} pages. Press Ctrl Z to bring them back.`
          : 'Deleted the page. Press Ctrl Z to bring it back.',
      );
  } else if (get().mode === 'page') editor.remove();
}
export const debug = {
  scene,
  view,
  get renderer() {
    return renderer;
  },
};
