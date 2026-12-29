import type { Box, El, Pt } from '../types';
import type { Scene } from '../scene';
import type { View } from '../view';
import type { Renderer } from '../render';
import { center, grow, inside, pointBox, touches } from '../geom';
import { target } from '../links';
import { get, set, type Tool } from '../state';
import { drawing, erasing, joining, shaping } from './draw';
import { cursorFor, grip } from './handles';
import { drawOverlay } from './overlay';
import { panning, selecting } from './select';
import { Styling } from './styling';
import { Writer } from './writer';

export type Move = PointerEvent | MouseEvent;
export interface Act {
  move(p: Pt, e: Move): void;
  up(p: Pt, e: Move): void;
  stop?(): void;
}
export type Grip =
  | { kind: 'size'; x: -1 | 0 | 1; y: -1 | 0 | 1 }
  | { kind: 'turn' }
  | { kind: 'point'; i: number }
  | { kind: 'mid'; i: number };
export class Editor {
  tool: Tool = 'select';
  space = false;
  inGroup: string | null = null;
  pins = new Set<string>();
  extras: (ctx: CanvasRenderingContext2D) => void = () => {};
  onPointer: (p: Pt) => void = () => {};
  onOpen: (el: El) => void = () => {};
  onBelow: (p: Pt, twice: boolean) => boolean = () => false;
  onPin: (id: string) => void = () => {};
  onImage: () => void = () => {};
  readonly text: Writer;
  readonly style: Styling;
  marquee: Box | null = null;
  aimed: El | null = null;
  private act: Act | null = null;
  private touchesAt = new Map<number, Pt>();
  private pinch: { d: number; m: Pt } | null = null;
  private last = { t: 0, x: 0, y: 0 };

