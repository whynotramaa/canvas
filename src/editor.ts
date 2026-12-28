import { generateKeyBetween } from 'fractional-indexing';
import type { Box, El, Pt } from './types';
import { bump, Scene, uid } from './scene';
import type { View } from './view';
import type { Renderer } from './render';
import {
  bounds,
  center,
  contains,
  extent,
  grow,
  inside,
  isLinear,
  isShape,
  localBox,
  midpoint,
  outline,
  overlaps,
  touches,
  trace,
  turn,
  union,
} from './geom';
import {
  accent,
  colorOf,
  css,
  fill,
  fontCss,
  fontNumber,
  faint,
  fontOf,
  FONTS,
  MARKER,
  page,
  pathOf,
  sloppy,
  slopOf,
  stroke,
  styled,
  styleOf,
  widthOf,
  type Color,
  type FontGroup,
  type Path,
  type Slop,
  type Style,
} from './look';
import { bindTo, cornered, fitBox, reroute, straighten, target, withPoints, worldPoints } from './links';
import { flow, LINE, room, settle, SIZES } from './text';
import { create } from './files';
import { UI } from './paint';
import { closed } from './ink';
import { get, set, type Ends, type Picked, type Tool } from './state';

type Move = PointerEvent | MouseEvent;
interface Act {
  move(p: Pt, e: Move): void;
  up(p: Pt, e: Move): void;
  stop?(): void;
}
type Grip =
  | { kind: 'size'; x: -1 | 0 | 1; y: -1 | 0 | 1 }
  | { kind: 'turn' }
  | { kind: 'point'; i: number }
  | { kind: 'mid'; i: number };
interface Defaults {
  color: Color;
  fill: 'none' | 'solid' | 'hatch';
  back: string | null;
  wobble: Slop;
  style: Style;
  path: Path | null;
  ends: Ends;
  width: number;
  font: string;
  size: number;
}
const after = (key: string) => generateKeyBetween(key, null);
export const WIDTHS = [1, 2, 4];
const EDGE = 4;
const TURN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path id="a" d="M19 12a7 7 0 1 1-2.500-5.400M17 3v4h-4" stroke="white" stroke-width="4"/><path d="M19 12a7 7 0 1 1-2.500-5.400M17 3v4h-4" stroke="black" stroke-width="1.800"/></svg>')}") 12 12, crosshair`;

export class Editor {
  tool: Tool = 'select';
  next: Defaults = {
    color: 'ink',
    fill: 'none',
    back: null,
    wobble: 0,
    style: 'pencil',
    path: null,
    ends: 'arrow',
    width: 2,
    font: 'Gaegu',
    size: 16,
  };
  space = false;
  inGroup: string | null = null;
  pins = new Set<string>();
  extras: (ctx: CanvasRenderingContext2D) => void = () => {};
  onPointer: (p: Pt) => void = () => {};
  onOpen: (el: El) => void = () => {};
  onBelow: (p: Pt, twice: boolean) => boolean = () => false;
  onPin: (id: string) => void = () => {};
  onImage: () => void = () => {};
  onLook: () => void = () => {};
  private act: Act | null = null;
  private marquee: Box | null = null;
  private aimed: El | null = null;
  private touchesAt = new Map<number, Pt>();
  private pinch: { d: number; m: Pt } | null = null;
  private box = document.createElement('textarea');
  private edit: { id: string; host: string | null; fresh: boolean } | null = null;
  private last = { t: 0, x: 0, y: 0 };

