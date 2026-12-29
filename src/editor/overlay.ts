import type { Box, El, Pt } from '../types';
import type { View } from '../view';
import { grow, isLinear, outline, turn } from '../geom';
import { accent, faint, page, pathOf } from '../look';
import { worldPoints } from '../links';
import { UI } from '../paint';
import { get } from '../state';
import { EDGE, frameBox, mids } from './handles';
import type { Editor } from './editor';

function dotted(ctx: CanvasRenderingContext2D, job: () => void) {
  ctx.setLineDash([0, 3.5]);
  job();
  ctx.setLineDash([]);
}
function loop(ctx: CanvasRenderingContext2D, view: View, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const s = view.screen(...p);
    if (i) ctx.lineTo(...s);
    else ctx.moveTo(...s);
  });
  ctx.closePath();
  dotted(ctx, () => ctx.stroke());
}
function spot(ctx: CanvasRenderingContext2D, [x, y]: Pt) {
  ctx.beginPath();
  ctx.arc(x, y, 2, 0, 7);
  ctx.fillStyle = accent();
  ctx.fill();
}
function dot(ctx: CanvasRenderingContext2D, [x, y]: Pt, r = 3) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = page();
  ctx.fill();
  ctx.stroke();
}

function drawCards(ctx: CanvasRenderingContext2D, view: View, els: El[]) {
  const z = view.z;
  for (const el of els) {
    const [x, y] = view.screen(el.x, el.y);
    ctx.beginPath();
    ctx.roundRect(x, y, el.width * z, el.height * z, 16 * z);
    dotted(ctx, () => ctx.stroke());
  }
}
function drawPoints(ctx: CanvasRenderingContext2D, ed: Editor, el: El) {
  const view = ed.view,
    pts = worldPoints(el),
    elbow = pathOf(el) === 'elbow';
  if (!elbow)
    for (const m of mids(ed, el)) {
      ctx.globalAlpha = 0.55;
      dot(ctx, view.screen(...m), 2);
      ctx.globalAlpha = 1;
    }
  pts.forEach((p, i) => {
    if (!elbow || !i || i === pts.length - 1) dot(ctx, view.screen(...p));
  });
}
function drawFrame(ctx: CanvasRenderingContext2D, ed: Editor, els: El[]) {
  const view = ed.view,
    f = frameBox(ed)!,
    b = grow(f.box, EDGE / view.z),
    c: Pt = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  if (els.length > 1 && els.length <= 60) {
    ctx.globalAlpha = 0.45;
    for (const el of els) if (!el.points) loop(ctx, view, outline(el));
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
  loop(ctx, view, pts);
  for (const p of pts) spot(ctx, view.screen(...p));
}

function drawMarquee(ctx: CanvasRenderingContext2D, view: View, marquee: Box) {
  const [x, y] = view.screen(marquee[0], marquee[1]),
    w = (marquee[2] - marquee[0]) * view.z,
    h = (marquee[3] - marquee[1]) * view.z;
  dotted(ctx, () => ctx.strokeRect(x, y, w, h));
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = accent();
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
}

function drawPins(ctx: CanvasRenderingContext2D, ed: Editor) {
  for (const id of ed.pins) {
    const el = ed.scene.get(id);
    if (!el) continue;
    const [x, y] = ed.view.screen(el.x, el.y),
      on = get().thread === id;
    ctx.beginPath();
    ctx.roundRect(x - 14, y + 2, 28, 28, [4, 14, 14, 14]);
    ctx.fillStyle = on ? accent() : faint();
    ctx.fill();
    ctx.fillStyle = page();
    ctx.font = `500 13px ${UI}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(el.notes?.length ?? 0), x, y + 20.5);
    ctx.textAlign = 'left';
  }
}

export function drawOverlay(ed: Editor, ctx: CanvasRenderingContext2D) {
  const mode = get().mode;
  ctx.strokeStyle = ctx.fillStyle = accent();
  ctx.lineWidth = 1.2;
  ctx.lineJoin = ctx.lineCap = 'round';
  const aimed = ed.aimed && ed.scene.get(ed.aimed.id);
  if (aimed) loop(ctx, ed.view, outline(aimed));
  const els = mode === 'preview' || ed.text.writing || ed.renderer.ghost ? [] : ed.scene.picked();
  if (mode !== 'page') drawCards(ctx, ed.view, els);
  else if (els.length === 1 && isLinear(els[0]!)) drawPoints(ctx, ed, els[0]!);
  else if (els.length) drawFrame(ctx, ed, els);
  if (ed.marquee) drawMarquee(ctx, ed.view, ed.marquee);
  if (mode === 'page') drawPins(ctx, ed);
  ed.extras(ctx);
}
