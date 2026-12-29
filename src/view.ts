import type { Box, Pt } from './types';

const MIN_ZOOM = 0.02,
  MAX_ZOOM = 20;
export class View {
  x = 0;
  y = 0;
  z = 1;
  w = 1;
  h = 1;
  onChange = () => {};
  private run = 0;
  set(x: number, y: number, z = this.z) {
    this.x = x;
    this.y = y;
    this.z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
    this.onChange();
  }
  pan(dx: number, dy: number) {
    this.run++;
    this.set(this.x + dx / this.z, this.y + dy / this.z);
  }
  zoom(factor: number, px = this.w / 2, py = this.h / 2) {
    this.run++;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.z * factor));
    this.set(this.x + px / this.z - px / z, this.y + py / this.z - py / z, z);
  }
  world(px: number, py: number): Pt {
    return [this.x + px / this.z, this.y + py / this.z];
  }
  screen(x: number, y: number): Pt {
    return [(x - this.x) * this.z, (y - this.y) * this.z];
  }
  area(): Box {
    return [this.x, this.y, this.x + this.w / this.z, this.y + this.h / this.z];
  }
  around(b: Box, limit = 1, margin = 90): [number, number, number] {
    const w = Math.max(1, b[2] - b[0]),
      h = Math.max(1, b[3] - b[1]),
      m = Math.min(margin, this.w / 8);
    const z = Math.max(MIN_ZOOM, Math.min(limit, (this.w - m * 2) / w, (this.h - m * 2) / h));
    return [(b[0] + b[2]) / 2 - this.w / z / 2, (b[1] + b[3]) / 2 - this.h / z / 2, z];
  }
  glide([x, y, z]: [number, number, number], ms = 200): Promise<void> {
    const generation = ++this.run;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    if (!ms) {
      this.set(x, y, z);
      return Promise.resolve();
    }
    const from = { x: this.x + this.w / this.z / 2, y: this.y + this.h / this.z / 2, z: this.z },
      to = { x: x + this.w / z / 2, y: y + this.h / z / 2 },
      t0 = performance.now();
    const span = 1 / from.z - 1 / z;
    return new Promise(done => {
      const step = () => {
        if (generation !== this.run) return done();
        const t = Math.min(1, (performance.now() - t0) / ms),
          e = 1 - (1 - t) ** 3;
        const k = from.z * (z / from.z) ** e,
          f = Math.abs(span) > 1e-6 ? (1 / from.z - 1 / k) / span : e;
        this.set(from.x + (to.x - from.x) * f - this.w / k / 2, from.y + (to.y - from.y) * f - this.h / k / 2, k);
        if (t < 1) requestAnimationFrame(step);
        else done();
      };
      step();
    });
  }
}