  constructor(
    public host: HTMLElement,
    public scene: Scene,
    public view: View,
    public renderer: Renderer,
  ) {
    try {
      Object.assign(this.next, JSON.parse(localStorage.getItem('canvas-next') ?? '{}'));
    } catch {}
    this.box.className = 'write';
    this.box.spellcheck = false;
    this.box.setAttribute('aria-label', 'Text');
    this.box.addEventListener('input', () => this.typed());
    this.box.addEventListener('blur', () => this.finish());
    this.box.addEventListener('keydown', e => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        this.finish();
        this.host.focus();
      }
    });
    host.append(this.box);
    host.addEventListener('pointerdown', e => this.down(e));
    host.addEventListener('pointermove', e => this.hover(e));
    host.addEventListener('pointerup', e => this.up(e));
    host.addEventListener('pointercancel', e => {
      this.touchesAt.delete(e.pointerId);
      this.stop();
    });
    host.addEventListener('dblclick', e => this.twice(e));
    host.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (get().mode !== 'page') return;
      const el = this.hit(this.at(e));
      if (el && !this.scene.selected.has(el.id)) this.scene.select(this.whole(el));
      if (this.scene.selected.size) set({ panel: 'more' });
    });
    host.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        const unit = e.deltaMode ? 16 : 1,
          [px, py] = this.px(e);
        if (get().mode === 'overview' && this.narrow()) this.view.pan(0, e.deltaY * unit);
        else if (e.ctrlKey || e.metaKey)
          this.view.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.01), px, py);
        else if (e.shiftKey && !e.deltaX) this.view.pan(e.deltaY * unit, 0);
        else this.view.pan(e.deltaX * unit, e.deltaY * unit);
      },
      { passive: false },
    );
    renderer.overlay = ctx => this.draw(ctx);
  }
  narrow() {
    return this.view.w <= 720;
  }
  px(e: { clientX: number; clientY: number }): Pt {
    const r = this.host.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  at(e: { clientX: number; clientY: number }): Pt {
    return this.view.world(...this.px(e));
  }
  use(scene: Scene) {
    this.stop();
    this.scene = scene;
    this.inGroup = null;
    this.aimed = null;
  }
  pick(tool: Tool) {
    this.finish();
    if (tool === 'image') {
      this.onImage();
      return;
    }
    this.tool = tool;
    if (tool !== 'select' && tool !== 'hand') this.scene.select([]);
    set({ tool, panel: null });
    this.point();
  }
  private point(over?: string) {
    this.host.style.cursor =
      over ??
      (this.space || this.tool === 'hand'
        ? 'grab'
        : this.tool === 'select'
          ? 'default'
          : this.tool === 'text'
            ? 'text'
            : 'crosshair');
  }
  hold(on: boolean) {
    if (this.space !== on) {
      this.space = on;
      this.point();
    }
  }

  private down(e: PointerEvent) {
    if (e.target === this.box) return;
    this.finish();
    this.host.focus({ preventScroll: true });
    set({ panel: null, thread: null });
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {}
    const px = this.px(e),
      p = this.view.world(...px),
      mode = get().mode;
    if (e.pointerType === 'touch') {
      this.touchesAt.set(e.pointerId, px);
      if (this.touchesAt.size === 2) {
        this.stop();
        const [a, b] = [...this.touchesAt.values()] as [Pt, Pt];
        this.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
        return;
      }
      if (this.touchesAt.size > 2) return;
    }
    if (e.button === 2) return;
    const flat = mode === 'overview' && this.narrow();
    if (mode === 'overview' && !flat && !e.button && this.onBelow(p, false)) return;
    if (e.button === 1 || this.space || this.tool === 'hand' || mode === 'preview' || flat) {
      this.act = this.panning(px, flat);
      return;
    }
    if (e.button) return;
    if (mode !== 'page' || this.tool === 'select') {
      this.act = this.selecting(p, e);
      return;
    }
    if (this.tool === 'eraser') this.act = this.erasing(p);
    else if (this.tool === 'pencil') this.act = this.drawing(p, e);
    else if (this.tool === 'text')
      this.act = {
        move() {},
        up: () => {
          this.writeAt(p);
        },
      };
    else if (this.tool === 'arrow' || this.tool === 'line') this.act = this.joining(p, this.tool);
    else this.act = this.shaping(p, this.tool);
  }
  private hover(e: PointerEvent) {
    const px = this.px(e),
      p = this.view.world(...px);
    this.onPointer(p);
    if (this.touchesAt.has(e.pointerId)) this.touchesAt.set(e.pointerId, px);
    if (this.pinch) {
      if (this.touchesAt.size < 2) return;
      const [a, b] = [...this.touchesAt.values()] as [Pt, Pt],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1,
        m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      this.view.pan(this.pinch.m[0] - m[0], this.pinch.m[1] - m[1]);
      if (!(get().mode === 'overview' && this.narrow())) this.view.zoom(d / this.pinch.d, m[0], m[1]);
      this.pinch = { d, m };
      return;
    }
    if (this.act) {
      this.act.move(p, e);
      return;
    }
    if (e.pointerType === 'touch') return;
    if (this.tool === 'arrow' || this.tool === 'line') {
      const t = target(this.scene, p, 10 / this.view.z, new Set()) ?? null;
      if (t !== this.aimed) {
        this.aimed = t;
        this.renderer.touch();
      }
    }
    if (this.tool !== 'select' || this.space || get().mode === 'preview') return;
    const grip = get().mode === 'page' ? this.grip(p, 'mouse') : null;
    this.point(
      grip
        ? this.cursorFor(grip)
        : this.pinAt(p)
          ? 'pointer'
          : this.hit(p)
            ? get().mode === 'page'
              ? 'move'
              : 'pointer'
            : undefined,
    );
  }
  private up(e: PointerEvent) {
    this.touchesAt.delete(e.pointerId);
    if (this.pinch) {
      if (this.touchesAt.size < 2) this.pinch = null;
      if (this.touchesAt.size) return;
    }
    const act = this.act;
    this.act = null;
    act?.up(this.at(e), e);
    if (e.pointerType === 'touch' && act) {
      const px = this.px(e),
        near = Math.hypot(px[0] - this.last.x, px[1] - this.last.y) < 24;
      if (near && e.timeStamp - this.last.t < 350) {
        this.last.t = 0;
        this.twice(e);
      } else this.last = { t: e.timeStamp, x: px[0], y: px[1] };
    }
  }
  stop() {
    const act = this.act;
    this.act = null;
    this.marquee = null;
    this.aimed = null;
    if (act) {
      act.stop?.();
      this.scene.cancel();
      this.renderer.drop();
    }
  }
  get shows() {
    return this.scene.selected.size > 0 || !!this.marquee || !!this.aimed || this.pins.size > 0;
  }
  get busy() {
    return !!this.act;
  }
  private panning(from: Pt, tall: boolean): Act {
    let last = from,
      moved = 0;
    this.point('grabbing');
    return {
      move: (_, e) => {
        const px = this.px(e);
        moved += Math.hypot(px[0] - last[0], px[1] - last[1]);
        this.view.pan(tall ? 0 : last[0] - px[0], last[1] - px[1]);
        last = px;
      },
      up: p => {
        this.point();
        if (tall && moved < 8 && !this.onBelow(p, false)) {
          const el = this.hit(p);
          if (el) this.onOpen(el);
        }
      },
    };
  }

  pinAt(p: Pt): El | undefined {
    if (get().mode !== 'page') return;
    for (const id of this.pins) {
      const el = this.scene.get(id);
      if (el && Math.hypot(el.x - p[0], el.y - p[1] - 16 / this.view.z) < 16 / this.view.z) return el;
    }
  }
  hit(p: Pt, solid = false): El | undefined {
    const reach = 7 / this.view.z,
      ids = this.scene.near(grow([p[0], p[1], p[0], p[1]], reach + 6));
    for (let i = ids.length - 1; i >= 0; i--) {
      const el = this.scene.get(ids[i]!)!;
      if (el.locked || el.type === 'comment' || !touches(el, p, reach, solid)) continue;
      return el.containerId ? (this.scene.get(el.containerId) ?? el) : el;
    }
  }
  whole(el: El): string[] {
    const group = el.groupIds.at(-1);
    if (!group || this.inGroup === group) return [el.id];
    return this.scene
      .list()
      .filter(o => o.groupIds.includes(group) && !o.containerId)
      .map(o => o.id);
  }
  private closure(ids: Iterable<string>) {
    const all = new Set<string>(),
      queue = [...ids];
    while (queue.length) {
      const id = queue.pop()!;
      if (all.has(id)) continue;
      all.add(id);
      for (const link of this.scene.links.get(id) ?? []) queue.push(link);
    }
    return all;
  }
  private kids(ids: Set<string>) {
    const frames = [...ids].filter(id => this.scene.get(id)?.type === 'frame');
    if (!frames.length) return ids;
    const out = new Set(ids);
    for (const el of this.scene.list())
      if (el.frameId && frames.includes(el.frameId) && !el.containerId) out.add(el.id);
    return out;
  }

  private selecting(p: Pt, e: PointerEvent): Act {
    const mode = get().mode,
      pin = this.pinAt(p);
    if (pin) return { move() {}, up: () => this.onPin(pin.id) };
    const grip = mode === 'page' ? this.grip(p, e.pointerType) : null;
    if (grip)
      return grip.kind === 'size' ? this.sizing(p, grip) : grip.kind === 'turn' ? this.turning(p) : this.bending(grip);
    let el = this.hit(p);
    const picked = this.scene.selected;
    if (
      !el &&
      picked.size > 1 &&
      inside(
        { ...create('rectangle', {}), ...this.asBox(union([...picked].map(id => bounds(this.scene.get(id)!)))) },
        p,
      )
    )
      el = this.scene.get([...picked][0]!);
    else if (!el && picked.size === 1) {
      const one = this.scene.get([...picked][0]!);
      if (one && !one.points && one.type !== 'frame' && inside(one, p)) el = one;
    }
    if (!el) return this.boxing(p, e.shiftKey);
    const ids = this.whole(el),
      had = picked.has(el.id);
    if (!had) this.scene.select(e.shiftKey ? [...picked, ...ids] : ids);
    const drag = this.dragging(p, e.altKey && mode === 'page');
    return {
      move: drag.move,
      stop: drag.stop,
      up: q => {
        const moved = drag.up(q);
        if (!moved && had && e.shiftKey) this.scene.select([...picked].filter(id => !ids.includes(id)));
        else if (!moved && had && picked.size > ids.length) this.scene.select(ids);
      },
    };
  }
  private asBox = (b: Box) => ({ x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1] });
  private boxing(p: Pt, add: boolean): Act {
    const before = add ? [...this.scene.selected] : [];
    if (!add) {
      this.inGroup = null;
      this.scene.select([]);
    }
    return {
      move: q => {
        this.marquee = extent([p, q]);
        const ids = new Set(before);
        for (const id of this.scene.near(this.marquee)) {
          const el = this.scene.get(id)!;
          if (!el.locked && !el.containerId && el.type !== 'comment' && contains(this.marquee, bounds(el)))
            for (const g of el.groupIds.length ? this.whole(el) : [id]) ids.add(g);
        }
        if (ids.size !== this.scene.selected.size || [...ids].some(id => !this.scene.selected.has(id)))
          this.scene.select(ids);
        this.renderer.touch();
      },
      up: () => {
        this.marquee = null;
        this.renderer.touch();
      },
      stop: () => {
        this.marquee = null;
      },
    };
  }
  private dragging(p: Pt, copy: boolean) {
    let moving: El[] = [],
      live = false,
      ghost = false,
      d: Pt = [0, 0];
    const start = () => {
      live = true;
      this.scene.begin();
      if (copy) this.copyHere(0, 0);
      const ids = this.kids(this.scene.selected);
      const goes = (el: El) => [el.startBinding, el.endBinding].every(b => !b || ids.has(b.elementId));
      const held = (el: El) => [el.startBinding, el.endBinding].some(b => b && ids.has(b.elementId));
      moving = [...ids]
        .map(id => this.scene.get(id))
        .filter(
          (el): el is El =>
            !!el &&
            !el.locked &&
            !(el.containerId && ids.has(el.containerId)) &&
            (!isLinear(el) || goes(el) || !held(el)),
        );
      const all = this.closure(moving.map(el => el.id));
      ghost = moving.length > 400;
      if (ghost) this.renderer.haunt(all);
      else this.renderer.lift(all);
    };
    const free = (el: El, ids: Set<string>): Partial<El> =>
      isLinear(el) &&
      ((el.startBinding && !ids.has(el.startBinding.elementId)) || (el.endBinding && !ids.has(el.endBinding.elementId)))
        ? { startBinding: null, endBinding: null }
        : {};
    const commit = () => {
      const ids = new Set(moving.map(el => el.id));
      this.scene.update(
        moving.map(o => bump(this.scene.get(o.id) ?? o, { x: o.x + d[0], y: o.y + d[1], ...free(o, ids) })),
      );
    };
    return {
      move: (q: Pt, e: Move) => {
        d = [q[0] - p[0], q[1] - p[1]];
        if (!live) {
          if (Math.hypot(...d) * this.view.z < 4) return;
          start();
        }
        if (e.shiftKey) d = Math.abs(d[0]) > Math.abs(d[1]) ? [d[0], 0] : [0, d[1]];
        if (ghost) {
          this.renderer.ghost!.dx = d[0];
          this.renderer.ghost!.dy = d[1];
          this.renderer.touch();
        } else commit();
      },
      up: (_: Pt) => {
        if (!live) return false;
        if (ghost) commit();
        this.reframe(moving.map(el => el.id));
        this.scene.end();
        if (ghost) {
          this.renderer.drop();
          this.renderer.refresh();
        } else this.renderer.drop();
        return true;
      },
      stop: () => {},
    };
  }
  private reframe(ids: string[]) {
    if (get().mode !== 'page') return;
    const frames = this.scene.list().filter(el => el.type === 'frame');
    if (!frames.length) return;
    this.scene.patch(ids, el => {
      if (el.type === 'frame') return null;
      const c = center(el),
        home = frames.findLast(f => inside(f, c))?.id ?? null;
      return home === el.frameId ? null : { frameId: home };
    });
  }

  private frameBox(): { box: Box; angle: number; one: El | null } | null {
    const els = this.scene.picked();
    if (!els.length) return null;
    if (els.length === 1) {
      const el = els[0]!,
        b = localBox(el);
      return { box: [el.x + b[0], el.y + b[1], el.x + b[2], el.y + b[3]], angle: el.angle, one: el };
    }
    return { box: union(els.map(bounds)), angle: 0, one: null };
  }
  private grip(p: Pt, pointer: string): Grip | null {
    const f = this.frameBox(),
      z = this.view.z,
      r = (pointer === 'touch' ? 20 : 9) / z;
    if (!f || f.one?.locked) return null;
    if (f.one && isLinear(f.one)) {
      const pts = worldPoints(f.one),
        elbow = pathOf(f.one) === 'elbow' && f.one.type === 'arrow';
      for (let i = pts.length - 1; i >= 0; i--)
        if ((!elbow || !i || i === pts.length - 1) && Math.hypot(pts[i]![0] - p[0], pts[i]![1] - p[1]) < r)
          return { kind: 'point', i };
      if (!elbow && pathOf(f.one) !== 'elbow') {
        const mids = this.mids(f.one);
        for (let i = 0; i < mids.length; i++)
          if (Math.hypot(mids[i]![0] - p[0], mids[i]![1] - p[1]) < r) return { kind: 'mid', i };
      }
      return null;
    }
    const b = grow(f.box, EDGE / z),
      c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
      q = turn(p, c, -f.angle);
    const fits = (b[2] - b[0]) * z > 24 && (b[3] - b[1]) * z > 24;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const)
      if (Math.hypot((x < 0 ? b[0] : b[2]) - q[0], (y < 0 ? b[1] : b[3]) - q[1]) < r) return { kind: 'size', x, y };
    if (fits) {
      const x = q[0],
        y = q[1],
        t = 5 / z,
        w = x > b[0] && x < b[2],
        h = y > b[1] && y < b[3];
      if (w && Math.abs(y - b[1]) < t) return { kind: 'size', x: 0, y: -1 };
      if (w && Math.abs(y - b[3]) < t) return { kind: 'size', x: 0, y: 1 };
      if (h && Math.abs(x - b[0]) < t) return { kind: 'size', x: -1, y: 0 };
      if (h && Math.abs(x - b[2]) < t) return { kind: 'size', x: 1, y: 0 };
    }
    const out = q[0] < b[0] || q[0] > b[2] || q[1] < b[1] || q[1] > b[3];
    if (out)
      for (const [x, y] of [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[2], b[3]],
        [b[0], b[3]],
      ] as Pt[])
        if (Math.hypot(x - q[0], y - q[1]) < (pointer === 'touch' ? 44 : 24) / z) return { kind: 'turn' };
    return null;
  }
  private cursorFor(g: Grip) {
    if (g.kind === 'turn') return TURN;
    if (g.kind !== 'size') return 'pointer';
    const a = Math.round((Math.atan2(g.y, g.x) + (this.frameBox()?.angle ?? 0)) / (Math.PI / 4)) & 3;
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][a]!;
  }
  private mids(el: El): Pt[] {
    const p = worldPoints(el);
    if (p.length > 24) return [];
    if (pathOf(el) !== 'curve' || p.length < 3)
      return p.slice(1).map((b, i) => [(p[i]![0] + b[0]) / 2, (p[i]![1] + b[1]) / 2]);
    const t = trace(el),
      c = center(el),
      step = (t.length - 1) / (p.length - 1);
    return p.slice(1).map((_, i) => {
      const m = t[Math.round((i + 0.5) * step)]!;
      return turn([m[0] + el.x, m[1] + el.y], c, el.angle);
    });
  }
  private sized(o: El, box: Box, fx: boolean, fy: boolean): Partial<El> {
    const l = localBox(o),
      sx = (box[2] - box[0]) / (l[2] - l[0] || 1),
      sy = (box[3] - box[1]) / (l[3] - l[1] || 1),
      mx = fx ? -1 : 1,
      my = fy ? -1 : 1;
    if (!o.points)
      return {
        x: box[0],
        y: box[1],
        width: box[2] - box[0],
        height: box[3] - box[1],
        ...(o.type === 'image' && { scale: [(o.scale?.[0] ?? 1) * mx, (o.scale?.[1] ?? 1) * my] as Pt }),
      };
    const points = o.points.map(p => [p[0] * sx * mx, p[1] * sy * my] as Pt),
      e = localBox({ ...o, points });
    return {
      points,
      x: box[0] - e[0],
      y: box[1] - e[1],
      width: Math.abs(o.width * sx),
      height: Math.abs(o.height * sy),
    };
  }
  private sizing(from: Pt, g: { x: -1 | 0 | 1; y: -1 | 0 | 1 }): Act {
    const f = this.frameBox()!,
      originals = [...this.kids(this.scene.selected)]
        .map(id => this.scene.get(id)!)
        .filter(el => el && !(el.containerId && this.scene.selected.has(el.containerId)));
    const [x1, y1, x2, y2] = f.box,
      c: Pt = [(x1 + x2) / 2, (y1 + y2) / 2],
      start = turn(from, c, -f.angle),
      one = f.one;
    let live = false;
    return {
      move: (p, e) => {
        if (!live) {
          live = true;
          this.scene.begin();
          this.renderer.lift(this.closure(originals.map(el => el.id)));
        }
        const q = turn(p, c, -f.angle),
          dx = q[0] - start[0],
          dy = q[1] - start[1],
          both = e.altKey;
        let a = x1,
          b = y1,
          r = x2,
          s = y2;
        if (g.x < 0) {
          a += dx;
          if (both) r -= dx;
        }
        if (g.x > 0) {
          r += dx;
          if (both) a -= dx;
        }
        if (g.y < 0) {
          b += dy;
          if (both) s -= dy;
        }
        if (g.y > 0) {
          s += dy;
          if (both) b -= dy;
        }
        const w = x2 - x1 || 1,
          h = y2 - y1 || 1,
          keep = !one || (one.type === 'text' && g.x && g.y) || ((one.type === 'image') !== e.shiftKey && g.x && g.y);
        if (keep && !(one?.type === 'text' && !g.y)) {
          const k = Math.max(g.x ? Math.abs(r - a) / w : 0, g.y ? Math.abs(s - b) / h : 0, 0.02),
            nw = w * k * Math.sign(r - a || 1),
            nh = h * k * Math.sign(s - b || 1);
          if (g.x < 0) a = r - nw;
          else if (g.x > 0) r = a + nw;
          else {
            a = c[0] - nw / 2;
            r = c[0] + nw / 2;
          }
          if (g.y < 0) b = s - nh;
          else if (g.y > 0) s = b + nh;
          else {
            b = c[1] - nh / 2;
            s = c[1] + nh / 2;
          }
        }
        const fx = r < a,
          fy = s < b,
          box: Box = [Math.min(a, r), Math.min(b, s), Math.max(a, r), Math.max(b, s)];
        if (one) {
          let next = this.sized(one, box, fx, fy);
          if (one.type === 'text') {
            if (g.x && !g.y) {
              const width = Math.max(one.fontSize ?? 20, box[2] - box[0]);
              next = { width, autoResize: false };
              next = { ...next, ...settle({ ...one, ...next }), x: g.x < 0 ? x2 - width : x1 };
            } else {
              const k = (box[3] - box[1]) / h,
                size = Math.max(4, (one.fontSize ?? 20) * k),
                t = { ...one, fontSize: size, width: one.width * k };
              next = { ...settle(t), fontSize: size, x: box[0], y: box[1] };
            }
          }
          const nb: Box = one.points
            ? box
            : [next.x!, next.y ?? one.y, next.x! + next.width!, (next.y ?? one.y) + (next.height ?? one.height)];
          const mid: Pt = [(nb[0] + nb[2]) / 2, (nb[1] + nb[3]) / 2],
            goal = turn(mid, c, f.angle);
          next.x = next.x! + goal[0] - mid[0];
          next.y = (next.y ?? one.y) + goal[1] - mid[1];
          const label = one.type === 'text' || one.type === 'image' ? undefined : this.label(one),
            out = bump(this.scene.get(one.id)!, next);
          const fit = label ? fitBox(label, out) : [];
          this.scene.update(fit.length > 1 ? fit : [...fit, out]);
          return;
        }
        const k = (box[2] - box[0]) / w,
          ax = g.x < 0 ? x2 : g.x > 0 ? x1 : c[0],
          ay = g.y < 0 ? y2 : g.y > 0 ? y1 : c[1];
        this.scene.update(
          originals.map(o => {
            const l = localBox(o),
              nx = ax + (o.x + l[0] - ax) * k,
              ny = ay + (o.y + l[1] - ay) * k;
            return bump(this.scene.get(o.id)!, {
              ...this.sized(o, [nx, ny, nx + (l[2] - l[0]) * k, ny + (l[3] - l[1]) * k], false, false),
              ...(o.fontSize && { fontSize: o.fontSize * k }),
            });
          }),
        );
      },
      up: () => {
        if (live) {
          this.scene.end();
          this.renderer.drop();
        }
      },
    };
  }
  private turning(from: Pt): Act {
    const f = this.frameBox()!,
      c: Pt = [(f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2],
      a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
    const originals = [...this.kids(this.scene.selected)]
      .map(id => this.scene.get(id)!)
      .filter(el => el && el.type !== 'frame' && !(isLinear(el) && (el.startBinding || el.endBinding)));
    let live = false;
    return {
      move: (p, e) => {
        if (!live) {
          live = true;
          this.scene.begin();
          this.renderer.lift(this.closure(originals.map(el => el.id)));
        }
        let d = Math.atan2(p[1] - c[1], p[0] - c[0]) - a0;
        if (e.shiftKey) {
          const s = Math.PI / 12;
          d = Math.round((f.angle + d) / s) * s - f.angle;
        }
        this.scene.update(
          originals.map(o => {
            const m = center(o),
              n = turn(m, c, d);
            return bump(this.scene.get(o.id)!, {
              x: o.x + n[0] - m[0],
              y: o.y + n[1] - m[1],
              angle: (o.angle + d + Math.PI * 4) % (Math.PI * 2),
            });
          }),
        );
      },
      up: () => {
        if (live) {
          this.scene.end();
          this.renderer.drop();
        }
      },
    };
  }
  private bending(g: { kind: 'point' | 'mid'; i: number }): Act {
    const o = this.scene.picked()[0]!,
      base = worldPoints(o);
    let i = g.i,
      live = false;
    if (g.kind === 'mid') {
      base.splice(i + 1, 0, this.mids(o)[i]!);
      i++;
    }
    const first = i === 0,
      end = i === base.length - 1;
    return {
      move: (p, e) => {
        if (!live) {
          live = true;
          this.scene.begin();
          this.renderer.lift(this.closure([o.id]));
        }
        const pts = base.slice(),
          other = pts[first ? 1 : i - 1]!;
        pts[i] = e.shiftKey ? this.snap(other, p) : p;
        let next: Partial<El> = { ...withPoints(o, pts), angle: 0 };
        if (first || end) {
          const hit =
            o.type === 'arrow' && !e.ctrlKey
              ? target(
                  this.scene,
                  p,
                  10 / this.view.z,
                  new Set([o.id, (first ? o.endBinding : o.startBinding)?.elementId ?? '']),
                )
              : undefined;
          this.aimed = hit ?? null;
          next[first ? 'startBinding' : 'endBinding'] = hit ? bindTo(hit, p) : null;
        }
        next = { ...next, ...reroute(this.scene, { ...o, ...next } as El) };
        this.scene.update([bump(this.scene.get(o.id)!, next)]);
      },
      up: () => {
        this.aimed = null;
        if (live) {
          this.scene.end();
          this.renderer.drop();
        }
      },
      stop: () => {
        this.aimed = null;
      },
    };
  }
  private snap(a: Pt, p: Pt): Pt {
    const s = Math.PI / 12,
      l = Math.hypot(p[0] - a[0], p[1] - a[1]),
      t = Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) / s) * s;
    return [a[0] + Math.cos(t) * l, a[1] + Math.sin(t) * l];
  }

  base(type: string): Partial<El> {
    const n = this.next,
      bg =
        n.fill === 'none' || type === 'arrow' || type === 'line' || type === 'freedraw' || type === 'text'
          ? 'transparent'
          : (n.back ?? fill(n.color));
    const el = create(type, {
      strokeColor: stroke(n.color),
      backgroundColor: bg,
      fillStyle: n.fill === 'hatch' ? 'hachure' : 'solid',
      strokeWidth: n.width,
      index: this.scene.nextIndex(),
    });
    if (type === 'text') return el;
    const out = { ...el, ...styled(el, n.style) };
    return type === 'freedraw' ? out : { ...out, ...sloppy(out, n.wobble) };
  }
  private shaping(p: Pt, type: string): Act {
    const el = this.base(type) as El;
    let live = false;
    return {
      move: (q, e) => {
        if (!live) {
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) * this.view.z < 4) return;
          live = true;
          this.scene.begin();
          this.renderer.lift([el.id]);
        }
        let w = q[0] - p[0],
          h = q[1] - p[1];
        if (e.shiftKey) {
          const s = Math.max(Math.abs(w), Math.abs(h));
          w = s * Math.sign(w || 1);
          h = s * Math.sign(h || 1);
        }
        const box = e.altKey
          ? extent([
              [p[0] - w, p[1] - h],
              [p[0] + w, p[1] + h],
            ])
          : extent([p, [p[0] + w, p[1] + h]]);
        this.scene.update([bump(this.scene.get(el.id) ?? el, this.asBox(box))]);
      },
      up: () => {
        if (!live) {
          const w = type === 'rectangle' ? 160 : 150,
            h = type === 'rectangle' ? 80 : type === 'ellipse' ? 90 : 130;
          this.scene.begin();
          this.scene.update([{ ...el, x: p[0] - w / 2, y: p[1] - h / 2, width: w, height: h }]);
        }
        this.reframe([el.id]);
        this.scene.end();
        this.renderer.drop();
        this.pick('select');
        this.scene.select([el.id]);
      },
    };
  }
  private ends = (type: string): Partial<El> =>
    type === 'line'
      ? { startArrowhead: null, endArrowhead: null }
      : {
          startArrowhead: this.next.ends === 'both' ? 'arrow' : null,
          endArrowhead: this.next.ends === 'none' ? null : 'arrow',
        };
  private joining(p: Pt, type: 'arrow' | 'line'): Act {
    const from = type === 'arrow' ? target(this.scene, p, 10 / this.view.z, new Set()) : undefined,
      path = this.next.path;
    const el = {
      ...this.base(type),
      x: p[0],
      y: p[1],
      points: [
        [0, 0],
        [0, 0],
      ],
      startBinding: from ? bindTo(from, p) : null,
      endBinding: null,
      ...this.ends(type),
      roundness: path === 'curve' ? { type: 2 } : null,
      elbowed: type === 'arrow' && path === 'elbow',
    } as El;
    let live = false;
    return {
      move: (q, e) => {
        if (!live) {
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) * this.view.z < 4) return;
          live = true;
          this.scene.begin();
          this.renderer.lift([el.id]);
        }
        const to =
          type === 'arrow' && !e.ctrlKey
            ? target(this.scene, q, 10 / this.view.z, new Set([from?.id ?? '']))
            : undefined;
        this.aimed = to ?? from ?? null;
        const end = e.shiftKey ? this.snap(p, q) : q,
          elbow = type === 'arrow' && path === 'elbow';
        const next = {
          ...el,
          ...withPoints(el, [p, end]),
          endBinding: to ? bindTo(to, q) : null,
          elbowed: elbow,
        } as El;
        const now = { ...next, ...(from || to || elbow ? reroute(this.scene, next) : null) } as El;
        this.scene.update([bump(this.scene.get(el.id) ?? el, now)]);
      },
      up: () => {
        this.aimed = null;
        if (live && path === 'curve') this.scene.patch([el.id], o => this.bow(o));
        if (live) {
          this.reframe([el.id]);
          this.scene.end();
          this.renderer.drop();
          this.pick('select');
          this.scene.select([el.id]);
        } else this.renderer.touch();
      },
      stop: () => {
        this.aimed = null;
      },
    };
  }
  private bow(o: El): Partial<El> {
    const p = worldPoints(o);
    if (p.length !== 2) return {};
    const [a, b] = p as [Pt, Pt],
      next = {
        ...o,
        ...withPoints(o, [a, [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.18, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.18], b]),
        angle: 0,
      } as El;
    return {
      x: next.x,
      y: next.y,
      points: next.points,
      width: next.width,
      height: next.height,
      angle: 0,
      ...reroute(this.scene, next),
    };
  }
  private drawing(p: Pt, e: PointerEvent): Act {
    const pen = e.pointerType === 'pen',
      points: Pt[] = [[0, 0]],
      pressures: number[] = pen ? [e.pressure] : [];
    const el = { ...this.base('freedraw'), x: p[0], y: p[1], points, pressures, simulatePressure: !pen } as El;
    this.scene.begin();
    this.renderer.lift([el.id]);
    const put = () => {
      const b = extent(points);
      this.scene.update([
        bump(this.scene.get(el.id) ?? el, {
          points: points.slice(),
          pressures: pressures.slice(),
          width: b[2] - b[0],
          height: b[3] - b[1],
        }),
      ]);
    };
    put();
    return {
      move: (_, ev) => {
        const list = 'getCoalescedEvents' in ev ? ev.getCoalescedEvents() : [];
        for (const c of list.length ? list : [ev]) {
          const q = this.at(c),
            l = points.at(-1)!,
            d: Pt = [q[0] - p[0], q[1] - p[1]];
          if (Math.hypot(d[0] - l[0], d[1] - l[1]) * this.view.z < 1) continue;
          points.push(d);
          if (pen) pressures.push((c as PointerEvent).pressure);
        }
        put();
      },
      up: () => {
        this.reframe([el.id]);
        this.scene.end();
        this.renderer.drop();
      },
    };
  }
  private erasing(p: Pt): Act {
    let last = p;
    this.scene.begin();
    const wipe = (q: Pt) => {
      const n = Math.max(1, Math.ceil((Math.hypot(q[0] - last[0], q[1] - last[1]) * this.view.z) / 6));
      for (let i = 0; i <= n; i++) {
        const el = this.hit([last[0] + ((q[0] - last[0]) * i) / n, last[1] + ((q[1] - last[1]) * i) / n]);
        if (el) this.scene.patch(this.whole(el), () => ({ isDeleted: true }));
      }
      last = q;
    };
    wipe(p);
    return { move: wipe, up: () => this.scene.end() };
  }

  label(el: El): El | undefined {
    for (const id of this.scene.links.get(el.id) ?? []) {
      const t = this.scene.get(id);
      if (t?.containerId === el.id) return t;
    }
  }
  private twice(e: { clientX: number; clientY: number }) {
    const p = this.at(e),
      mode = get().mode;
    if (mode === 'preview' || this.tool !== 'select') return;
    const el = this.hit(p, true);
    if (mode !== 'page') {
      if (el) this.onOpen(el);
      else if (mode === 'overview') this.onBelow(p, true);
      return;
    }
    if (el?.groupIds.length && this.inGroup !== el.groupIds.at(-1)) {
      this.inGroup = el.groupIds.at(-1)!;
      this.scene.select([el.id]);
      return;
    }
    if (el) this.write(el);
    else this.writeAt(p);
  }
  writeAt(p: Pt) {
    const under = this.hit(p, true);
    if (under && (isShape(under) || under.type === 'text')) {
      this.write(under);
      return;
    }
    const n = this.next,
      el = {
        ...this.base('text'),
        ...this.plain(n),
        x: p[0],
        y: p[1] - (n.size * LINE) / 2,
        width: 4,
        height: n.size * LINE,
      } as El;
    this.begin(el, null, true);
  }
  private plain(n: Defaults): Partial<El> {
    return {
      text: '',
      originalText: '',
      fontSize: n.size,
      fontFamily: fontNumber(n.font),
      customData: { font: n.font },
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      lineHeight: LINE,
      autoResize: true,
      backgroundColor: 'transparent',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      strokeColor: stroke(n.color),
    };
  }
  write(el: El) {
    if (el.locked) return;
    if (el.type === 'text') {
      this.begin(el, el.containerId ?? null, false);
      return;
    }
    if (!isShape(el) && el.type !== 'arrow') return;
    const old = this.label(el);
    if (old) {
      this.begin(old, el.id, false);
      return;
    }
    const color = colorOf(el.strokeColor);
    this.begin(
      {
        ...this.base('text'),
        ...this.plain(this.next),
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: el.id,
        groupIds: el.groupIds,
        frameId: el.frameId,
        strokeColor: color ? stroke(color) : el.strokeColor,
      } as El,
      el.id,
      true,
    );
  }
  private begin(el: El, host: string | null, fresh: boolean) {
    this.finish();
    if (this.tool !== 'select') {
      this.tool = 'select';
      set({ tool: 'select' });
      this.point();
    }
    this.scene.begin();
    if (fresh) this.scene.update([{ ...el, ...settle(el, host ? this.scene.get(host) : undefined) }]);
    this.edit = { id: el.id, host, fresh };
    this.renderer.editing = el.id;
    this.renderer.changed([this.scene.box.get(el.id)!], []);
    this.renderer.refresh();
    this.scene.select([host ?? el.id]);
    this.box.value = el.originalText ?? el.text ?? '';
    this.box.style.display = 'block';
    this.place();
    this.box.focus({ preventScroll: true });
    if (!fresh) this.box.select();
    void document.fonts.load(fontCss(fontOf(el), 20)).then(() => {
      if (this.edit?.id === el.id) this.typed();
    });
  }
  private typed() {
    const e = this.edit;
    if (!e) return;
    const el = this.scene.get(e.id),
      host = e.host ? this.scene.get(e.host) : undefined;
    if (!el) {
      this.finish();
      return;
    }
    const next = bump(el, { originalText: this.box.value, text: this.box.value });
    this.scene.update(host ? fitBox(next, host) : [{ ...next, ...settle(next) }]);
    this.place();
  }
  place() {
    const e = this.edit,
      el = e && this.scene.get(e.id);
    if (!el) return;
    const s = this.box.style,
      z = this.view.z,
      host = e.host ? this.scene.get(e.host) : undefined,
      font = fontOf(el),
      size = el.fontSize ?? 20;
    const fixed = host ? (isLinear(host) ? el.width + 2 : room(host)[0]) : el.autoResize === false ? el.width : 0;
    const w = fixed || flow(this.box.value || ' ', font, size).width + 2,
      x = host && !isLinear(host) ? host.x + host.width / 2 - w / 2 : el.x - (host ? 1 : 0);
    const [sx, sy] = this.view.screen(x, el.y);
    s.font = fontCss(font, size);
    s.lineHeight = String(el.lineHeight ?? LINE);
    s.width = w + 'px';
    s.height = el.height + 1 + 'px';
    s.whiteSpace = fixed ? 'pre-wrap' : 'pre';
    s.textAlign = el.textAlign ?? 'left';
    s.color = css(el.strokeColor);
    s.transformOrigin = `${w / 2}px ${el.height / 2}px`;
    s.transform = `translate(${sx - (w / 2) * (1 - z)}px,${sy - (el.height / 2) * (1 - z)}px) scale(${z}) rotate(${el.angle}rad)`;
  }
  get writing() {
    return !!this.edit;
  }
  finish() {
    const e = this.edit;
    if (!e) return;
    this.edit = null;
    this.box.style.display = 'none';
    const el = this.scene.get(e.id);
    this.renderer.editing = null;
    if (el && !this.box.value.trim()) this.scene.patch([e.id], () => ({ isDeleted: true }));
    else if (el && this.scene.box.get(e.id)) this.renderer.changed([this.scene.box.get(e.id)!], []);
    this.scene.end();
    if (el && !this.box.value.trim() && !e.host) this.scene.select([]);
  }

  private look(change: (el: El) => Partial<El> | null, labels = false) {
    if (labels) {
      const ids = new Set<string>();
      for (const el of this.scene.picked()) {
        const t = el.type === 'text' ? el : this.label(el);
        if (t) ids.add(t.id);
      }
      const out: El[] = [];
      for (const id of ids) {
        const el = this.scene.get(id)!,
          p = change(el);
        if (!p) continue;
        const next = bump(el, p),
          host = el.containerId ? this.scene.get(el.containerId) : undefined;
        out.push(...(host ? fitBox(next, host) : [{ ...next, ...settle(next) } as El]));
      }
      this.scene.update(out);
    } else this.scene.patch(this.scene.selected, change);
    if (this.edit) this.place();
    this.scene.onSelect();
    this.onLook();
  }
  private keep(patch: Partial<Defaults>) {
    Object.assign(this.next, patch);
    try {
      localStorage.setItem('canvas-next', JSON.stringify(this.next));
    } catch {}
  }
  setColor(c: Color) {
    this.keep({ color: c });
    this.scene.begin();
    const texts = this.scene
      .picked()
      .map(el => this.label(el))
      .filter((t): t is El => !!t && t.type === 'text');
    this.look(el => (el.type === 'image' || el.type === 'frame' ? null : { strokeColor: stroke(c) }));
    this.scene.patch(
      texts.map(t => t.id),
      () => ({ strokeColor: stroke(c) }),
    );
    this.scene.end();
  }
  setFill(f: Defaults['fill']) {
    this.keep({ fill: f });
    this.look(el =>
      isShape(el) || el.type === 'line'
        ? {
            backgroundColor:
              f === 'none'
                ? 'transparent'
                : el.backgroundColor !== 'transparent'
                  ? el.backgroundColor
                  : (this.next.back ?? fill(colorOf(el.strokeColor) ?? 'gray')),
            fillStyle: f === 'hatch' ? 'hachure' : 'solid',
          }
        : null,
    );
  }
  setBack(color: string) {
    const none = color === 'transparent',
      frames = this.scene.picked().filter(el => el.type === 'frame');
    this.keep({
      fill: none ? 'none' : this.next.fill === 'hatch' ? 'hatch' : 'solid',
      back: none ? this.next.back : color,
    });
    this.scene.begin();
    this.look(el => {
      if (el.type === 'text') {
        const { back: _, ...rest } = el.customData ?? {};
        return { customData: none ? rest : { ...rest, back: color } };
      }
      return this.fills(el) ? { backgroundColor: color } : null;
    });
    if (!none)
      for (const f of frames) {
        const list = this.scene.list(),
          i = list.findIndex(el => el.frameId === f.id);
        if (i >= 0 && list[i]!.index < f.index)
          this.scene.patch([f.id], () => ({ index: generateKeyBetween(list[i - 1]?.index ?? null, list[i]!.index) }));
      }
    this.scene.end();
  }
  private fills = (el: El) =>
    isShape(el) || el.type === 'frame' || (el.type === 'text' && !el.containerId) || (el.type === 'line' && closed(el));
  toggleFill() {
    const p = this.summary();
    this.setFill((p?.fill ?? this.next.fill) === 'none' ? 'solid' : 'none');
  }
  private drawn = (el: El) => isShape(el) || isLinear(el) || el.type === 'freedraw';
  setStyle(s: Style) {
    this.keep({ style: s });
    this.look(el => (this.drawn(el) ? styled(el, s) : null));
  }
  setSlop(slop: Slop) {
    this.keep({ wobble: slop });
    this.look(el => (isShape(el) || isLinear(el) ? sloppy(el, slop) : null));
  }
  cycleSlop() {
    this.setSlop((((this.summary()?.slop ?? this.next.wobble) + 1) % 3) as Slop);
  }
  setWidth(w: number) {
    this.keep({ width: w });
    this.look(el => (this.drawn(el) ? { strokeWidth: el.customData?.marker ? w * 7 : w } : null));
  }
  setPath(path: Path) {
    this.keep({ path });
    this.look(el => {
      if (!isLinear(el)) return null;
      const { path: _, ...rest } = el.customData ?? {},
        was = pathOf(el);
      const next = {
        ...el,
        elbowed: el.type === 'arrow' && path === 'elbow',
        roundness: path === 'curve' ? { type: 2 } : null,
        customData: path === 'elbow' && el.type === 'line' ? { ...rest, path: 'elbow' } : rest,
      } as El;
      if (path === 'straight' && was !== 'straight') Object.assign(next, straighten(next));
      if (path === 'elbow' && el.type === 'line') Object.assign(next, cornered(next));
      if (path === 'curve') Object.assign(next, next.points!.length === 2 ? this.bow(next) : null);
      const {
        id: _id,
        version: _v,
        ...patch
      } = { ...next, ...(el.startBinding || el.endBinding || next.elbowed ? reroute(this.scene, next) : null) } as El;
      return patch;
    });
  }
  setEnds(ends: Ends) {
    this.keep({ ends });
    this.look(el =>
      isLinear(el)
        ? {
            type: ends === 'none' ? el.type : 'arrow',
            startArrowhead: ends === 'both' ? (el.startArrowhead ?? 'arrow') : null,
            endArrowhead: ends === 'none' ? null : (el.endArrowhead ?? 'arrow'),
          }
        : null,
    );
  }
  setFont(font: string) {
    this.keep({ font });
    const go = () => this.look(el => ({ fontFamily: fontNumber(font), customData: { ...el.customData, font } }), true);
    go();
    void document.fonts.load(fontCss(font, 20)).then(l => {
      if (l.length && this.summary()?.font === font) go();
    });
  }
  cycleFont(group: FontGroup, here: Set<string>) {
    const list = (FONTS[group] as readonly string[]).filter(f => here.has(f)),
      now = this.summary()?.font ?? this.next.font;
    this.setFont(list[(list.indexOf(now) + 1) % list.length]!);
  }
  setSize(size: number) {
    this.keep({ size });
    this.look(() => ({ fontSize: size }), true);
  }
  step(by: 1 | -1) {
    const p = this.summary(),
      move = (list: number[], v: number) => {
        const i = by > 0 ? list.findIndex(n => n > v + 0.01) : list.findLastIndex(n => n < v - 0.01);
        return list[i] ?? v;
      };
    if (p?.kind === 'text') this.setSize(move(SIZES, p.size));
    else this.setWidth(move(WIDTHS, p?.width ?? this.next.width));
  }
  cyclePath() {
    const all: Path[] = ['straight', 'curve', 'elbow'];
    this.setPath(all[(all.indexOf(this.summary()?.path ?? this.next.path ?? 'straight') + 1) % 3]!);
  }
  cycleEnds() {
    const all: Ends[] = ['none', 'arrow', 'both'];
    this.setEnds(all[(all.indexOf(this.summary()?.ends ?? this.next.ends) + 1) % 3]!);
  }

  summary(): Picked | null {
    const els = this.scene.picked();
    if (!els.length) return null;
    const drawn = els.find(this.drawn) ?? els[0]!,
      lines = els.every(el => isLinear(el) || el.type === 'freedraw'),
      text = els.map(el => (el.type === 'text' ? el : this.label(el))).find(t => t);
    const kind = lines
      ? 'line'
      : els.every(el => el.type === 'text')
        ? 'text'
        : els.every(el => el.type === 'image' || el.type === 'frame')
          ? 'image'
          : 'shape';
    const line = els.find(isLinear),
      bg = els.find(isShape),
      g = els[0]!.groupIds.at(-1);
    const plane = els.find(this.fills);
    const color = drawn.strokeColor === MARKER ? null : (colorOf(drawn.strokeColor) ?? null);
    return {
      kind,
      count: els.length,
      color: els.every(el => el.strokeColor === drawn.strokeColor || el.type === 'image') ? color : null,
      fill: !bg || bg.backgroundColor === 'transparent' ? 'none' : bg.fillStyle === 'solid' ? 'solid' : 'hatch',
      style: styleOf(drawn),
      width: widthOf(drawn),
      path: line ? pathOf(line) : 'straight',
      ends:
        !line || (!line.startArrowhead && !line.endArrowhead)
          ? 'none'
          : line.startArrowhead && line.endArrowhead
            ? 'both'
            : 'arrow',
      font: text ? fontOf(text) : this.next.font,
      size: text?.fontSize ?? this.next.size,
      words: !!text,
      fillable: !!plane,
      shaped: !!bg,
      slop: (bg ?? line) ? slopOf((bg ?? line)!) : null,
      back: !plane
        ? 'transparent'
        : plane.type === 'text'
          ? (plane.customData?.back ?? 'transparent')
          : plane.backgroundColor,
      grouped: els.length > 1 && !!g && els.every(el => el.groupIds.includes(g)),
      arrows: els.some(isLinear),
    };
  }

  remove() {
    const ids = this.kids(this.scene.selected);
    this.scene.patch(
      [...ids].filter(id => !this.scene.get(id)?.locked),
      () => ({ isDeleted: true }),
    );
  }
  withLabels(ids: Iterable<string>) {
    const out: El[] = [];
    for (const id of this.kids(new Set(ids))) {
      const el = this.scene.get(id);
      if (!el) continue;
      out.push(el);
      const t = this.label(el);
      if (t) out.push(t);
    }
    return [...new Map(out.map(el => [el.id, el])).values()];
  }
  add(els: El[], select = true) {
    let last = this.scene.nextIndex();
    const out = els.map(el => ({ ...el, index: (last = after(last)) }));
    this.scene.update(out);
    if (select)
      this.scene.select(
        out.filter(el => !el.containerId && !(el.frameId && out.some(f => f.id === el.frameId))).map(el => el.id),
      );
  }
  copier: (els: El[], dx: number, dy: number) => El[] = els => els;
  copyHere(dx: number, dy: number) {
    const els = this.withLabels(this.scene.selected);
    if (els.length) this.add(this.copier(els, dx, dy));
  }
  group() {
    const els = this.withLabels(this.scene.selected),
      p = this.summary();
    if (!p) return;
    if (p.grouped) {
      const g = els[0]!.groupIds.at(-1);
      this.scene.patch(
        els.map(el => el.id),
        el => ({ groupIds: el.groupIds.filter(x => x !== g) }),
      );
    } else if (p.count > 1) {
      const id = uid();
      this.scene.patch(
        els.map(el => el.id),
        el => ({ groupIds: [...el.groupIds, id] }),
      );
    }
    this.scene.onSelect();
  }
  all() {
    this.scene.select(
      this.scene
        .list()
        .filter(el => !el.containerId && !el.locked && el.type !== 'comment')
        .map(el => el.id),
    );
  }
  cycle(by: 1 | -1) {
    const list = this.scene.list().filter(el => !el.containerId && !el.locked && el.type !== 'comment');
    const now = [...this.scene.selected].at(-1),
      i = now ? list.findIndex(el => el.id === now) : by > 0 ? -1 : list.length,
      el = list[i + by];
    if (!el) {
      this.scene.select([]);
      return false;
    }
    this.inGroup = el.groupIds.at(-1) ?? null;
    this.scene.select([el.id]);
    this.reveal([el]);
    return true;
  }
  insert() {
    const type = this.tool,
      a = this.view.area(),
      p: Pt = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
    if (!['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'text'].includes(type)) return false;
    while (
      this.scene
        .list()
        .some(el => el.type !== 'frame' && overlaps(bounds(el), [p[0] - 90, p[1] - 65, p[0] + 90, p[1] + 65]))
    )
      p[0] += 40;
    if (type === 'text') {
      this.writeAt(p);
      return true;
    }
    if (type !== 'arrow' && type !== 'line') {
      this.shaping(p, type).up(p, {} as PointerEvent);
      this.reveal(this.scene.picked());
      return true;
    }
    const act = this.joining([p[0] - 90, p[1]], type);
    act.move([p[0] + 90, p[1]], { ctrlKey: true } as PointerEvent);
    act.up(p, {} as PointerEvent);
    this.reveal(this.scene.picked());
    return true;
  }
  stretch(dx: number, dy: number) {
    this.scene.patch(this.scene.selected, el =>
      isShape(el) || el.type === 'frame' || el.type === 'image'
        ? { width: Math.max(20, el.width + dx * 10), height: Math.max(20, el.height + dy * 10) }
        : null,
    );
    this.scene.onSelect();
  }
  reveal(els: El[]) {
    const b = union(els.map(bounds)),
      a = this.view.area();
    if (!contains(a, b)) {
      const z = Math.min(this.view.z, this.view.around(b)[2]);
      this.view.set((b[0] + b[2]) / 2 - this.view.w / z / 2, (b[1] + b[3]) / 2 - this.view.h / z / 2, z);
    }
  }
  nudge(dx: number, dy: number) {
    this.scene.patch(
      [...this.kids(this.scene.selected)].filter(id => {
        const el = this.scene.get(id);
        return (
          el &&
          !(el.containerId && this.scene.selected.has(el.containerId)) &&
          !(isLinear(el) && (el.startBinding || el.endBinding))
        );
      }),
      el => ({ x: el.x + dx, y: el.y + dy }),
    );
  }
  sprout(dx: number, dy: number) {
    const o = this.scene.picked().find(el => isShape(el));
    if (!o) return;
    const step = dx ? o.width + 90 : o.height + 80,
      across = dx ? o.height + 40 : o.width + 40;
    let x = o.x + dx * step,
      y = o.y + dy * step,
      n = 0;
    const taken = () =>
      this.scene
        .near([x - 10, y - 10, x + o.width + 10, y + o.height + 10])
        .some(
          id =>
            isShape(this.scene.get(id)!) && overlaps(bounds(this.scene.get(id)!), [x, y, x + o.width, y + o.height]),
        );
    while (taken() && n < 40) {
      n++;
      const k = Math.ceil(n / 2) * (n % 2 ? 1 : -1) * across;
      if (dx) y = o.y + k;
      else x = o.x + k;
    }
    const index = after(this.scene.nextIndex()),
      { id: _i, boundElements: _b, ...rest } = o;
    const box = create(o.type, {
      ...rest,
      x,
      y,
      index,
      boundElements: null,
      seed: Math.floor(Math.random() * 2 ** 31),
      version: 1,
    });
    const side = (u: number, v: number): Pt => [0.5 + u / 2, 0.5 + v / 2];
    const n2 = this.next,
      bent = n2.path === 'elbow',
      arrow = {
        ...this.base('arrow'),
        points: [
          [0, 0],
          [1, 1],
        ],
        startArrowhead: null,
        endArrowhead: 'arrow',
        elbowed: bent,
        roundness: null,
        strokeColor: n2.color === 'ink' ? stroke('ink') : stroke(n2.color),
        index: after(index),
        startBinding: { ...bindTo(o, [0, 0]), fixedPoint: bent ? side(dx, dy) : [0.5, 0.5] },
        endBinding: { ...bindTo(box, [0, 0]), fixedPoint: bent ? side(-dx, -dy) : [0.5, 0.5] },
      } as El;
    this.scene.begin();
    this.scene.update([box]);
    this.scene.update([{ ...arrow, ...reroute(this.scene, arrow) } as El]);
    this.scene.end();
    this.scene.select([box.id]);
    this.reveal([box]);
  }

  private draw(ctx: CanvasRenderingContext2D) {
    const v = this.view,
      z = v.z,
      mode = get().mode,
      color = accent();
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 1.2;
    ctx.lineJoin = ctx.lineCap = 'round';
    const dotted = (job: () => void) => {
      ctx.setLineDash([0, 3.5]);
      job();
      ctx.setLineDash([]);
    };
    const spot = ([x, y]: Pt) => {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, 7);
      ctx.fillStyle = color;
      ctx.fill();
    };
    const dot = ([x, y]: Pt, r = 3) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fillStyle = page();
      ctx.fill();
      ctx.stroke();
    };
    const loop = (pts: Pt[]) => {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const s = v.screen(...p);
        if (i) ctx.lineTo(...s);
        else ctx.moveTo(...s);
      });
      ctx.closePath();
      dotted(() => ctx.stroke());
    };
    if (this.aimed && this.scene.get(this.aimed.id)) loop(outline(this.scene.get(this.aimed.id)!));
    const els = mode === 'preview' || this.edit || this.renderer.ghost ? [] : this.scene.picked();
    if (mode !== 'page') {
      for (const el of els) {
        const [x, y] = v.screen(el.x, el.y);
        ctx.beginPath();
        ctx.roundRect(x, y, el.width * z, el.height * z, 16 * z);
        dotted(() => ctx.stroke());
      }
    } else if (els.length === 1 && isLinear(els[0]!)) {
      const el = els[0]!,
        pts = worldPoints(el),
        elbow = pathOf(el) === 'elbow';
      if (!elbow)
        for (const m of this.mids(el)) {
          ctx.globalAlpha = 0.55;
          dot(v.screen(...m), 2);
          ctx.globalAlpha = 1;
        }
      pts.forEach((p, i) => {
        if (!elbow || !i || i === pts.length - 1) dot(v.screen(...p));
      });
    } else if (els.length) {
      const f = this.frameBox()!,
        b = grow(f.box, EDGE / z),
        c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      if (els.length > 1 && els.length <= 60) {
        ctx.globalAlpha = 0.45;
        for (const el of els) if (!el.points) loop(outline(el));
        ctx.globalAlpha = 1;
      }
      const pts = (
        [
          [b[0], b[1]],
          [b[2], b[1]],
          [b[2], b[3]],
          [b[0], b[3]],
        ] as Pt[]
      ).map(p => turn(p, c, f.angle));
      loop(pts);
      for (const p of pts) spot(v.screen(...p));
    }
    if (this.marquee) {
      const [x, y] = v.screen(this.marquee[0], this.marquee[1]),
        w = (this.marquee[2] - this.marquee[0]) * z,
        h = (this.marquee[3] - this.marquee[1]) * z;
      dotted(() => ctx.strokeRect(x, y, w, h));
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
    }
    if (mode === 'page')
      for (const id of this.pins) {
        const el = this.scene.get(id);
        if (!el) continue;
        const [x, y] = v.screen(el.x, el.y),
          on = get().thread === id;
        ctx.beginPath();
        ctx.roundRect(x - 14, y + 2, 28, 28, [4, 14, 14, 14]);
        ctx.fillStyle = on ? color : faint();
        ctx.fill();
        ctx.fillStyle = page();
        ctx.font = `500 13px ${UI}`;
        ctx.textAlign = 'center';
        ctx.fillText(String(el.notes?.length ?? 0), x, y + 20.5);
        ctx.textAlign = 'left';
      }
    this.extras(ctx);
  }
  middle(): Pt {
    return this.view.world(this.view.w / 2, this.view.h / 2);
  }
  spot(el: El): Pt {
    return el.points ? (([x, y]) => [x + el.x, y + el.y] as Pt)(midpoint(trace(el))) : center(el);
  }
}
