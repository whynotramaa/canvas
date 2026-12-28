import type { Box, El } from './types';
import { css } from './look';
import { overlaps, trace, corners, union } from './geom';
import { paint, type Env } from './paint';
import type { Scene } from './scene';
import type { View } from './view';

const MARGIN = 256,
  SLACK = 110,
  BUDGET = 5;
interface Sheet {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  z: number;
}
interface Job {
  regions: [number, number, number, number][];
  r: number;
  ids: string[] | null;
  i: number;
}
export interface Ghost {
  paths: [Path2D, string][];
  dx: number;
  dy: number;
}

export class Renderer {
  lifted = new Set<string>();
  editing: string | null = null;
  ghost: Ghost | null = null;
  overlay: (ctx: CanvasRenderingContext2D, dpr: number) => void = () => {};
  busy: () => boolean = () => true;
  private inked = true;
  onFrame: (ms: number) => void = () => {};
  private front: Sheet;
  private back: Sheet;
  private over = document.createElement('canvas');
  private octx = this.over.getContext('2d')!;
  private dpr = 1;
  private raf = 0;
  private job: Job | null = null;
  private patches: Box[] = [];
  private late: Box[] = [];
  private whole = false;
  private fresh = false;
  private overDirty = true;
  private settled = true;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private host: HTMLElement,
    private scene: Scene,
    private view: View,
    private env: Env,
  ) {
    const sheet = (): Sheet => {
      const canvas = document.createElement('canvas');
      canvas.className = 'bitmap';
      host.append(canvas);
      return { canvas, ctx: canvas.getContext('2d')!, x: 0, y: 0, z: 1 };
    };
    this.front = sheet();
    this.back = sheet();
    this.back.canvas.style.visibility = 'hidden';
    this.over.className = 'over';
    host.append(this.over);
    new ResizeObserver(() => this.resize()).observe(host);
    this.watchRatio();
    this.resize();
  }
  private watchRatio() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      'change',
      () => {
        this.resize();
        this.watchRatio();
      },
      { once: true },
    );
  }
  resize() {
    const w = Math.max(1, this.host.clientWidth),
      h = Math.max(1, this.host.clientHeight);
    this.dpr = Math.min(3, devicePixelRatio || 1);
    this.view.w = w;
    this.view.h = h;
    for (const s of [this.front, this.back]) {
      s.canvas.width = Math.round((w + MARGIN * 2) * this.dpr);
      s.canvas.height = Math.round((h + MARGIN * 2) * this.dpr);
      s.canvas.style.width = s.canvas.width / this.dpr + 'px';
      s.canvas.style.height = s.canvas.height / this.dpr + 'px';
    }
    this.over.width = Math.round(w * this.dpr);
    this.over.height = Math.round(h * this.dpr);
    this.redraw();
  }
  show(scene: Scene, view: View) {
    view.w = this.view.w;
    view.h = this.view.h;
    this.scene = scene;
    this.view = view;
    this.lifted.clear();
    this.ghost = null;
    this.editing = null;
  }
  redraw() {
    this.job = null;
    this.patches = [];
    this.late = [];
    this.whole = false;
    clearTimeout(this.timer);
    this.settled = true;
    this.start(true);
    this.step(Infinity);
    this.overDirty = true;
    this.frame();
  }
  refresh() {
    this.whole = true;
    this.overDirty = true;
    this.schedule();
  }
  touch() {
    this.overDirty = true;
    this.schedule();
  }
  moved() {
    if (this.view.z !== this.front.z) {
      this.settled = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        this.settled = true;
        this.schedule();
      }, 120);
    }
    this.overDirty = true;
    this.schedule();
  }
  changed(dirty: Box[], els: El[]) {
    this.overDirty = true;
    if (!els.length || !els.every(el => this.lifted.has(el.id))) for (const b of dirty) this.patches.push(b);
    this.schedule();
  }
  lift(ids: Iterable<string>) {
    for (const id of ids) {
      if (this.lifted.has(id)) continue;
      const b = this.scene.box.get(id);
      this.lifted.add(id);
      if (b) this.patches.push(b);
    }
    this.touch();
  }
  drop() {
    for (const id of this.lifted) {
      const b = this.scene.box.get(id);
      if (b) this.patches.push(b);
    }
    this.lifted.clear();
    this.ghost = null;
    this.touch();
  }
  haunt(ids: Iterable<string>) {
    const all = [...ids],
      paths = new Map<string, Path2D>();
    for (const id of all) {
      const el = this.scene.get(id);
      if (!el) continue;
      let path = paths.get(el.strokeColor);
      if (!path) paths.set(el.strokeColor, (path = new Path2D()));
      const line = el.points ? trace(el) : corners(el);
      line.forEach((p, i) => (i ? path.lineTo(el.x + p[0], el.y + p[1]) : path.moveTo(el.x + p[0], el.y + p[1])));
      if (!el.points) path.closePath();
    }
    this.ghost = { paths: [...paths].map(([c, p]) => [p, c]), dx: 0, dy: 0 };
    for (const id of all) this.lifted.add(id);
    this.refresh();
  }
  private schedule() {
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.frame();
      });
  }
  private frame() {
    const t0 = performance.now();
    if (this.patches.length && !this.whole) this.patch();
    if (this.job) this.step(BUDGET);
    if (!this.job && (this.whole || this.stale())) {
      this.start(this.whole);
      this.whole = false;
      if (this.fresh) this.step(BUDGET);
    }
    this.position();
    if (this.overDirty) this.drawOver();
    if (this.job) this.schedule();
    this.onFrame(performance.now() - t0);
  }
  private position() {
    const { front: f, view: v, dpr } = this,
      s = v.z / f.z,
      x = (f.x - v.x) * v.z,
      y = (f.y - v.y) * v.z;
    f.canvas.style.transform =
      s === 1
        ? `translate(${Math.round(x * dpr) / dpr}px,${Math.round(y * dpr) / dpr}px)`
        : `matrix(${s},0,0,${s},${x},${y})`;
  }
  private stale() {
    const { front: f, view: v } = this,
      s = v.z / f.z;
    if (s !== 1 && this.settled) return true;
    const x = (v.x - f.x) * v.z,
      y = (v.y - f.y) * v.z,
      w = (v.w + MARGIN * 2) * s,
      h = (v.h + MARGIN * 2) * s,
      slack = s === 1 ? SLACK : 0;
    return x < slack || y < slack || w - x - v.w < slack || h - y - v.h < slack || s > 3;
  }
  private start(whole: boolean) {
    const { front: f, back: b, view: v, dpr } = this,
      k = v.z * dpr,
      W = b.canvas.width,
      H = b.canvas.height;
    let x = v.x - MARGIN / v.z,
      y = v.y - MARGIN / v.z;
    this.job = { regions: [[0, 0, W, H]], r: 0, ids: null, i: 0 };
    this.fresh = true;
    if (f.z === v.z) {
      const dx = Math.round((x - f.x) * k),
        dy = Math.round((y - f.y) * k);
      x = f.x + dx / k;
      y = f.y + dy / k;
      if (!whole && Math.abs(dx) < W && Math.abs(dy) < H) {
        b.ctx.setTransform(1, 0, 0, 1, 0, 0);
        b.ctx.globalAlpha = 1;
        b.ctx.globalCompositeOperation = 'copy';
        b.ctx.drawImage(f.canvas, -dx, -dy);
        b.ctx.globalCompositeOperation = 'source-over';
        this.fresh = false;
        this.job.regions = [];
        if (dx) this.job.regions.push(dx > 0 ? [W - dx, 0, dx, H] : [0, 0, -dx, H]);
        if (dy) this.job.regions.push(dy > 0 ? [0, H - dy, W, dy] : [0, 0, W, -dy]);
      }
    }
    b.x = x;
    b.y = y;
    b.z = v.z;
    this.late = [];
  }
  private skip(id: string) {
    return this.lifted.has(id) || this.editing === id;
  }
  private step(budget: number) {
    const job = this.job!,
      { back: b } = this,
      k = b.z * this.dpr,
      end = performance.now() + budget,
      ctx = b.ctx;
    while (job.r < job.regions.length) {
      const [x, y, w, h] = job.regions[job.r]!;
      if (!job.ids) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.clearRect(x, y, w, h);
        job.ids = this.scene.near([b.x + x / k, b.y + y / k, b.x + (x + w) / k, b.y + (y + h) / k]);
        job.i = 0;
      }
      while (job.i < job.ids.length) {
        const el = this.scene.get(job.ids[job.i++]!);
        if (el && !this.skip(el.id)) paint(ctx, el, k, b.x, b.y, this.env);
        if (!(job.i & 3) && performance.now() > end) return;
      }
      ctx.restore();
      job.ids = null;
      job.r++;
    }
    this.job = null;
    this.back = this.front;
    this.front = b;
    this.front.canvas.style.visibility = '';
    this.back.canvas.style.visibility = 'hidden';
    if (this.late.length) {
      this.patches.push(...this.late);
      this.late = [];
      this.patch();
    }
  }
  private patch() {
    let boxes = this.patches;
    this.patches = [];
    if (this.job) this.late.push(...boxes);
    if (boxes.length > 6) boxes = [union(boxes)];
    const { front: f } = this,
      k = f.z * this.dpr,
      W = f.canvas.width,
      H = f.canvas.height,
      ctx = f.ctx;
    const seen: Box = [f.x, f.y, f.x + W / k, f.y + H / k];
    boxes = boxes.filter(b => overlaps(b, seen));
    if (boxes.length > 1 && boxes.some((a, i) => boxes.some((b, j) => j > i && overlaps(a, b)))) boxes = [union(boxes)];
    for (const box of boxes) {
      const x = Math.max(0, Math.floor((box[0] - f.x) * k) - 1),
        y = Math.max(0, Math.floor((box[1] - f.y) * k) - 1);
      const r = Math.min(W, Math.ceil((box[2] - f.x) * k) + 1),
        b = Math.min(H, Math.ceil((box[3] - f.y) * k) + 1);
      if (r <= x || b <= y) continue;
      const ids = this.scene.near([f.x + x / k, f.y + y / k, f.x + r / k, f.y + b / k]);
      if (ids.length > 700) {
        this.whole = true;
        return;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.rect(x, y, r - x, b - y);
      ctx.clip();
      ctx.clearRect(x, y, r - x, b - y);
      for (const id of ids) if (!this.skip(id)) paint(ctx, this.scene.get(id)!, k, f.x, f.y, this.env);
      ctx.restore();
    }
  }
  private drawOver() {
    this.overDirty = false;
    const { octx: ctx, view: v, dpr } = this,
      k = v.z * dpr;
    const used = this.ghost !== null || this.lifted.size > 0 || this.busy();
    if (!used && !this.inked) return;
    this.inked = used;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.over.width, this.over.height);
    if (this.ghost) {
      const g = this.ghost;
      ctx.setTransform(k, 0, 0, k, (g.dx - v.x) * k, (g.dy - v.y) * k);
      ctx.lineWidth = (1.5 / k) * dpr;
      for (const [path, color] of g.paths) {
        ctx.strokeStyle = css(color);
        ctx.stroke(path);
      }
    } else if (this.lifted.size) {
      const area = v.area(),
        ids = [...this.lifted]
          .filter(id => this.scene.box.has(id))
          .sort((a, b) => this.scene.rank.get(a)! - this.scene.rank.get(b)!);
      for (const id of ids)
        if (id !== this.editing && overlaps(this.scene.box.get(id)!, area))
          paint(ctx, this.scene.get(id)!, k, v.x, v.y, this.env);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.overlay(ctx, dpr);
  }
}
