import type { Box, El, Pt } from '../types';
import type { Act, Editor } from './editor';
import { bump } from '../scene';
import { center, isLinear, localBox, turn } from '../geom';
import { bindTo, fitBox, reroute, target, withPoints, worldPoints } from '../links';
import { settle } from '../text';
import { frameBox, mids } from './handles';
import { snap } from './snap';

function sized(el: El, box: Box, fx: boolean, fy: boolean): Partial<El> {
  const local = localBox(el),
    sx = (box[2] - box[0]) / (local[2] - local[0] || 1),
    sy = (box[3] - box[1]) / (local[3] - local[1] || 1),
    mx = fx ? -1 : 1,
    my = fy ? -1 : 1;
  if (!el.points)
    return {
      x: box[0],
      y: box[1],
      width: box[2] - box[0],
      height: box[3] - box[1],
      ...(el.type === 'image' && { scale: [(el.scale?.[0] ?? 1) * mx, (el.scale?.[1] ?? 1) * my] as Pt }),
    };
  const points = el.points.map(p => [p[0] * sx * mx, p[1] * sy * my] as Pt),
    e = localBox({ ...el, points });
  return {
    points,
    x: box[0] - e[0],
    y: box[1] - e[1],
    width: Math.abs(el.width * sx),
    height: Math.abs(el.height * sy),
  };
}
type Side = -1 | 0 | 1;
type Corner = { x: Side; y: Side };
function draggedBox([x1, y1, x2, y2]: Box, corner: Corner, dx: number, dy: number, both: boolean): Box {
  let left = x1,
    top = y1,
    right = x2,
    bottom = y2;
  if (corner.x < 0) {
    left += dx;
    if (both) right -= dx;
  }
  if (corner.x > 0) {
    right += dx;
    if (both) left -= dx;
  }
  if (corner.y < 0) {
    top += dy;
    if (both) bottom -= dy;
  }
  if (corner.y > 0) {
    bottom += dy;
    if (both) top -= dy;
  }
  return [left, top, right, bottom];
}
function scaled([left, top, right, bottom]: Box, from: Box, corner: Corner): Box {
  const w = from[2] - from[0] || 1,
    h = from[3] - from[1] || 1,
    factor = Math.max(corner.x ? Math.abs(right - left) / w : 0, corner.y ? Math.abs(bottom - top) / h : 0, 0.02),
    nw = w * factor * Math.sign(right - left || 1),
    nh = h * factor * Math.sign(bottom - top || 1),
    cx = (from[0] + from[2]) / 2,
    cy = (from[1] + from[3]) / 2;
  if (corner.x < 0) left = right - nw;
  else if (corner.x > 0) right = left + nw;
  else {
    left = cx - nw / 2;
    right = cx + nw / 2;
  }
  if (corner.y < 0) top = bottom - nh;
  else if (corner.y > 0) bottom = top + nh;
  else {
    top = cy - nh / 2;
    bottom = cy + nh / 2;
  }
  return [left, top, right, bottom];
}

function resizeText(el: El, box: Box, from: Box, corner: Corner): Partial<El> {
  if (corner.x && !corner.y) {
    const width = Math.max(el.fontSize ?? 20, box[2] - box[0]),
      wrapped: Partial<El> = { width, autoResize: false };
    return { ...wrapped, ...settle({ ...el, ...wrapped }), x: corner.x < 0 ? from[2] - width : from[0] };
  }
  const factor = (box[3] - box[1]) / (from[3] - from[1] || 1),
    size = Math.max(4, (el.fontSize ?? 20) * factor),
    text = { ...el, fontSize: size, width: el.width * factor };
  return { ...settle(text), fontSize: size, x: box[0], y: box[1] };
}

function resizeOne(ed: Editor, el: El, box: Box, flip: [boolean, boolean], from: Box, corner: Corner) {
  const next = el.type === 'text' ? resizeText(el, box, from, corner) : sized(el, box, ...flip),
    centre: Pt = [(from[0] + from[2]) / 2, (from[1] + from[3]) / 2],
    angle = el.angle;
  const placed: Box = el.points
    ? box
    : [next.x!, next.y ?? el.y, next.x! + next.width!, (next.y ?? el.y) + (next.height ?? el.height)];
  const mid: Pt = [(placed[0] + placed[2]) / 2, (placed[1] + placed[3]) / 2],
    goal = turn(mid, centre, angle);
  next.x = next.x! + goal[0] - mid[0];
  next.y = (next.y ?? el.y) + goal[1] - mid[1];
  const label = el.type === 'text' || el.type === 'image' ? undefined : ed.label(el),
    resized = bump(ed.scene.get(el.id)!, next);
  const fit = label ? fitBox(label, resized) : [];
  ed.scene.update(fit.length > 1 ? fit : [...fit, resized]);
}

