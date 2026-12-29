import type { El, FileData, Pt } from '../types';
import type { Renderer } from '../render';
import type { Editor } from '../editor/editor';
import type { Env } from '../paint';
import type { Page, Version } from '../store';
import type { Link, Peer } from '../sync';
import { Scene } from '../scene';
import { View } from '../view';
import { union, bounds } from '../geom';
import { css, desk, setPage } from '../look';
import { get, say, set } from '../state';

export type Spot = [number, number, number];
interface World {
  link: Link | null;
  wallSpot: Spot | null;
  previewed: Version | null;
  versions: Pick<Version, 'id' | 'at'>[];
  pointer: Pt | null;
}
export const pages = new Map<string, Page>();
export const files = new Map<string, FileData>();
export const images = new Map<string, CanvasImageSource>();
export const peers = new Map<number, Peer>();
export const scene = new Scene(),
  wall = new Scene(),
  aside = new Scene();
export const view = new View(),
  wallView = new View(),
  asideView = new View();
export let shown = scene;
export let pageId = '';
export function setPageId(id: string) {
  pageId = id;
}
export let visit = 0;
export const arrive = () => ++visit;
export const world: World = {
  link: null,
  wallSpot: null,
  previewed: null,
  versions: [],
  pointer: null,
};
export let renderer: Renderer;
export let editor: Editor;
export function attach(drawer: Renderer, input: Editor) {
  renderer = drawer;
  editor = input;
}
export const CARD: Pt = [320, 200];
export const cardId = (page: string) => 'card-' + page;
export const current = () => pages.get(pageId)!;
export const live = () => [...pages.values()].filter(p => !p.deleted);
export const tags = () => [...new Set(live().flatMap(p => p.tags))].sort((a, b) => a.localeCompare(b));
const dated = (extra: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...extra, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const thisYear = dated({ weekday: 'short' }),
  earlier = dated({ year: 'numeric' });
export const when = (at: number) =>
  (new Date(at).getFullYear() === new Date().getFullYear() ? thisYear : earlier).format(at);
export const env: Env = {
  get: id => shown.get(id),
  image: id => images.get(id),
  background: '#ffffff',
  card: el => {
    const page = pages.get(el.customData?.page ?? ''),
      snap = el.customData?.snap;
    if (page) {
      const tag = get().tag;
      return { name: page.name, tags: page.tags, dim: !!tag && !page.tags.includes(tag) };
    }
    if (snap) {
      const name = snap === 'now' ? 'Now' : when(world.versions.find(v => v.id === snap)?.at ?? 0);
      return { name, tags: [], dim: false };
    }
  },
};
export const fail = (e: unknown) => say(e instanceof Error ? e.message : 'Something went wrong.', true);
export const run = (job: () => unknown) => {
  try {
    void Promise.resolve(job()).catch(fail);
  } catch (e) {
    fail(e);
  }
};

export const ground = (background: string) => {
  const bare = shown === scene || (shown === aside && get().mode === 'preview');
  env.background = css(background);
  setPage(bare ? env.background : desk());
  document.documentElement.style.setProperty('--page', bare ? env.background : 'var(--desk)');
};
export function show(next: Scene, camera: View, background = '#ffffff') {
  shown = next;
  editor.use(next);
  editor.view = camera;
  renderer.show(next, camera);
  ground(background);
}
export function goTo(camera: View, spot: Spot, glide = false) {
  if (glide) return camera.glide(spot);
  camera.set(...spot);
  renderer.redraw();
  return Promise.resolve();
}
export const fitted = (from = shown, camera = editor.view, limit = 1): Spot => {
  const list = from.list().filter((el: El) => el.type !== 'comment');
  return list.length ? camera.around(union(list.map(bounds)), limit) : [-camera.w / 2, -camera.h / 2, 1];
};
let awayTimer: ReturnType<typeof setTimeout> | undefined;
export function lookAway() {
  awayTimer ??= setTimeout(() => {
    awayTimer = undefined;
    const away = get().mode === 'page' && scene.order.length > 0 && !scene.any(view.area());
    if (away !== get().away) set({ away });
  }, 120);
}
export const titled = (name: string) => {
  document.title = `${name} · Canvas`;
};
export const pointerSpot = (): Pt => {
  const area = view.area(),
    p = world.pointer;
  return p && p[0] > area[0] && p[0] < area[2] && p[1] > area[1] && p[1] < area[3] ? p : editor.middle();
};