  constructor(
    public host: HTMLElement,
    public scene: Scene,
    public view: View,
    public renderer: Renderer,
  ) {
    this.style = new Styling(this);
    this.text = new Writer(this);
    host.addEventListener('pointerdown', e => this.down(e));
    host.addEventListener('pointermove', e => this.hover(e));
    host.addEventListener('pointerup', e => this.up(e));
    host.addEventListener('pointercancel', e => {
      this.lift(e.pointerId);
      this.stop();
    });
    host.addEventListener('dblclick', e => this.twice(e));
    host.addEventListener('contextmenu', e => this.menu(e));
    host.addEventListener('wheel', e => this.wheel(e), { passive: false });
    renderer.overlay = ctx => drawOverlay(this, ctx);
  }
  private menu(e: MouseEvent) {
    e.preventDefault();
    if (get().mode !== 'page') return;
    const el = this.hit(this.at(e));
    if (el && !this.scene.selected.has(el.id)) this.scene.select(this.whole(el));
    if (this.scene.selected.size) set({ panel: 'more' });
  }
  private wheel(e: WheelEvent) {
    e.preventDefault();
    const unit = e.deltaMode ? 16 : 1,
      [px, py] = this.px(e);
    if (get().mode === 'overview' && this.narrow()) this.view.pan(0, e.deltaY * unit);
    else if (e.ctrlKey || e.metaKey)
      this.view.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.01), px, py);
    else if (e.shiftKey && !e.deltaX) this.view.pan(e.deltaY * unit, 0);
    else this.view.pan(e.deltaX * unit, e.deltaY * unit);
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
    this.text.finish();
    if (tool === 'image') {
      this.onImage();
      return;
    }
    if (tool !== 'select' && tool !== 'hand') this.scene.select([]);
    set({ panel: null });
    this.choose(tool);
  }
  choose(tool: Tool) {
    this.tool = tool;
    set({ tool });
    this.point();
  }
  point(over?: string) {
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
    if (this.text.owns(e.target)) return;
    this.text.finish();
    this.host.focus({ preventScroll: true });
    set({ panel: null, thread: null });
    try {
      this.host.setPointerCapture(e.pointerId);
    } catch {}
    const px = this.px(e),
      p = this.view.world(...px),
      mode = get().mode;
    if (e.pointerType === 'touch' && this.touched(e.pointerId, px)) return;
    if (e.button === 2) return;
    const flat = mode === 'overview' && this.narrow();
    if (mode === 'overview' && !flat && !e.button && this.onBelow(p, false)) return;
    if (e.button === 1 || this.space || this.tool === 'hand' || mode === 'preview' || flat) {
      this.act = panning(this, px, flat);
      return;
    }
    if (e.button) return;
    this.act = mode !== 'page' || this.tool === 'select' ? selecting(this, p, e) : this.begin(p, e);
  }
  private begin(p: Pt, e: PointerEvent): Act {
    if (this.tool === 'eraser') return erasing(this, p);
    if (this.tool === 'pencil') return drawing(this, p, e);
    if (this.tool === 'text') return { move() {}, up: () => this.text.writeAt(p) };
    if (this.tool === 'arrow' || this.tool === 'line') return joining(this, p, this.tool);
    return shaping(this, p, this.tool);
  }
  private touched(id: number, px: Pt) {
    this.touchesAt.set(id, px);
    if (this.touchesAt.size === 2) {
      this.stop();
      const { d, m } = this.spread();
      this.pinch = { d, m };
    }
    return this.touchesAt.size >= 2;
  }
  private spread() {
    const [a, b] = [...this.touchesAt.values()] as [Pt, Pt],
      m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m };
  }
  private hover(e: PointerEvent) {
    const px = this.px(e),
      p = this.view.world(...px);
    this.onPointer(p);
    if (this.touchesAt.has(e.pointerId)) this.touchesAt.set(e.pointerId, px);
    if (this.pinch) return this.pinchMove(this.pinch);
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
    if (this.tool === 'select' && !this.space && get().mode !== 'preview') this.point(this.cursorAt(p));
  }
  private pinchMove(from: { d: number; m: Pt }) {
    if (this.touchesAt.size < 2) return;
    const spread = this.spread(),
      d = spread.d || 1,
      m = spread.m;
    this.view.pan(from.m[0] - m[0], from.m[1] - m[1]);
    if (!(get().mode === 'overview' && this.narrow())) this.view.zoom(d / from.d, m[0], m[1]);
    this.pinch = { d, m };
  }
  private cursorAt(p: Pt) {
    const page = get().mode === 'page',
      handle = page ? grip(this, p, 'mouse') : null;
    if (handle) return cursorFor(this, handle);
    if (this.pinAt(p)) return 'pointer';
    if (this.hit(p)) return page ? 'move' : 'pointer';
  }
  private lift(id: number) {
    this.touchesAt.delete(id);
    if (this.touchesAt.size < 2) this.pinch = null;
  }
  private up(e: PointerEvent) {
    const pinched = this.pinch;
    this.lift(e.pointerId);
    if (pinched && this.touchesAt.size) return;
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
  pinAt(p: Pt): El | undefined {
    if (get().mode !== 'page') return;
    for (const id of this.pins) {
      const el = this.scene.get(id);
      if (el && Math.hypot(el.x - p[0], el.y - p[1] - 16 / this.view.z) < 16 / this.view.z) return el;
    }
  }
  hit(p: Pt, solid = false): El | undefined {
    const reach = 7 / this.view.z,
      ids = this.scene.near(grow(pointBox(p), reach + 6));
    for (let i = ids.length - 1; i >= 0; i--) {
      const el = this.scene.get(ids[i]!)!;
      if (el.locked || el.type === 'comment' || !touches(el, p, reach, solid)) continue;
      return el.containerId ? (this.scene.get(el.containerId) ?? el) : el;
    }
  }
  whole(...els: El[]): string[] {
    const groups = new Set<string>(),
      ids: string[] = [];
    for (const el of els) {
      const group = el.groupIds.at(-1);
      if (group && this.inGroup !== group) groups.add(group);
      else ids.push(el.id);
    }
    if (groups.size)
      for (const o of this.scene.list()) if (!o.containerId && o.groupIds.some(g => groups.has(g))) ids.push(o.id);
    return ids;
  }
  closure(ids: Iterable<string>) {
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
  kids(ids: Set<string>) {
    const frames = new Set([...ids].filter(id => this.scene.get(id)?.type === 'frame'));
    if (!frames.size) return ids;
    const out = new Set(ids);
    for (const el of this.scene.list()) if (el.frameId && frames.has(el.frameId) && !el.containerId) out.add(el.id);
    return out;
  }

  reframe(ids: string[]) {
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
  lifting(ids: Iterable<string>) {
    this.scene.begin();
    this.renderer.lift(ids);
  }
  landed() {
    this.scene.end();
    this.renderer.drop();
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
    if (el) this.text.write(el);
    else this.text.writeAt(p);
  }
  middle(): Pt {
    return this.view.world(this.view.w / 2, this.view.h / 2);
  }
}
