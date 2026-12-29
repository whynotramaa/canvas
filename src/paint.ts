import type { Box, El } from './types';
import { accent, css, desk, faint, fontCss, fontOf, ink as inkColor, line, muted, paper } from './look';
import { extent } from './geom';
import { ink, type Layer } from './ink';
import { baseline, LINE, widthIn } from './text';

export interface Card {
  name: string;
  tags: string[];
  dim: boolean;
  mark?: boolean;
}
export interface Env {
  get(id: string): El | undefined;
  image(id: string): CanvasImageSource | undefined;
  card?(el: El): Card | undefined;
  background: string;
}
interface Kept {
  key: unknown[];
  rough?: (Layer & { path: Path2D })[];
  fine?: (Layer & { path: Path2D })[];
}
const kept = new Map<string, Kept>();
const make = () => new Path2D();
export const forgetInk = (id?: string) => (id ? kept.delete(id) : kept.clear());
export function layers(el: El, fine: boolean) {
  const key = [
    el.type,
    el.width,
    el.height,
    el.points,
    el.seed,
    el.strokeWidth,
    el.strokeStyle,
    el.roughness,
    el.roundness,
    el.fillStyle,
    el.backgroundColor === 'transparent',
    el.strokeColor === 'transparent',
    el.startArrowhead,
    el.endArrowhead,
    el.customData,
    el.elbowed,
  ];
  let k = kept.get(el.id);
  if (!k || k.key.some((v, i) => v !== key[i])) kept.set(el.id, (k = { key }));
  return fine ? (k.fine ??= ink(el, true, make)) : (k.rough ??= ink(el, false, make));
}
export const UI = '"Haffer", "Funnel Sans", system-ui, sans-serif';
export function clip(text: string, max: number, measure: (s: string) => number) {
  if (measure(text) <= max) return text;
  let a = 0,
    b = text.length;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (measure(text.slice(0, m) + '…') <= max) a = m;
    else b = m - 1;
  }
  return text.slice(0, a).trimEnd() + '…';
}
const place = (ctx: CanvasRenderingContext2D, el: El, k: number, ox: number, oy: number) => {
  if (!el.angle) {
    ctx.setTransform(k, 0, 0, k, (el.x - ox) * k, (el.y - oy) * k);
    return;
  }
  let cx = el.width / 2,
    cy = el.height / 2;
  if (el.points) {
    const [a, b, c, d] = extent(el.points);
    cx = (a + c) / 2;
    cy = (b + d) / 2;
  }
  const c = Math.cos(el.angle) * k,
    s = Math.sin(el.angle) * k;
  ctx.setTransform(c, s, -s, c, (el.x + cx - ox) * k - cx * c + cy * s, (el.y + cy - oy) * k - cx * s - cy * c);
};
function drawCard(ctx: CanvasRenderingContext2D, el: El, env: Env, k: number) {
  const card = env.card?.(el),
    image = env.image(el.fileId ?? ''),
    w = el.width,
    h = el.height;
  if (!card) return;
  ctx.globalAlpha = card.dim ? 0.35 : 1;
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, w - 1, h - 1, 16);
  ctx.fillStyle = paper();
  ctx.fill();
  if (image) {
    ctx.save();
    ctx.clip();
    ctx.drawImage(image, 0, 0, w, h);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, w - 1, h - 1, 16);
  ctx.lineWidth = 1;
  ctx.strokeStyle = card.mark ? accent() : line();
  ctx.stroke();
  if (k * 14 < 4) return;
  const text = (s: string, x: number, y: number, weight: number, color: string) => {
    ctx.font = `${weight} 13px ${UI}`;
    ctx.fillStyle = color;
    const out = clip(s, w - x, t => ctx.measureText(t).width);
    ctx.fillText(out, x, y);
    return x + ctx.measureText(out).width;
  };
  text(card.name, 0, h + 25, 500, inkColor());
  let x = 0;
  for (const tag of card.tags) {
    if (x > w - 24) break;
    x = text('#' + tag, x, h + 45, 400, muted()) + 8;
  }
}
export function labelOf(el: El, env: Env) {
  if (el.points)
    for (const b of el.boundElements ?? [])
      if (b.type === 'text') {
        const t = env.get(b.id);
        if (t && !t.isDeleted && t.containerId === el.id && t.originalText !== '') return t;
      }
}
function drawSpeck(ctx: CanvasRenderingContext2D, el: El, k: number, ox: number, oy: number) {
  ctx.setTransform(k, 0, 0, k, (el.x - ox) * k, (el.y - oy) * k);
  ctx.fillStyle = css(el.type === 'text' || el.backgroundColor === 'transparent' ? el.strokeColor : el.backgroundColor);
  ctx.globalAlpha *= 0.5;
  ctx.fillRect(0, 0, el.width, el.height);
}
function clipToFrame(ctx: CanvasRenderingContext2D, frame: El, k: number, ox: number, oy: number) {
  ctx.save();
  ctx.setTransform(k, 0, 0, k, (frame.x - ox) * k, (frame.y - oy) * k);
  ctx.beginPath();
  ctx.roundRect(0, 0, frame.width, frame.height, 8);
  ctx.clip();
}
function clipOutLabel(ctx: CanvasRenderingContext2D, el: El, label: El, k: number, ox: number, oy: number) {
  ctx.save();
  ctx.setTransform(k, 0, 0, k, -ox * k, -oy * k);
  ctx.beginPath();
  ctx.rect(el.x - 1e5, el.y - 1e5, 2e5, 2e5);
  ctx.rect(label.x - 6, label.y - 1, label.width + 12, label.height + 2);
  ctx.clip('evenodd');
}
function drawFrame(ctx: CanvasRenderingContext2D, el: El, k: number) {
  const { width: w, height: h } = el;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 8);
  if (el.backgroundColor !== 'transparent') {
    ctx.fillStyle = css(el.backgroundColor);
    ctx.fill();
  }
  ctx.lineWidth = 1 / Math.min(1, k);
  ctx.strokeStyle = line();
  ctx.stroke();
  const size = Math.min(22, 13 / Math.min(1, k));
  if (size * k > 4) {
    ctx.font = `500 ${size}px ${UI}`;
    ctx.fillStyle = faint();
    ctx.fillText(
      clip(el.name || 'Frame', w, t => ctx.measureText(t).width),
      0,
      -size * 0.55,
    );
  }
}
function drawInk(ctx: CanvasRenderingContext2D, el: El, k: number) {
  ctx.lineCap = ctx.lineJoin = 'round';
  const alpha = ctx.globalAlpha,
    stroke = css(el.strokeColor),
    back = css(el.backgroundColor),
    fine = k * (0.4 + el.strokeWidth * 0.3) > 0.55 && Math.max(el.width, el.height) * k > 26;
  for (const { path, back: b, width, alpha: a, dash } of layers(el, fine)) {
    ctx.globalAlpha = alpha * a;
    if (!width) {
      ctx.fillStyle = b ? back : stroke;
      ctx.fill(path);
      continue;
    }
    ctx.strokeStyle = b ? back : stroke;
    ctx.lineWidth = Math.max(width, 0.7 / k);
    if (dash) ctx.setLineDash(dash);
    ctx.stroke(path);
    if (dash) ctx.setLineDash([]);
  }
}
export function paint(ctx: CanvasRenderingContext2D, el: El, k: number, ox: number, oy: number, env: Env) {
  if (el.type === 'comment') return;
  ctx.globalAlpha = el.opacity / 100;
  if (Math.max(el.width, el.height) * k < 8 && el.type !== 'image') {
    drawSpeck(ctx, el, k, ox, oy);
    return;
  }
  const frame = el.frameId ? env.get(el.frameId) : undefined;
  if (frame) clipToFrame(ctx, frame, k, ox, oy);
  const label = labelOf(el, env);
  if (label) clipOutLabel(ctx, el, label, k, ox, oy);
  place(ctx, el, k, ox, oy);
  if (el.type === 'text') drawText(ctx, el, k, env);
  else if (el.type === 'image') {
    if (el.customData?.page || el.customData?.snap) drawCard(ctx, el, env, k);
    else drawImage(ctx, el, env);
  } else if (el.type === 'frame' || el.type === 'magicframe') drawFrame(ctx, el, k);
  else drawInk(ctx, el, k);
  if (label) ctx.restore();
  if (frame) ctx.restore();
}
function drawText(ctx: CanvasRenderingContext2D, el: El, k: number, env: Env) {
  const size = el.fontSize ?? 20,
    step = size * (el.lineHeight ?? LINE),
    host = el.containerId ? env.get(el.containerId) : undefined;
  if (!host && el.customData?.back) {
    ctx.fillStyle = css(el.customData.back);
    ctx.beginPath();
    ctx.roundRect(-4, -2, el.width + 8, el.height + 4, 6);
    ctx.fill();
  }
  if (size * k < 3.5) return;
  const font = fontOf(el),
    lines = (el.text ?? '').split('\n'),
    align = el.textAlign ?? 'left',
    base = baseline(font, size, el.lineHeight ?? LINE);
  ctx.font = fontCss(font, size);
  ctx.fillStyle = css(el.strokeColor);
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < lines.length; i++) {
    const x = align === 'left' ? 0 : (el.width - widthIn(lines[i]!, font, size)) * (align === 'center' ? 0.5 : 1);
    ctx.fillText(lines[i]!, x, i * step + base);
  }
}
function drawImage(ctx: CanvasRenderingContext2D, el: El, env: Env) {
  const image = env.image(el.fileId ?? ''),
    { width: w, height: h } = el,
    [sx, sy] = el.scale ?? [1, 1];
  if (!image) {
    ctx.fillStyle = desk();
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = line();
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, w, h);
    return;
  }
  if (sx < 0 || sy < 0) {
    ctx.translate(sx < 0 ? w : 0, sy < 0 ? h : 0);
    ctx.scale(sx, sy);
  }
  const c = el.crop,
    n = image as HTMLImageElement,
    fx = c ? n.naturalWidth / c.naturalWidth : 1,
    fy = c ? n.naturalHeight / c.naturalHeight : 1;
  if (c) ctx.drawImage(image, c.x * fx, c.y * fy, c.width * fx, c.height * fy, 0, 0, w, h);
  else ctx.drawImage(image, 0, 0, w, h);
}
export function picture(els: El[], box: Box, w: number, h: number, env: Env, background: string | null) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d')!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const bw = Math.max(1, box[2] - box[0]),
    bh = Math.max(1, box[3] - box[1]),
    k = Math.min(w / bw, h / bh);
  const ox = box[0] - (w / k - bw) / 2,
    oy = box[1] - (h / k - bh) / 2;
  for (const el of els) paint(ctx, el, k, ox, oy, env);
  return canvas;
}