function resizeMany(ed: Editor, originals: El[], box: Box, from: Box, corner: Corner) {
  const [x1, y1, x2, y2] = from,
    w = x2 - x1 || 1,
    c: Pt = [(x1 + x2) / 2, (y1 + y2) / 2];
  const factor = (box[2] - box[0]) / w,
    ax = corner.x < 0 ? x2 : corner.x > 0 ? x1 : c[0],
    ay = corner.y < 0 ? y2 : corner.y > 0 ? y1 : c[1];
  ed.scene.update(
    originals.map(original => {
      const local = localBox(original),
        nx = ax + (original.x + local[0] - ax) * factor,
        ny = ay + (original.y + local[1] - ay) * factor;
      return bump(ed.scene.get(original.id)!, {
        ...sized(
          original,
          [nx, ny, nx + (local[2] - local[0]) * factor, ny + (local[3] - local[1]) * factor],
          false,
          false,
        ),
        ...(original.fontSize && { fontSize: original.fontSize * factor }),
      });
    }),
  );
}

export function sizing(ed: Editor, from: Pt, corner: Corner): Act {
  const frame = frameBox(ed)!,
    originals = [...ed.kids(ed.scene.selected)]
      .map(id => ed.scene.get(id)!)
      .filter(el => el && !(el.containerId && ed.scene.selected.has(el.containerId)));
  const [x1, y1, x2, y2] = frame.box,
    c: Pt = [(x1 + x2) / 2, (y1 + y2) / 2],
    start = turn(from, c, -frame.angle),
    only = frame.single;
  let live = false;
  return {
    move: (p, e) => {
      if (!live) {
        live = true;
        ed.lifting(ed.closure(originals.map(el => el.id)));
      }
      const q = turn(p, c, -frame.angle);
      let box = draggedBox(frame.box, corner, q[0] - start[0], q[1] - start[1], e.altKey);
      const keep =
        !only ||
        (only.type === 'text' && corner.x && corner.y) ||
        ((only.type === 'image') !== e.shiftKey && corner.x && corner.y);
      if (keep && !(only?.type === 'text' && !corner.y)) box = scaled(box, frame.box, corner);
      const [a, b, r, s] = box,
        sorted: Box = [Math.min(a, r), Math.min(b, s), Math.max(a, r), Math.max(b, s)];
      if (only) resizeOne(ed, only, sorted, [r < a, s < b], frame.box, corner);
      else resizeMany(ed, originals, sorted, frame.box, corner);
    },
    up: () => {
      if (live) ed.landed();
    },
  };
}

export function turning(ed: Editor, from: Pt): Act {
  const frame = frameBox(ed)!,
    c: Pt = [(frame.box[0] + frame.box[2]) / 2, (frame.box[1] + frame.box[3]) / 2],
    startAngle = Math.atan2(from[1] - c[1], from[0] - c[0]);
  const originals = [...ed.kids(ed.scene.selected)]
    .map(id => ed.scene.get(id)!)
    .filter(el => el && el.type !== 'frame' && !(isLinear(el) && (el.startBinding || el.endBinding)));
  let live = false;
  return {
    move: (p, e) => {
      if (!live) {
        live = true;
        ed.lifting(ed.closure(originals.map(el => el.id)));
      }
      let swept = Math.atan2(p[1] - c[1], p[0] - c[0]) - startAngle;
      if (e.shiftKey) {
        const s = Math.PI / 12;
        swept = Math.round((frame.angle + swept) / s) * s - frame.angle;
      }
      ed.scene.update(
        originals.map(o => {
          const m = center(o),
            n = turn(m, c, swept);
          return bump(ed.scene.get(o.id)!, {
            x: o.x + n[0] - m[0],
            y: o.y + n[1] - m[1],
            angle: (o.angle + swept + Math.PI * 4) % (Math.PI * 2),
          });
        }),
      );
    },
    up: () => {
      if (live) {
        ed.landed();
      }
    },
  };
}
export function bending(ed: Editor, grabbed: { kind: 'point' | 'mid'; i: number }): Act {
  const line = ed.scene.picked()[0]!,
    points = worldPoints(line);
  let i = grabbed.i,
    live = false;
  if (grabbed.kind === 'mid') {
    points.splice(i + 1, 0, mids(ed, line)[i]!);
    i++;
  }
  const first = i === 0,
    last = i === points.length - 1;
  return {
    move: (p, e) => {
      if (!live) {
        live = true;
        ed.lifting(ed.closure([line.id]));
      }
      const pts = points.slice(),
        other = pts[first ? 1 : i - 1]!;
      pts[i] = e.shiftKey ? snap(other, p) : p;
      let next: Partial<El> = { ...withPoints(line, pts), angle: 0 };
      if (first || last) {
        const hit =
          line.type === 'arrow' && !e.ctrlKey
            ? target(
                ed.scene,
                p,
                10 / ed.view.z,
                new Set([line.id, (first ? line.endBinding : line.startBinding)?.elementId ?? '']),
              )
            : undefined;
        ed.aimed = hit ?? null;
        next[first ? 'startBinding' : 'endBinding'] = hit ? bindTo(hit, p) : null;
      }
      next = { ...next, ...reroute(ed.scene, { ...line, ...next } as El) };
      ed.scene.update([bump(ed.scene.get(line.id)!, next)]);
    },
    up: () => {
      ed.aimed = null;
      if (live) {
        ed.landed();
      }
    },
    stop: () => {
      ed.aimed = null;
    },
  };
}
