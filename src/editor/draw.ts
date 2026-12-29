import type { El, Pt } from '../types';
import type { Act, Editor } from './editor';
import { bump } from '../scene';
import { asBox, extent } from '../geom';
import { bindTo, reroute, target, withPoints, worldPoints } from '../links';
import { snap } from './snap';

export function shaping(ed: Editor, p: Pt, type: string): Act {
  const el = ed.style.base(type) as El;
  let live = false;
  return {
    move: (q, e) => {
      if (!live) {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) * ed.view.z < 4) return;
        live = true;
        ed.lifting([el.id]);
      }
      let w = q[0] - p[0],
        h = q[1] - p[1];
      if (e.shiftKey) {
        const s = Math.max(Math.abs(w), Math.abs(h));
        w = s * Math.sign(w || 1);
        h = s * Math.sign(h || 1);
      }
      const box = e.altKey
        ? extent([
            [p[0] - w, p[1] - h],
            [p[0] + w, p[1] + h],
          ])
        : extent([p, [p[0] + w, p[1] + h]]);
      ed.scene.update([bump(ed.scene.get(el.id) ?? el, asBox(box))]);
    },
    up: () => {
      if (!live) {
        const w = type === 'rectangle' ? 160 : 150,
          h = type === 'rectangle' ? 80 : type === 'ellipse' ? 90 : 130;
        ed.scene.begin();
        ed.scene.update([{ ...el, x: p[0] - w / 2, y: p[1] - h / 2, width: w, height: h }]);
      }
      ed.reframe([el.id]);
      ed.landed();
      ed.pick('select');
      ed.scene.select([el.id]);
    },
  };
}
const arrowheads = (ed: Editor, type: string): Partial<El> =>
  type === 'line'
    ? { startArrowhead: null, endArrowhead: null }
    : {
        startArrowhead: ed.style.next.ends === 'both' ? 'arrow' : null,
        endArrowhead: ed.style.next.ends === 'none' ? null : 'arrow',
      };
export function joining(ed: Editor, p: Pt, type: 'arrow' | 'line'): Act {
  const from = type === 'arrow' ? target(ed.scene, p, 10 / ed.view.z, new Set()) : undefined,
    path = ed.style.next.path;
  const el = {
    ...ed.style.base(type),
    x: p[0],
    y: p[1],
    points: [
      [0, 0],
      [0, 0],
    ],
    startBinding: from ? bindTo(from, p) : null,
    endBinding: null,
    ...arrowheads(ed, type),
    roundness: path === 'curve' ? { type: 2 } : null,
    elbowed: type === 'arrow' && path === 'elbow',
  } as El;
  let live = false;
  return {
    move: (q, e) => {
      if (!live) {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) * ed.view.z < 4) return;
        live = true;
        ed.lifting([el.id]);
      }
      const to =
        type === 'arrow' && !e.ctrlKey ? target(ed.scene, q, 10 / ed.view.z, new Set([from?.id ?? ''])) : undefined;
      ed.aimed = to ?? from ?? null;
      const end = e.shiftKey ? snap(p, q) : q,
        elbow = type === 'arrow' && path === 'elbow';
      const next = {
        ...el,
        ...withPoints(el, [p, end]),
        endBinding: to ? bindTo(to, q) : null,
        elbowed: elbow,
      } as El;
      const routed = { ...next, ...(from || to || elbow ? reroute(ed.scene, next) : null) } as El;
      ed.scene.update([bump(ed.scene.get(el.id) ?? el, routed)]);
    },
    up: () => {
      ed.aimed = null;
      if (live && path === 'curve') ed.scene.patch([el.id], o => bow(ed, o));
      if (live) {
        ed.reframe([el.id]);
        ed.landed();
        ed.pick('select');
        ed.scene.select([el.id]);
      } else ed.renderer.touch();
    },
    stop: () => {
      ed.aimed = null;
    },
  };
}
export function bow(ed: Editor, o: El): Partial<El> {
  const p = worldPoints(o);
  if (p.length !== 2) return {};
  const [a, b] = p as [Pt, Pt],
    next = {
      ...o,
      ...withPoints(o, [a, [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.18, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.18], b]),
      angle: 0,
    } as El;
  return {
    x: next.x,
    y: next.y,
    points: next.points,
    width: next.width,
    height: next.height,
    angle: 0,
    ...reroute(ed.scene, next),
  };
}
export function drawing(ed: Editor, p: Pt, e: PointerEvent): Act {
  const stylus = e.pointerType === 'pen',
    points: Pt[] = [[0, 0]],
    pressures: number[] = stylus ? [e.pressure] : [];
  const el = { ...ed.style.base('freedraw'), x: p[0], y: p[1], points, pressures, simulatePressure: !stylus } as El;
  ed.lifting([el.id]);
  const commit = () => {
    const b = extent(points);
    ed.scene.update([
      bump(ed.scene.get(el.id) ?? el, {
        points: points.slice(),
        pressures: pressures.slice(),
        width: b[2] - b[0],
        height: b[3] - b[1],
      }),
    ]);
  };
  commit();
  return {
    move: (_, ev) => {
      const list = 'getCoalescedEvents' in ev ? ev.getCoalescedEvents() : [];
      for (const c of list.length ? list : [ev]) {
        const q = ed.at(c),
          l = points.at(-1)!,
          d: Pt = [q[0] - p[0], q[1] - p[1]];
        if (Math.hypot(d[0] - l[0], d[1] - l[1]) * ed.view.z < 1) continue;
        points.push(d);
        if (stylus) pressures.push((c as PointerEvent).pressure);
      }
      commit();
    },
    up: () => {
      ed.reframe([el.id]);
      ed.landed();
    },
  };
}
export function erasing(ed: Editor, p: Pt): Act {
  let last = p;
  ed.scene.begin();
  const wipe = (q: Pt) => {
    const n = Math.max(1, Math.ceil((Math.hypot(q[0] - last[0], q[1] - last[1]) * ed.view.z) / 6));
    for (let i = 0; i <= n; i++) {
      const el = ed.hit([last[0] + ((q[0] - last[0]) * i) / n, last[1] + ((q[1] - last[1]) * i) / n]);
      if (el) ed.scene.patch(ed.whole(el), () => ({ isDeleted: true }));
    }
    last = q;
  };
  wipe(p);
  return { move: wipe, up: () => ed.scene.end() };
}
