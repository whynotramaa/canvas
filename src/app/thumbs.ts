import type { El } from '../types';
import type { Page } from '../store';
import { bounds, union } from '../geom';
import { css, theme } from '../look';
import { forgetInk, picture } from '../paint';
import * as store from '../store';
import { get } from '../state';
import { cardId, editor, env, images, live, pages, renderer, scene, wall, aside, pageId, shown } from './world';
import { need } from './media';
import { hasUnsaved } from './saving';

const thumbKey = (id: string) => id + (theme.dark ? '|dark|neat' : '|light|neat');
export const drawThumb = (els: El[], background: string) => {
  const map = new Map(els.map(el => [el.id, el])),
    cards = els.filter(el => !el.isDeleted && el.type !== 'comment'),
    box = union(cards.map(bounds)),
    pad = Math.max(box[2] - box[0], (box[3] - box[1]) * 1.6, 300) * 0.07,
    canvas = picture(
      cards,
      [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad],
      640,
      400,
      { ...env, get: id => map.get(id), background: css(background) },
      css(background),
    );
  for (const el of cards) if (!scene.byId.has(el.id)) forgetInk(el.id);
  return canvas;
};
const blobOf = (c: HTMLCanvasElement) => new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.85));
export const thumbStamps = new Map<string, number>();
export function leaveThumb() {
  const page = pages.get(pageId);
  if (!page) return;
  const canvas = drawThumb(scene.list(), page.background),
    key = thumbKey(page.id);
  images.set('page:' + page.id, canvas);
  thumbStamps.set(key, page.edited);
  void blobOf(canvas)
    .then(b => b && store.saveThumb(key, page.edited, b))
    .catch(() => {});
}
async function loadThumb(page: Page): Promise<void> {
  const key = thumbKey(page.id);
  if (thumbStamps.get(key) === page.edited && images.has('page:' + page.id)) return;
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
  thumbStamps.set(key, page.edited);
}
export async function loadThumbs() {
  for (const page of live()) {
    if (get().mode !== 'overview') return;
    const had = thumbStamps.get(thumbKey(page.id)) === page.edited;
    await loadThumb(page).catch(() => {});
    const box = wall.box.get(cardId(page.id));
    if (!had && box && shown !== aside) renderer.changed([box], []);
    if (!had && editor.narrow()) renderer.refresh();
  }
}
export async function thumbUrl(page: Page) {
  const current = page.id === pageId && get().mode === 'page';
  if (current && (hasUnsaved() || thumbStamps.get(thumbKey(page.id)) !== page.edited)) leaveThumb();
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
