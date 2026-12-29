import type { El, Pt } from '../types';
import type { Act, Editor, Move } from './editor';
import { bump } from '../scene';
import { get } from '../state';
import { asBox, bounds, contains, extent, inside, isLinear, union } from '../geom';
import { copyHere } from './arrange';
import { grip } from './handles';
import { bending, sizing, turning } from './resize';

function movable(ed: Editor) {
  const ids = ed.kids(ed.scene.selected);
  const goes = (el: El) => [el.startBinding, el.endBinding].every(b => !b || ids.has(b.elementId));
  const held = (el: El) => [el.startBinding, el.endBinding].some(b => b && ids.has(b.elementId));
  return [...ids]
    .map(id => ed.scene.get(id))
    .filter(
      (el): el is El =>
        !!el && !el.locked && !(el.containerId && ids.has(el.containerId)) && (!isLinear(el) || goes(el) || !held(el)),
    );
}

export function panning(ed: Editor, from: Pt, tall: boolean): Act {
  let last = from,
    moved = 0;
  ed.point('grabbing');
  return {
    move: (_, e) => {
      const px = ed.px(e);
      moved += Math.hypot(px[0] - last[0], px[1] - last[1]);
      ed.view.pan(tall ? 0 : last[0] - px[0], last[1] - px[1]);
      last = px;
    },
    up: p => {
      ed.point();
      if (tall && moved < 8 && !ed.onBelow(p, false)) {
        const el = ed.hit(p);
        if (el) ed.onOpen(el);
      }
    },
  };
}
export function selecting(ed: Editor, p: Pt, e: PointerEvent): Act {
  const mode = get().mode,
    pin = ed.pinAt(p);
  if (pin) return { move() {}, up: () => ed.onPin(pin.id) };
  const handle = mode === 'page' ? grip(ed, p, e.pointerType) : null;
  if (handle)
    return handle.kind === 'size'
      ? sizing(ed, p, handle)
      : handle.kind === 'turn'
        ? turning(ed, p)
        : bending(ed, handle);
  let el = ed.hit(p);
  const picked = ed.scene.selected;
  if (
    !el &&
    picked.size > 1 &&
    inside({ type: 'rectangle', angle: 0, ...asBox(union([...picked].map(id => bounds(ed.scene.get(id)!)))) } as El, p)
  )
    el = ed.scene.get([...picked][0]!);
  else if (!el && picked.size === 1) {
    const one = ed.scene.get([...picked][0]!);
    if (one && !one.points && one.type !== 'frame' && inside(one, p)) el = one;
  }
  if (!el) return boxing(ed, p, e.shiftKey);
  const ids = ed.whole(el),
    had = picked.has(el.id);
  if (!had) ed.scene.select(e.shiftKey ? [...picked, ...ids] : ids);
  const drag = dragging(ed, p, e.altKey && mode === 'page');
  return {
    move: drag.move,
    up: q => {
      const moved = drag.up(q);
      if (!moved && had && e.shiftKey) ed.scene.select([...picked].filter(id => !ids.includes(id)));
      else if (!moved && had && picked.size > ids.length) ed.scene.select(ids);
    },
  };
}
function boxing(ed: Editor, p: Pt, add: boolean): Act {
  const before = add ? [...ed.scene.selected] : [];
  if (!add) {
    ed.inGroup = null;
    ed.scene.select([]);
  }
  return {
    move: q => {
      ed.marquee = extent([p, q]);
      const ids = new Set(before);
      for (const id of ed.scene.near(ed.marquee)) {
        const el = ed.scene.get(id)!;
        if (!el.locked && !el.containerId && el.type !== 'comment' && contains(ed.marquee, bounds(el)))
          for (const g of el.groupIds.length ? ed.whole(el) : [id]) ids.add(g);
      }
      if (ids.size !== ed.scene.selected.size || [...ids].some(id => !ed.scene.selected.has(id))) ed.scene.select(ids);
      ed.renderer.touch();
    },
    up: () => {
      ed.marquee = null;
      ed.renderer.touch();
    },
    stop: () => {
      ed.marquee = null;
    },
  };
}
function dragging(ed: Editor, p: Pt, copy: boolean) {
  let moving: El[] = [],
    live = false,
    ghost = false,
    offset: Pt = [0, 0];
  const start = () => {
    live = true;
    ed.scene.begin();
    if (copy) copyHere(ed, 0, 0);
    moving = movable(ed);
    const all = ed.closure(moving.map(el => el.id));
    ghost = moving.length > 400;
    if (ghost) ed.renderer.haunt(all);
    else ed.renderer.lift(all);
  };
  const free = (el: El, ids: Set<string>): Partial<El> =>
    isLinear(el) &&
    ((el.startBinding && !ids.has(el.startBinding.elementId)) || (el.endBinding && !ids.has(el.endBinding.elementId)))
      ? { startBinding: null, endBinding: null }
      : {};
  const commit = () => {
    const ids = new Set(moving.map(el => el.id));
    ed.scene.update(
      moving.map(o => bump(ed.scene.get(o.id) ?? o, { x: o.x + offset[0], y: o.y + offset[1], ...free(o, ids) })),
    );
  };
  return {
    move: (q: Pt, e: Move) => {
      offset = [q[0] - p[0], q[1] - p[1]];
      if (!live) {
        if (Math.hypot(...offset) * ed.view.z < 4) return;
        start();
      }
      if (e.shiftKey) offset = Math.abs(offset[0]) > Math.abs(offset[1]) ? [offset[0], 0] : [0, offset[1]];
      if (ghost) {
        ed.renderer.ghost!.dx = offset[0];
        ed.renderer.ghost!.dy = offset[1];
        ed.renderer.touch();
      } else commit();
    },
    up: (_: Pt) => {
      if (!live) return false;
      if (ghost) commit();
      ed.reframe(moving.map(el => el.id));
      ed.scene.end();
      if (ghost) {
        ed.renderer.drop();
        ed.renderer.refresh();
      } else ed.renderer.drop();
      return true;
    },
  };
}
