import type { El } from './types';
import { uid } from './scene';
import { stroke } from './look';

type Test = (v: unknown) => boolean;
type Rules = Record<string, Test>;
export const BLANK = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  angle: 0,
  strokeColor: stroke('ink'),
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: null,
  version: 1,
  isDeleted: false,
  boundElements: null,
  link: null,
  locked: false,
} satisfies Partial<El>;
export const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num: Test = v => Number.isFinite(v);
const str: Test = v => typeof v === 'string';
const bool: Test = v => typeof v === 'boolean';
const or =
  (test: Test): Test =>
  v =>
    v === null || test(v);
const pair: Test = v => Array.isArray(v) && num(v[0]) && num(v[1]);
const listOf =
  (test: Test): Test =>
  v =>
    Array.isArray(v) && v.every(test);
const shaped =
  (rules: Rules): Test =>
  v =>
    isRecord(v) && Object.entries(rules).every(([key, test]) => test(v[key]));
const BOUND = shaped({ id: str, type: str }),
  NOTE = shaped({ by: str, text: str, at: num });
const BINDING: Rules = { focus: num, gap: num, fixedPoint: or(pair) },
  CUSTOM: Rules = {
    page: str,
    snap: str,
    font: str,
    wobble: v => v === 0 || v === 1 || v === 2,
    marker: v => v === 1,
    was: str,
    back: str,
    path: str,
  };
const RULES: Rules = {
  x: num,
  y: num,
  width: num,
  height: num,
  angle: num,
  strokeColor: str,
  backgroundColor: str,
  fillStyle: str,
  strokeWidth: num,
  strokeStyle: str,
  roughness: num,
  opacity: num,
  frameId: or(str),
  index: str,
  roundness: or(shaped({ type: num })),
  seed: num,
  version: num,
  versionNonce: num,
  isDeleted: bool,
  updated: num,
  link: or(str),
  locked: bool,
  text: str,
  originalText: str,
  fontSize: num,
  fontFamily: num,
  textAlign: str,
  verticalAlign: str,
  containerId: or(str),
  lineHeight: num,
  autoResize: bool,
  points: listOf(pair),
  startArrowhead: or(str),
  endArrowhead: or(str),
  elbowed: bool,
  pressures: listOf(num),
  simulatePressure: bool,
  fileId: or(str),
  status: str,
  scale: pair,
  crop: or(shaped({ x: num, y: num, width: num, height: num, naturalWidth: num, naturalHeight: num })),
  name: or(str),
  customData: or(isRecord),
};
function repair(of: Record<string, unknown>, rules: Rules, fallback: Record<string, unknown> = {}) {
  for (const [key, test] of Object.entries(rules))
    if (of[key] !== undefined && !test(of[key])) {
      if (key in fallback) of[key] = fallback[key];
      else delete of[key];
    }
}
const items = (v: unknown, test: Test) => (Array.isArray(v) ? (v.every(test) ? v : v.filter(test)) : null);
export function clean(raw: unknown): El | null {
  if (!isRecord(raw) || typeof raw.type !== 'string' || raw.type === 'selection') return null;
  const linear = raw.type === 'arrow' || raw.type === 'line' || raw.type === 'freedraw';
  if (linear && !(Array.isArray(raw.points) && raw.points.length && raw.points.every(pair))) return null;
  if (raw.type === 'text' && typeof raw.text !== 'string') return null;
  const base = { ...BLANK, groupIds: [], seed: 1, versionNonce: 0, updated: 0, index: '' },
    el: Record<string, unknown> = { ...base, ...raw };
  repair(el, RULES, base);
  if (typeof el.id !== 'string' || !el.id) el.id = uid();
  el.groupIds = items(el.groupIds, str) ?? [];
  el.boundElements = items(el.boundElements, BOUND);
  if (el.notes !== undefined) el.notes = items(el.notes, NOTE) ?? [];
  for (const end of ['startBinding', 'endBinding']) {
    const binding = el[end];
    if (isRecord(binding) && str(binding.elementId)) repair(binding, BINDING);
    else if (binding !== undefined) el[end] = null;
  }
  if (isRecord(el.customData)) repair(el.customData, CUSTOM);
  return el as El;
}
export const fromPeer = (raw: unknown): El[] => {
  if (!isRecord(raw) || !str(raw.id) || !raw.id || !num(raw.version)) return [];
  const el = clean(raw);
  return el ? [el] : [];
};
