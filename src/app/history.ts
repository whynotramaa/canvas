import { bump, nonce } from '../scene';
import { create } from '../files';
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
  scene,
  pageId,
  show,
  view,
  when,
  world,
  visit,
} from './world';
import { fetchImages } from './media';
import { flush, keepVersion } from './saving';
import { drawThumb, leaveThumb } from './thumbs';
import { openPage } from './pages';

export const snaps = () => [{ id: 'now', elements: scene.list(), background: current().background }, ...world.versions];
export async function versions() {
  if (get().mode !== 'page') return;
  const id = pageId,
    at = visit,
    movedOn = () => at !== visit || id !== pageId || get().mode !== 'page';
  leaveThumb();
  await flush();
  const found = await store.versions(id);
  await fetchImages(found.flatMap(v => v.elements));
  if (movedOn()) return;
  editor.stop();
  editor.text.finish();
  world.versions = found;
  if (!found.length) {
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
  aside.load(map);
  show(aside, asideView);
  aside.select([map[0]!.id]);
  goTo(
    asideView,
    editor.narrow()
      ? [-20, -asideView.h / 2 + 120, 1]
      : asideView.around([0, 0, Math.min(map.length, 4) * 380 - 60, 260]),
  );
}
export function preview(id: string) {
  const version = world.versions.find(v => v.id === id) ?? null;
  world.previewed = version;
  if (!version) return;
  set({ mode: 'preview', name: when(version.at) });
  aside.load(version.elements);
  show(aside, asideView, version.background);
  goTo(asideView, fitted(aside, asideView));
  fetchImages(version.elements);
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
