import type { Box, El, Pt } from '../types';
import type { View } from '../view';
import type { Page } from '../store';
import { bounds, overlaps } from '../geom';
import { create } from '../files';
import { clip } from '../paint';
import { UI } from '../look';
import { get, set } from '../state';
import {
  CARD,
  cardId,
  editor,
  fitted,
  goTo,
  live,
  pages,
  renderer,
  run,
  show,
  pageId,
  shown,
  aside,
  asideView,
  view,
  wall,
  wallView,
  world,
  type Spot,
  arrive,
  visit,
} from './world';
import { flush } from './saving';
import { leaveThumb, loadThumbs } from './thumbs';
import { inOrder, newPage, openPage } from './pages';
import { preview } from './history';

export async function overview() {
  if (get().mode === 'overview') return leave();
  const mine = arrive();
  editor.stop();
  editor.text.finish();
  editor.pick('select');
  const from = get().mode;
  if (from === 'page') {
    leaveThumb();
    await flush();
    if (mine !== visit) return;
    editor.stop();
    editor.text.finish();
  }
  set({ mode: 'overview', panel: null, tag: null, name: 'Pages', thread: null, note: null });
  const small = editor.narrow();
  if (small) layPhone();
  const cards = small ? aside : wall,
    camera = small ? asideView : wallView;
  show(cards, camera);
  cards.select([cardId(pageId)]);
  const card = cards.get(cardId(pageId)),
    goal: Spot = small ? [0, -74, 1] : [...(world.wallSpot ?? fitted(wall, wallView))];
  if (!small && card) {
    const seen: Box = [goal[0], goal[1], goal[0] + camera.w / goal[2], goal[1] + camera.h / goal[2]];
    if (!overlaps(bounds(card), seen)) goal.splice(0, 3, ...camera.around(bounds(card), goal[2]));
  }
  goTo(camera, goal);
  void loadThumbs();
  if (card && from === 'page') {
    camera.set(...cover(camera, card));
    await camera.glide(goal);
  }
  set({ empty: !live().length });
}
const cover = (camera: View, card: El): Spot => {
  const z = Math.max(camera.w / card.width, camera.h / card.height);
  return [card.x + card.width / 2 - camera.w / z / 2, card.y + card.height / 2 - camera.h / z / 2, z];
};
export function layPhone() {
  const w = (view.w - 32) / 2,
    h = (w * CARD[1]) / CARD[0],
    list = inOrder(),
    keys = wall.list().map(el => el.index);
  aside.load(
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
export const clampPhone = () => {
  if (get().mode !== 'overview' || shown !== aside) return;
  const end = Math.max(0, ...aside.list().map(el => el.y + el.height + 90)),
    low = -74,
    high = Math.max(low, end - asideView.h);
  asideView.x = 0;
  asideView.z = 1;
  asideView.y = Math.max(low, Math.min(high, asideView.y));
};
export async function leave(id = pageId) {
  if (!pages.has(id) || pages.get(id)!.deleted) id = live()[0]?.id ?? '';
  if (!id) return newPage();
  if (shown === wall) world.wallSpot = [wallView.x, wallView.y, wallView.z];
  const card = shown.get(cardId(id)),
    camera = editor.view,
    tag = get().tag;
  if (card) await camera.glide(cover(camera, card));
  await openPage(id);
  set({ tag });
}
export function enter(el: El) {
  const page = el.customData?.page,
    snap = el.customData?.snap;
  if (page) run(() => leave(page));
  else if (snap === 'now') run(() => openPage(pageId));
  else if (snap) run(() => preview(snap));
}
export const chosen = () =>
  shown
    .picked()
    .map(el => pages.get(el.customData?.page ?? ''))
    .filter((p): p is Page => !!p);
export function showTag(tag: string | null) {
  set({ tag: get().tag === tag ? null : tag });
  renderer.refresh();
}
const ruler = document.createElement('canvas').getContext('2d')!;
export function below(p: Pt, twice: boolean) {
  const el = shown
      .list()
      .find(o => p[0] >= o.x && p[0] <= o.x + o.width && p[1] > o.y + o.height + 4 && p[1] < o.y + o.height + 54),
    page = el && pages.get(el.customData?.page ?? '');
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
  shown.select([el.id]);
  if (twice) set({ panel: 'rename' });
  return true;
}
