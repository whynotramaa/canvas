import type { El } from '../types';
import type { Page } from '../store';
import type { Hooks, Message, Meta } from '../sync';
import { fromPeer } from '../clean';
import { COLORS, swatch, theme, UI, type Color } from '../look';
import * as store from '../store';
import { get, say, set } from '../state';
import {
  current,
  editor,
  files,
  images,
  peers,
  renderer,
  scene,
  show,
  titled,
  view,
  world,
  pageId,
  shown,
} from './world';
import { fetchImages, keepFiles, need, usedFiles } from './media';
import { savePageChange } from './saving';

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
let touched = new Map<string, El>(),
  changed = new Map<string, El>(),
  sendTimer: ReturnType<typeof setTimeout> | undefined,
  peerAt = 0;
export function broadcast(els: El[]) {
  if (!world.link) return;
  for (const el of els) {
    touched.set(el.id, el);
    changed.set(el.id, el);
  }
  sendTimer ??= setTimeout(() => {
    sendTimer = undefined;
    const hold = editor.busy,
      list = [...(hold ? changed : touched).values()];
    changed = new Map();
    if (!hold) touched = new Map();
    world.link?.send({ els: list, files: hold ? undefined : Object.values(usedFiles(list)) }, hold);
    if (hold) broadcast([]);
  }, 60);
}
export function tellPeer(force = false) {
  const { link, pointer } = world;
  if (!link || !pointer || (!force && performance.now() - peerAt < 50)) return;
  peerAt = performance.now();
  link.send({ peer: { name: me.name || 'Guest', color: me.color, x: pointer[0], y: pointer[1] } }, true);
}
export function disconnect() {
  world.link?.close();
  world.link = null;
  peers.clear();
}
export const sendMeta = (page: Page) => world.link?.send({ meta: metaOf(page) });
function takeMeta(page: Page, meta: Meta) {
  const { name, background, at } = meta;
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
  void savePageChange(page);
}
function take(page: Page, message: Message) {
  if (pageId !== page.id) return;
  if (message.files) {
    const pictures = message.files.filter(
      f => typeof f?.id === 'string' && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:image/'),
    );
    for (const f of pictures) files.set(f.id, f);
    void keepFiles(pictures).catch(() => {});
    for (const f of pictures) images.delete(f.id);
    fetchImages(scene.list());
  }
  if (message.els) {
    const got = scene.receive(message.els.flatMap(fromPeer));
    fetchImages(got);
  }
  if (message.meta && message.meta.at > (page.named ?? page.created)) takeMeta(page, message.meta);
}

function hooks(page: Page): Hooks {
  return {
    take: m => take(page, m),
    peer: (id, p) => {
      if (p) peers.set(id, p);
      else peers.delete(id);
      renderer.touch();
    },
    people: n => set({ people: n }),
    status: status => {
      if (pageId !== page.id) return;
      if (status === 'gone') {
        say('This link no longer works. The page is still saved in this browser.', true);
        delete page.room;
        void store.savePage(page);
        world.link?.close();
        world.link = null;
        set({ shared: 'off', people: 0 });
        return;
      }
      if (status === 'full') {
        say('The shared page is full. Your changes stay in this browser and are not sent.', true);
        world.link?.close();
        world.link = null;
        set({ shared: 'off', people: 0 });
        return;
      }
      if (status !== 'on') peers.clear();
      set({ shared: status });
    },
    fail: locked => {
      if (pageId !== page.id) return;
      if (!locked) return say('Some shared changes could not be read or sent. Your drawing is still saved here.', true);
      say('This link cannot read the shared page, so your changes stay in this browser and are not sent.', true);
      set({ shared: 'off', people: 0 });
    },
    all: () => ({
      els: [...scene.byId.values()],
      files: Object.values(usedFiles(scene.list())),
      ...((page.room?.owner || page.named) && { meta: metaOf(page) }),
    }),
  };
}

export async function connect(page: Page) {
  if (!SHARE_URL || !page.room) return;
  const { Link } = await import('../sync');
  if (pageId !== page.id) return;
  world.link?.close();
  world.link = new Link(SHARE_URL, page.room.id, page.room.key, hooks(page));
}
export async function share() {
  const page = current();
  if (page.room) return;
  if (!SHARE_URL) throw new Error('Sharing is not set up on this site.');
  const { openRoom, secret } = await import('../sync'),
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
    const { closeRoom } = await import('../sync');
    world.link?.close();
    world.link = null;
    await closeRoom(SHARE_URL, room.id, room.owner).catch(async e => {
      await connect(page);
      throw e;
    });
  }
  disconnect();
  delete page.room;
  await store.savePage(page);
  set({ shared: 'off', people: 0, epoch: get().epoch + 1 });
}
export function drawPeers(ctx: CanvasRenderingContext2D) {
  if (shown !== scene) return;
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
}
