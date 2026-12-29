import type { Box, El } from './types';
import type { View } from './view';
import { contains, corners, grow, overlaps, trace, union } from './geom';
import { css } from './look';

interface Shot {
  canvas: HTMLCanvasElement;
  box: Box;
  z: number;
}
export interface Ghost {
  paths: [Path2D, string][];
  extent: Box;
  dx: number;
  dy: number;
  shot?: Shot;
}
export function ghostOf(els: El[]): Ghost {
  const paths = new Map<string, Path2D>(),
    boxes: Box[] = [];
  for (const el of els) {
    let path = paths.get(el.strokeColor);
    if (!path) paths.set(el.strokeColor, (path = new Path2D()));
    const line = el.points ? trace(el) : corners(el);
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (let i = 0; i < line.length + (el.points ? 0 : 1); i++) {
      const [px, py] = line[i % line.length]!,
        x = el.x + px,
        y = el.y + py;
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    boxes.push([left, top, right, bottom]);
  }
  return { paths: [...paths].map(([c, p]) => [p, c]), extent: union(boxes), dx: 0, dy: 0 };
}
const common = (a: Box, b: Box): Box => [
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
  Math.min(a[2], b[2]),
  Math.min(a[3], b[3]),
];
function shoot(ghost: Ghost, box: Box, z: number, dpr: number): Shot {
  const canvas = document.createElement('canvas'),
    scale = z * dpr,
    ctx = canvas.getContext('2d')!;
  canvas.width = Math.ceil((box[2] - box[0]) * scale);
  canvas.height = Math.ceil((box[3] - box[1]) * scale);
  ctx.setTransform(scale, 0, 0, scale, -box[0] * scale, -box[1] * scale);
  ctx.lineWidth = 1.5 / z;
  for (const [path, color] of ghost.paths) {
    ctx.strokeStyle = css(color);
    ctx.stroke(path);
  }
  return { canvas, box, z };
}
export function drawGhost(ctx: CanvasRenderingContext2D, ghost: Ghost, view: View, dpr: number) {
  const { dx, dy } = ghost,
    scale = view.z * dpr,
    [left, top, right, bottom] = view.area(),
    seen: Box = [left - dx, top - dy, right - dx, bottom - dy],
    drawn = grow(ghost.extent, 2 / view.z);
  if (!overlaps(seen, drawn)) return;
  let shot = ghost.shot;
  if (!shot || shot.z !== view.z || !contains(shot.box, common(seen, drawn)))
    shot = ghost.shot = shoot(ghost, common(grow(seen, (right - left) / 4), drawn), view.z, dpr);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(
    shot.canvas,
    Math.round((shot.box[0] + dx - view.x) * scale),
    Math.round((shot.box[1] + dy - view.y) * scale),
  );
}
