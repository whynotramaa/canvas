import type { El, FileData } from '../types';
import { decode } from '../files';
import { forgetInk } from '../paint';
import * as store from '../store';
import { aside, files, images, renderer, scene, world } from './world';

const stored = new Set<string>();
export async function need(els: El[]) {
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
export const fetchImages = (els: El[]) =>
  need(els).then(
    any => {
      if (any) renderer.refresh();
    },
    () => {},
  );
export async function keepFiles(list: FileData[]) {
  await store.saveFiles(list);
  for (const f of list) stored.add(f.id);
}
export function release() {
  const used = new Set(scene.list().map(el => el.fileId));
  for (const id of images.keys()) if (!used.has(id)) images.delete(id);
  for (const id of files.keys()) if (!used.has(id) && stored.has(id)) files.delete(id);
  world.versions = [];
  world.previewed = null;
  aside.load([]);
  forgetInk();
}

export const usedFiles = (els: El[]) =>
  Object.fromEntries(
    els.flatMap(el => (el.fileId && files.has(el.fileId) ? [[el.fileId, files.get(el.fileId)!]] : [])),
  );
