import type { Box, El, Pt } from '../types';
import { bump } from '../scene';
import { center, isLinear, localBox, turn } from '../geom';
import { bindTo, fitBox, reroute, target, withPoints, worldPoints } from '../links';
import { settle } from '../text';
import { frameBox, mids } from './handles';
import { snap } from './snap';
import type { Act, Editor } from './editor';

function sized(o: El, box: Box, fx: boolean, fy: boolean): Partial<El> {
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
type Side = -1 | 0 | 1;
type Corner = { x: Side; y: Side };
function draggedBox([x1, y1, x2, y2]: Box, g: Corner, dx: number, dy: number, both: boolean): Box {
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
  return [a, b, r, s];
}
function scaled([a, b, r, s]: Box, from: Box, g: Corner): Box {
  const w = from[2] - from[0] || 1,
    h = from[3] - from[1] || 1,
    k = Math.max(g.x ? Math.abs(r - a) / w : 0, g.y ? Math.abs(s - b) / h : 0, 0.02),
    nw = w * k * Math.sign(r - a || 1),
    nh = h * k * Math.sign(s - b || 1),
    cx = (from[0] + from[2]) / 2,
    cy = (from[1] + from[3]) / 2;
  if (g.x < 0) a = r - nw;
  else if (g.x > 0) r = a + nw;
  else {
    a = cx - nw / 2;
    r = cx + nw / 2;
  }
  if (g.y < 0) b = s - nh;
  else if (g.y > 0) s = b + nh;
  else {
    b = cy - nh / 2;
    s = cy + nh / 2;
  }
  return [a, b, r, s];
}

function resizeText(one: El, box: Box, from: Box, g: Corner): Partial<El> {
  if (g.x && !g.y) {
    const width = Math.max(one.fontSize ?? 20, box[2] - box[0]),
      wrapped: Partial<El> = { width, autoResize: false };
    return { ...wrapped, ...settle({ ...one, ...wrapped }), x: g.x < 0 ? from[2] - width : from[0] };
  }
  const k = (box[3] - box[1]) / (from[3] - from[1] || 1),
    size = Math.max(4, (one.fontSize ?? 20) * k),
    text = { ...one, fontSize: size, width: one.width * k };
  return { ...settle(text), fontSize: size, x: box[0], y: box[1] };
}

function resizeOne(ed: Editor, one: El, box: Box, flip: [boolean, boolean], from: Box, g: Corner) {
  const next = one.type === 'text' ? resizeText(one, box, from, g) : sized(one, box, ...flip),
    centre: Pt = [(from[0] + from[2]) / 2, (from[1] + from[3]) / 2],
    angle = one.angle;
  const nb: Box = one.points
    ? box
    : [next.x!, next.y ?? one.y, next.x! + next.width!, (next.y ?? one.y) + (next.height ?? one.height)];
  const mid: Pt = [(nb[0] + nb[2]) / 2, (nb[1] + nb[3]) / 2],
    goal = turn(mid, centre, angle);
  next.x = next.x! + goal[0] - mid[0];
  next.y = (next.y ?? one.y) + goal[1] - mid[1];
  const label = one.type === 'text' || one.type === 'image' ? undefined : ed.label(one),
    out = bump(ed.scene.get(one.id)!, next);
  const fit = label ? fitBox(label, out) : [];
  ed.scene.update(fit.length > 1 ? fit : [...fit, out]);
}

function resizeMany(ed: Editor, originals: El[], box: Box, from: Box, g: Corner) {
  const [x1, y1, x2, y2] = from,
    w = x2 - x1 || 1,
    c: Pt = [(x1 + x2) / 2, (y1 + y2) / 2];
  const k = (box[2] - box[0]) / w,
    ax = g.x < 0 ? x2 : g.x > 0 ? x1 : c[0],
    ay = g.y < 0 ? y2 : g.y > 0 ? y1 : c[1];
  ed.scene.update(
    originals.map(o => {
      const l = localBox(o),
        nx = ax + (o.x + l[0] - ax) * k,
        ny = ay + (o.y + l[1] - ay) * k;
      return bump(ed.scene.get(o.id)!, {
        ...sized(o, [nx, ny, nx + (l[2] - l[0]) * k, ny + (l[3] - l[1]) * k], false, false),
        ...(o.fontSize && { fontSize: o.fontSize * k }),
      });
    }),
  );
}

export function sizing(ed: Editor, from: Pt, g: Corner): Act {
  const f = frameBox(ed)!,
    originals = [...ed.kids(ed.scene.selected)]
      .map(id => ed.scene.get(id)!)
      .filter(el => el && !(el.containerId && ed.scene.selected.has(el.containerId)));
  const [x1, y1, x2, y2] = f.box,
    c: Pt = [(x1 + x2) / 2, (y1 + y2) / 2],
    start = turn(from, c, -f.angle),
    one = f.one;
  let live = false;
  return {
    move: (p, e) => {
      if (!live) {
        live = true;
        ed.lifting(ed.closure(originals.map(el => el.id)));
      }
      const q = turn(p, c, -f.angle);
      let box = draggedBox(f.box, g, q[0] - start[0], q[1] - start[1], e.altKey);
      const keep = !one || (one.type === 'text' && g.x && g.y) || ((one.type === 'image') !== e.shiftKey && g.x && g.y);
      if (keep && !(one?.type === 'text' && !g.y)) box = scaled(box, f.box, g);
      const [a, b, r, s] = box,
        sorted: Box = [Math.min(a, r), Math.min(b, s), Math.max(a, r), Math.max(b, s)];
      if (one) resizeOne(ed, one, sorted, [r < a, s < b], f.box, g);
      else resizeMany(ed, originals, sorted, f.box, g);
    },
    up: () => {
      if (live) ed.landed();
    },
  };
}

export function turning(ed: Editor, from: Pt): Act {
  const f = frameBox(ed)!,
    c: Pt = [(f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2],
    a0 = Math.atan2(from[1] - c[1], from[0] - c[0]);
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
      let d = Math.atan2(p[1] - c[1], p[0] - c[0]) - a0;
      if (e.shiftKey) {
        const s = Math.PI / 12;
        d = Math.round((f.angle + d) / s) * s - f.angle;
      }
      ed.scene.update(
        originals.map(o => {
          const m = center(o),
            n = turn(m, c, d);
          return bump(ed.scene.get(o.id)!, {
            x: o.x + n[0] - m[0],
            y: o.y + n[1] - m[1],
            angle: (o.angle + d + Math.PI * 4) % (Math.PI * 2),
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
export function bending(ed: Editor, g: { kind: 'point' | 'mid'; i: number }): Act {
  const o = ed.scene.picked()[0]!,
    base = worldPoints(o);
  let i = g.i,
    live = false;
  if (g.kind === 'mid') {
    base.splice(i + 1, 0, mids(ed, o)[i]!);
    i++;
  }
  const first = i === 0,
    end = i === base.length - 1;
  return {
    move: (p, e) => {
      if (!live) {
        live = true;
        ed.lifting(ed.closure([o.id]));
      }
      const pts = base.slice(),
        other = pts[first ? 1 : i - 1]!;
      pts[i] = e.shiftKey ? snap(other, p) : p;
      let next: Partial<El> = { ...withPoints(o, pts), angle: 0 };
      if (first || end) {
        const hit =
          o.type === 'arrow' && !e.ctrlKey
            ? target(
                ed.scene,
                p,
                10 / ed.view.z,
                new Set([o.id, (first ? o.endBinding : o.startBinding)?.elementId ?? '']),
              )
            : undefined;
        ed.aimed = hit ?? null;
        next[first ? 'startBinding' : 'endBinding'] = hit ? bindTo(hit, p) : null;
      }
      next = { ...next, ...reroute(ed.scene, { ...o, ...next } as El) };
      ed.scene.update([bump(ed.scene.get(o.id)!, next)]);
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
