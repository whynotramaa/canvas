import { bump, nonce } from '../scene';
import { create } from '../files';
import { overlaps } from '../geom';
import * as store from '../store';
import { get, say, set } from '../state';
import {
  aside,
  asideView,
  CARD,
  current,
  editor,
  fitted,
  goTo,
  images,
  renderer,
  run,
  scene,
  pageId,
  show,
  view,
  when,
  world,
  visit,
} from './world';
import { fetchImages } from './media';
import { flush, idle, keepVersion } from './saving';
import { drawThumb, leaveThumb } from './thumbs';
import { openPage } from './pages';

const snapCard = (id: string) => 'snap-' + id.replace(':', '-');
let drawing = 0;
export function drawSnaps() {
  const turn = ++drawing,
    at = visit,
    open = () => turn === drawing && at === visit && get().mode === 'history',
    left = ['now', ...world.versions.map(v => v.id)].filter(id => !images.has('snap:' + id));
  const seen = () => left.findIndex(id => overlaps(aside.box.get(snapCard(id))!, asideView.area()));
  const later = () => {
    if (left.length) (seen() < 0 ? idle : setTimeout)(() => run(draw));
  };
  async function draw() {
    if (!open()) return;
    const [id] = left.splice(Math.max(0, seen()), 1) as [string];
    const shot = id === 'now' ? { elements: scene.list(), background: current().background } : await store.version(id);
    if (shot) await fetchImages(shot.elements);
    if (!open()) return;
    if (shot) {
      images.set('snap:' + id, drawThumb(shot.elements, shot.background));
      renderer.changed([aside.box.get(snapCard(id))!], []);
    }
    later();
  }
  later();
}
export async function versions() {
  if (get().mode !== 'page' && get().mode !== 'preview') return;
  const id = pageId,
    at = visit,
    from = get().mode,
    movedOn = () => at !== visit || id !== pageId || get().mode !== from;
  if (from === 'page') leaveThumb();
  await flush();
  const times = await store.versionTimes(id);
  if (movedOn()) return;
  editor.stop();
  editor.text.finish();
  world.versions = times.sort((a, b) => b - a).map(t => ({ id: `${id}:${t}`, at: t }));
  world.previewed = null;
  if (!times.length) {
    say('No older versions yet. Canvas keeps one every 10 minutes while you draw.');
    return;
  }
  set({ mode: 'history', panel: null, name: current().name, tag: null });
  const map = ['now', ...world.versions.map(v => v.id)].map((snap, i) =>
    create('image', {
      id: snapCard(snap),
      index: 'a' + String(i).padStart(3, '0') + 'V',
      x: i * 380,
      y: 0,
      width: CARD[0],
      height: CARD[1],
      fileId: 'snap:' + snap,
      customData: { snap },
    }),
  );
  aside.load(map);
  show(aside, asideView);
  aside.select([map[0]!.id]);
  goTo(
    asideView,
    editor.narrow()
      ? [-20, -asideView.h / 2 + 120, 1]
      : asideView.around([0, 0, Math.min(map.length, 4) * 380 - 60, 260]),
  );
  drawSnaps();
}
export async function preview(snap: string) {
  const at = visit,
    version = await store.version(snap);
  if (!version || at !== visit || get().mode !== 'history') return;
  world.previewed = version;
  set({ mode: 'preview', name: when(version.at) });
  aside.load(version.elements);
  show(aside, asideView, version.background);
  goTo(asideView, fitted(aside, asideView));
  await fetchImages(version.elements);
}
export async function restore() {
  const version = world.previewed;
  if (!version) return;
  const id = pageId,
    at = visit;
  await keepVersion(current(), scene.list());
  if (at !== visit || id !== pageId || world.previewed !== version) return;
  const keep = new Set(version.elements.map(el => el.id));
  await openPage(id);
  if (id !== pageId || get().mode !== 'page') return;
  scene.begin();
  scene.update([
    ...scene
      .list()
      .filter(el => !keep.has(el.id))
      .map(el => bump(el, { isDeleted: true })),
    ...version.elements.map(el => ({
      ...el,
      version: Math.max(el.version, scene.byId.get(el.id)?.version ?? 0) + 1,
      versionNonce: nonce(),
      updated: Date.now(),
    })),
  ]);
  scene.end();
  goTo(view, fitted());
  await flush();
  say(`Restored the version from ${when(version.at)}.`);
}
