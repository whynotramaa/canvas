import type { Pt } from '../types';

export function snap(a: Pt, p: Pt): Pt {
  const s = Math.PI / 12,
    l = Math.hypot(p[0] - a[0], p[1] - a[1]),
    t = Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) / s) * s;
  return [a[0] + Math.cos(t) * l, a[1] + Math.sin(t) * l];
}
