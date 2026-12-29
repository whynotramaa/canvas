import type { Scene } from '../scene';
import type { View } from '../view';
import type { Page } from '../store';
import { Renderer } from '../render';
import { Editor } from '../editor/editor';
import { remove } from '../editor/arrange';
import { follow } from '../links';
import { forgetMetrics } from '../text';
import { forgetInk } from '../paint';
import * as store from '../store';
import { get, say, set } from '../state';
import {
  aside,
  asideView,
  attach,
  cardId,
  editor,
  env,
  fail,
  goTo,
  live,
  lookAway,
  pages,
  peers,
  pageId,
  setPageId,
  shown,
  renderer,
  run,
  scene,
  show,
  view,
  wall,
  wallView,
  world,
} from './world';
import { fetchImages } from './media';
import { flush, forgetUnsaved, idle, queue, queueView } from './saving';
import { addCard, make, openPage, unused } from './pages';
import { below, clampPhone, enter } from './overview';
import { addImages, copyData, pasteText } from './paste';
import { choose, openFile } from './board';
import { broadcast, drawPeers, tellPeer } from './share';
import { watchTheme } from './theme';

async function join(hash: string) {
  const m = hash.match(/^#([\w-]{16,64})\.([\w-]{20,64})$/);
  if (!m) return false;
  window.history.replaceState(null, '', location.pathname + location.search);
  if (!SHARE_URL) {
    say('Sharing is not set up on this site.', true);
    return false;
  }
  const old = live().find(p => p.room?.id === m[1]);
  const room = { id: m[1]!, key: m[2]! };
  await openPage((old ?? (await make(unused('Shared page'), { created: 0, room }))).id);
  return true;
}
function wire(board: Scene, camera: View) {
  board.follow = follow(board);
  board.onSelect = () => {
    if (shown !== board) return;
    const past = get().mode === 'overview' ? wall : board;
    set({ picked: get().mode === 'page' ? editor.style.summary() : null, undo: past.canUndo, redo: past.canRedo });
    renderer.touch();
  };
  camera.onChange = () => {
    if (editor.view !== camera) return;
    clampPhone();
    renderer.moved();
    editor.text.place();
    lookAway();
    set({ zoom: Math.round(camera.z * 100) / 100 });
    if (board === scene && get().mode === 'page') queueView();
    if (get().thread || get().panel === 'tags' || get().panel === 'rename') set({ epoch: get().epoch + 1 });
  };
}
function wirePage() {
  scene.onChange = (boxes, els, source) => {
    if (source === 'load') editor.pins.clear();
    for (const el of els) if (el.isDeleted) forgetInk(el.id);
    for (const el of els)
      if (el.type === 'comment')
        if (el.isDeleted) editor.pins.delete(el.id);
        else editor.pins.add(el.id);
    if (source !== 'load') {
      if (shown === scene) renderer.changed(boxes, els);
      if (pageId) queue(els);
      if (source === 'local') broadcast(els);
      if (source === 'remote' && get().thread) set({ epoch: get().epoch + 1 });
      set({ empty: !scene.order.length });
      lookAway();
    }
  };
}
function wireWall() {
  wall.onChange = (boxes, els, source) => {
    if (shown === wall) renderer.changed(boxes, els);
    if (source !== 'local') return;
    for (const el of els) {
      const page = pages.get(el.customData?.page ?? '');
      if (page && !!page.deleted !== el.isDeleted) {
        if (el.isDeleted) page.deleted = Date.now();
        else delete page.deleted;
        void store.savePage(page).catch(fail);
      }
    }
    set({ empty: get().mode === 'overview' && !live().length });
    void store.saveElements('overview', els).catch(fail);
  };
}
function wireEditor() {
  editor.onOpen = enter;
  editor.onBelow = below;
  editor.onPin = id => {
    set({ thread: id, panel: 'comment' });
    renderer.touch();
  };
  editor.onImage = () => choose('image/*', addImages);
  editor.onPointer = p => {
    if (shown === scene) {
      world.pointer = p;
      tellPeer();
    }
  };
  editor.extras = drawPeers;
  renderer.busy = () => peers.size > 0 || editor.shows;
}
function wirePageLife() {
  document.fonts.addEventListener('loadingdone', () => {
    forgetMetrics();
    renderer.refresh();
    editor.text.place();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      editor.text.finish();
      void flush();
    }
  });
  window.addEventListener('pagehide', () => void flush());
}
function wireClipboard() {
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
    remove(editor);
  });
  document.addEventListener('paste', e => {
    if (typing(e) || get().mode !== 'page') return;
    e.preventDefault();
    const list = [...e.clipboardData!.files].filter(f => f.type.startsWith('image/')),
      text = e.clipboardData!.getData('text/plain');
    run(() => (list.length ? addImages(list) : pasteText(text)));
  });
}
function wireFiles() {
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
}
function takeStored(page: string, meta: Page) {
  pages.set(
    page,
    page === pageId
      ? Object.assign(pages.get(page) ?? meta, {
          name: meta.name,
          tags: meta.tags,
          named: meta.named,
          room: meta.room,
          deleted: meta.deleted,
        })
      : meta,
  );
  if (page === pageId && get().mode === 'page') {
    const p = pages.get(page)!;
    if (p.background !== meta.background) {
      p.background = meta.background;
      show(scene, view, p.background);
      renderer.redraw();
    }
    set({ name: meta.name });
  }
}
function wireTabs() {
  store.listen(({ page, els, meta }) => {
    if (page === 'overview') {
      if (els) wall.receive(els);
      return;
    }
    if (meta) takeStored(page, meta);
    if (els && page === pageId) {
      const got = scene.receive(els);
      forgetUnsaved(got);
      fetchImages(got);
    }
  });
}
export function mount(host: HTMLElement) {
  watchTheme();
  const drawer = new Renderer(host, scene, view, env);
  attach(drawer, new Editor(host, scene, view, drawer));
  wire(scene, view);
  wire(wall, wallView);
  wire(aside, asideView);
  wirePage();
  wireWall();
  wireEditor();
  wirePageLife();
  wireClipboard();
  wireFiles();
  wireTabs();
}
async function lastPage() {
  let last = '';
  try {
    last = localStorage.getItem('canvas-page') ?? '';
  } catch {}
  const page = pages.get(last)?.deleted ? undefined : pages.get(last);
  return page ?? live().sort((a, b) => b.edited - a.edited)[0] ?? (await make('Untitled').catch(() => live()[0]!));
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
  const first = await lastPage();
  await openPage(first.id).catch(() => {
    setPageId(first.id);
    set({ name: first.name, empty: true });
    goTo(view, [-view.w / 2, -view.h / 2, 1]);
  });
  idle(() => store.clean());
}
