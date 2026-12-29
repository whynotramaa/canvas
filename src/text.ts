import type { El, Pt } from './types';
import { fontCss, fontOf, pathOf } from './look';
import { isLinear, midpoint, trace } from './geom';

export const SIZES = [16, 20, 28, 36];
export const LINE = 1.25;
export const WRAP = 160;
const PAD = 5;
const ctx = document.createElement('canvas').getContext('2d')!;
let applied = '';
const use = (font: string, size: number) => {
  const css = fontCss(font, size);
  if (css !== applied) ctx.font = applied = css;
};
export const widthIn = (text: string, font: string, size: number) => {
  use(font, size);
  return ctx.measureText(text).width;
};
const rises = new Map<string, number>();
export function baseline(font: string, size: number, line: number) {
  let r = rises.get(font);
  if (r === undefined) {
    use(font, 100);
    const m = ctx.measureText('Hg');
    rises.set(font, (r = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 200));
  }
  return (line * size) / 2 + r * size;
}
export const forgetMetrics = () => {
  rises.clear();
  applied = '';
};
function wrapLine(text: string, font: string, size: number, max: number, out: string[]) {
  if (widthIn(text, font, size) <= max) {
    out.push(text);
    return;
  }
  let line = '';
  for (const word of text.match(/\s+|[^\s]+/g) ?? ['']) {
    if (widthIn(line + word, font, size) <= max) {
      line += word;
      continue;
    }
    if (line.trim()) {
      out.push(line.trimEnd());
      line = '';
    }
    if (!word.trim()) continue;
    for (const ch of word) {
      if (line && widthIn(line + ch, font, size) > max) {
        out.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) out.push(line);
}
export function flow(text: string, font: string, size: number, max = Infinity) {
  const lines: string[] = [];
  for (const raw of text.replaceAll('\r', '').split('\n'))
    if (max === Infinity) lines.push(raw);
    else wrapLine(raw, font, size, Math.max(size, max), lines);
  return {
    text: lines.join('\n'),
    lines: lines.length,
    width: lines.reduce((w, l) => Math.max(w, widthIn(l, font, size)), 4),
  };
}
const inset = (type: string) => (type === 'ellipse' ? Math.SQRT1_2 : type === 'diamond' ? 0.5 : 1);
export function room(box: El): [number, number] {
  const k = inset(box.type);
  return [box.width * k - PAD * 2, box.height * k - PAD * 2];
}
export const needed = (type: string, height: number) => (height + PAD * 2) / inset(type);
function longest(p: Pt[], width: number, height: number): Pt[] {
  let best = p,
    most = -1,
    clear = false;
  for (let i = 1; i < p.length; i++) {
    const w = Math.abs(p[i]![0] - p[i - 1]![0]),
      h = Math.abs(p[i]![1] - p[i - 1]![1]),
      l = Math.hypot(w, h),
      own = i > 1 && (w > h ? w >= width + 12 : h >= height + 12);
    if (own === clear ? l >= most - 1 : own) {
      most = own === clear ? Math.max(l, most) : l;
      best = [p[i - 1]!, p[i]!];
      clear = own;
    }
  }
  return best;
}
export function settle(el: El, box?: El): Partial<El> {
  const font = fontOf(el),
    size = el.fontSize ?? 20,
    line = el.lineHeight ?? LINE,
    raw = el.originalText ?? el.text ?? '';
  if (!box) {
    const f = flow(raw, font, size, el.autoResize === false ? el.width : Infinity),
      width = el.autoResize === false ? el.width : f.width;
    const shift = el.textAlign === 'center' ? 0.5 : el.textAlign === 'right' ? 1 : 0;
    return { text: f.text, width, height: f.lines * size * line, x: el.x + (el.width - width) * shift };
  }
  if (isLinear(box)) {
    const full = flow(raw, font, size, WRAP),
      way = trace(box),
      part = pathOf(box) === 'elbow' ? longest(way, full.width, full.lines * size * line) : way;
    const [p, q] = [part[0]!, part.at(-1)!],
      w = Math.abs(q[0] - p[0]),
      f = w > Math.abs(q[1] - p[1]) && full.width > w - 24 ? flow(raw, font, size, Math.max(size * 4, w - 24)) : full;
    const height = f.lines * size * line,
      m = midpoint(part);
    return {
      text: f.text,
      width: f.width,
      height,
      x: box.x + m[0] - f.width / 2,
      y: box.y + m[1] - height / 2,
      angle: 0,
    };
  }
  const [w, h] = room(box),
    f = flow(raw, font, size, w),
    height = f.lines * size * line,
    mid: Pt = [box.x + box.width / 2, box.y + box.height / 2];
  const x =
    el.textAlign === 'left'
      ? mid[0] - w / 2
      : el.textAlign === 'right'
        ? mid[0] + w / 2 - f.width
        : mid[0] - f.width / 2;
  const y =
    el.verticalAlign === 'top'
      ? mid[1] - h / 2
      : el.verticalAlign === 'bottom'
        ? mid[1] + h / 2 - height
        : mid[1] - height / 2;
  return { text: f.text, width: f.width, height, x, y, angle: box.angle };
}
