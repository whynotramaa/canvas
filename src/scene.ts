import type { Box, El } from './types';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { bounds, grow, overlaps, pad } from './geom';

type Source = 'local' | 'remote' | 'load';
type Entry = Map<string, { before?: El; after: El }>;
interface Step {
  changes: Entry;
  run?: object;
  at: number;
}
const STEPS = 200,
  HELD = 200_000,
  RUN_GAP = 600;
const CELL = 400;
export const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20);
export const nonce = () => (Math.random() * 2 ** 31) | 0;
export const bump = (el: El, patch: Partial<El>): El => ({
  ...el,
  ...patch,
  version: el.version + 1,
  versionNonce: nonce(),
  updated: Date.now(),
});
export const newer = (a: El, b: El) =>
  a.version > b.version || (a.version === b.version && a.versionNonce < b.versionNonce);
export const merge = (mine: ReadonlyMap<string, El>, theirs: El[]) =>
  theirs.filter(el => {
    const own = mine.get(el.id);
    return !own || newer(el, own);
  });
const byIndex = (a: El, b: El) => (a.index < b.index ? -1 : a.index > b.index ? 1 : a.id < b.id ? -1 : 1);
export const moved = (a: El | undefined, b: El) =>
  !a ||
  a.isDeleted !== b.isDeleted ||
  a.x !== b.x ||
  a.y !== b.y ||
  a.width !== b.width ||
  a.height !== b.height ||
  a.angle !== b.angle ||
  a.points !== b.points ||
  a.type !== b.type;
export function withIndexes(els: El[]) {
  let last = '';
  if (els.every(el => typeof el.index === 'string' && el.index > last && (last = el.index))) return els;
  const keys = generateNKeysBetween(null, null, els.length);
  return els.map((el, i) => ({ ...el, index: keys[i]! }));
}

export function* anchors(el: El | undefined): Generator<[string, string]> {
  if (!el || el.isDeleted) return;
  if (el.startBinding) yield [el.startBinding.elementId, 'arrow'];
  if (el.endBinding) yield [el.endBinding.elementId, 'arrow'];
  if (el.containerId) yield [el.containerId, 'text'];
}
export class Scene {
  byId = new Map<string, El>();
  box = new Map<string, Box>();
  order: string[] = [];
  rank = new Map<string, number>();
  links = new Map<string, Set<string>>();
  selected = new Set<string>();
  private cells = new Map<string, Set<string>>();
  private wide = new Set<string>();
  private at = new Map<string, [number, number, number, number] | null>();
  private top = 0;
  private open: Entry | null = null;
  private past: Step[] = [];
  private future: Step[] = [];
  follow: (changes: [El | undefined, El][]) => El[] = () => [];
  onChange: (dirty: Box[], els: El[], source: Source) => void = () => {};
  onSelect: () => void = () => {};

  get(id: string) {
    const el = this.byId.get(id);
    return el && !el.isDeleted ? el : undefined;
  }
  list() {
    return this.order.map(id => this.byId.get(id)!);
  }
  picked() {
    return [...this.selected].map(id => this.get(id)).filter((el): el is El => !!el);
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  nextIndex() {
    return generateKeyBetween(this.order.length ? this.byId.get(this.order.at(-1)!)!.index : null, null);
  }

  load(els: El[]) {
    for (const map of [this.byId, this.box, this.rank, this.links, this.cells, this.at]) map.clear();
    this.wide.clear();
    this.selected.clear();
    this.order = [];
    this.top = 0;
    this.past = [];
    this.future = [];
    this.open = null;
    this.apply(els, 'load');
    this.onSelect();
  }

  private place(id: string, box: Box | null) {
    const old = this.at.get(id);
    const next: [number, number, number, number] | null = box && [
      Math.floor(box[0] / CELL),
      Math.floor(box[1] / CELL),
      Math.floor(box[2] / CELL),
      Math.floor(box[3] / CELL),
    ];
    if (old && next && old[0] === next[0] && old[1] === next[1] && old[2] === next[2] && old[3] === next[3]) return;
    if (old)
      for (let x = old[0]; x <= old[2]; x++)
        for (let y = old[1]; y <= old[3]; y++) this.cells.get(x + ':' + y)?.delete(id);
    this.wide.delete(id);
    if (!next) {
      this.at.delete(id);
      return;
    }
    if ((next[2] - next[0] + 1) * (next[3] - next[1] + 1) > 64) {
      this.wide.add(id);
      this.at.set(id, null);
      return;
    }
    this.at.set(id, next);
    for (let x = next[0]; x <= next[2]; x++)
      for (let y = next[1]; y <= next[3]; y++) {
        const key = x + ':' + y,
          cell = this.cells.get(key);
        if (cell) cell.add(id);
        else this.cells.set(key, new Set([id]));
      }
  }
  any(area: Box) {
    for (const b of this.box.values()) if (overlaps(b, area)) return true;
    return false;
  }
  near(area: Box): string[] {
    const x1 = Math.floor(area[0] / CELL),
      y1 = Math.floor(area[1] / CELL),
      x2 = Math.floor(area[2] / CELL),
      y2 = Math.floor(area[3] / CELL);
    if ((x2 - x1 + 1) * (y2 - y1 + 1) > this.cells.size)
      return this.order.filter(id => overlaps(this.box.get(id)!, area));
    const seen = new Set<string>();
    for (const id of this.wide) if (overlaps(this.box.get(id)!, area)) seen.add(id);
    for (let x = x1; x <= x2; x++)
      for (let y = y1; y <= y2; y++) {
        const cell = this.cells.get(x + ':' + y);
        if (cell) for (const id of cell) if (!seen.has(id) && overlaps(this.box.get(id)!, area)) seen.add(id);
      }
    return [...seen].sort((a, b) => this.rank.get(a)! - this.rank.get(b)!);
  }
  private apply(els: El[], source: Source) {
    const dirty: Box[] = [];
    let sort = false,
      drop = false,
      unpicked = false;
    let last = this.order.length ? this.byId.get(this.order.at(-1)!)!.index : '';
    for (const el of els) {
      const old = this.get(el.id);
      if (old) {
        dirty.push(this.box.get(el.id)!);
        for (const [id] of anchors(old)) this.links.get(id)?.delete(el.id);
      }
      this.byId.set(el.id, el);
      if (!el.isDeleted) {
        const box =
          old && !moved(old, el) && old.strokeWidth === el.strokeWidth
            ? this.box.get(el.id)!
            : grow(bounds(el), pad(el));
        this.box.set(el.id, box);
        dirty.push(box);
        this.place(el.id, box);
        for (const [id] of anchors(el)) {
          const set = this.links.get(id);
          if (set) set.add(el.id);
          else this.links.set(id, new Set([el.id]));
        }
        if (!old) {
          this.order.push(el.id);
          this.rank.set(el.id, ++this.top);
          if (el.index > last) last = el.index;
          else sort = true;
        } else if (old.index !== el.index) sort = true;
      } else if (old) {
        this.place(el.id, null);
        this.box.delete(el.id);
        this.rank.delete(el.id);
        if (this.selected.delete(el.id)) unpicked = true;
        drop = true;
      }
    }
    if (drop) this.order = this.order.filter(id => !this.byId.get(id)!.isDeleted);
    if (sort) {
      this.order = this.list()
        .sort(byIndex)
        .map(el => el.id);
      this.order.forEach((id, i) => this.rank.set(id, i));
      this.top = this.order.length;
    }
    if (unpicked) this.onSelect();
    this.onChange(dirty, els, source);
  }

  update(els: El[], run?: object) {
    if (!els.length) return;
    const solo = !this.open;
    if (solo) this.begin();
    let batch = els;
    const done = new Set(els.map(el => el.id));
    while (batch.length) {
      const changes: [El | undefined, El][] = [];
      for (const el of batch) {
        const before = this.byId.get(el.id);
        changes.push([before, el]);
        const entry = this.open!.get(el.id);
        if (entry) entry.after = el;
        else this.open!.set(el.id, { before, after: el });
      }
      this.apply(batch, 'local');
      batch = this.follow(changes).filter(el => !done.has(el.id));
      for (const el of batch) done.add(el.id);
    }
    if (solo) this.end(run);
  }
  patch(ids: Iterable<string>, change: (el: El) => Partial<El> | null, run?: object) {
    const out: El[] = [];
    for (const id of ids) {
      const el = this.get(id),
        next = el && change(el);
      if (next) out.push(bump(el!, next));
    }
    this.update(out, run);
  }
  begin() {
    this.open ??= new Map();
  }
  end(run?: object) {
    if (this.open?.size) {
      this.record(this.open, run);
      this.future = [];
    }
    this.open = null;
    this.onSelect();
  }
  private record(changes: Entry, run?: object) {
    const at = Date.now(),
      last = this.past.at(-1);
    if (run && last?.run === run && at - last.at < RUN_GAP) {
      for (const [id, change] of changes) {
        const held = last.changes.get(id);
        if (held) held.after = change.after;
        else last.changes.set(id, change);
      }
      last.at = at;
    } else this.past.push({ changes, run, at });
    let from = this.past.length - 1,
      held = this.past[from]!.changes.size;
    while (from > 0 && this.past.length - from < STEPS && (held += this.past[from - 1]!.changes.size) <= HELD) from--;
    this.past.splice(0, from);
  }
  cancel() {
    const entry = this.open;
    this.open = null;
    if (entry) this.restore(entry, 'before');
  }
  private restore(entry: Entry, side: 'before' | 'after') {
    const out: El[] = [];
    for (const [id, change] of entry) {
      const now = this.byId.get(id)!,
        goal = change[side];
      out.push(
        goal
          ? { ...goal, version: now.version + 1, versionNonce: nonce(), updated: Date.now() }
          : bump(now, { isDeleted: true }),
      );
    }
    this.apply(out, 'local');
    this.onSelect();
  }
  undo() {
    const step = this.past.pop();
    if (step) {
      this.future.push({ ...step, at: 0 });
      this.restore(step.changes, 'before');
    }
  }
  redo() {
    const step = this.future.pop();
    if (step) {
      this.past.push(step);
      this.restore(step.changes, 'after');
    }
  }
  receive(els: El[]) {
    const fresh = merge(this.byId, els);
    if (fresh.length) this.apply(fresh, 'remote');
    return fresh;
  }
  select(ids: Iterable<string>) {
    this.selected = new Set(ids);
    this.onSelect();
  }
}
