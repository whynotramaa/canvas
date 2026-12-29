import type { El } from './types';

export const COLORS = ['ink', 'gray', 'blue', 'green', 'amber', 'red', 'violet'] as const;
export type Color = (typeof COLORS)[number];
const LIGHT: Record<Color, [string, string]> = {
  ink: ['#1f1f23', '#f2f2f4'],
  gray: ['#66666e', '#ededf0'],
  blue: ['#2563b8', '#dfeafb'],
  green: ['#1c7048', '#dbf1e2'],
  amber: ['#935300', '#fdedc8'],
  red: ['#b0322a', '#fde2dd'],
  violet: ['#6849b8', '#eae4fa'],
};
const DARK: Record<Color, [string, string]> = {
  ink: ['#e8e8eb', '#2b2b2f'],
  gray: ['#c4c4cc', '#333338'],
  blue: ['#a0c6fa', '#1c3452'],
  green: ['#83d6aa', '#1a3a2a'],
  amber: ['#efbd6c', '#423317'],
  red: ['#f8aea7', '#482623'],
  violet: ['#c9bbf8', '#332b4e'],
};
export const MARKER = '#ffd84d';
export const stroke = (c: Color) => LIGHT[c][0];
export const fill = (c: Color) => LIGHT[c][1];
export const swatch = (c: Color, dark: boolean) => (dark ? DARK : LIGHT)[c][0];
export const colorOf = (hex: string) => COLORS.find(c => LIGHT[c][0] === hex || LIGHT[c][1] === hex);
export const theme = { dark: false };
export const paper = () => (theme.dark ? '#161618' : '#ffffff');
export const desk = () => (theme.dark ? '#0f0f11' : '#f5f5f6');
export const ink = () => (theme.dark ? '#eeeef0' : '#1b1b1f');
export const muted = () => (theme.dark ? '#a0a0a9' : '#66666e');
export const line = () => (theme.dark ? '#313136' : '#e1e1e4');

const flipped = new Map<string, string>([
  [MARKER, '#a8861c'],
  ['#ffffff', '#161618'],
]);
for (const c of COLORS) for (const i of [0, 1] as const) flipped.set(LIGHT[c][i], DARK[c][i]);
let probe: CanvasRenderingContext2D | null = null;
export const plain = (color: string) => {
  probe ??= document.createElement('canvas').getContext('2d')!;
  probe.fillStyle = '#000';
  probe.fillStyle = color;
  return probe.fillStyle as string;
};
const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function luminance(color: string) {
  const hex = plain(color),
    [r, g, b] = [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a) + 0.05, luminance(b) + 0.05];
  return Math.max(x, y) / Math.min(x, y);
};
function flip(color: string, light = (l: number) => 0.12 + (1 - l) * 0.8) {
  const hex = plain(color);
  if (hex[0] !== '#') return color;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round(h * 60)}, ${Math.round(s * 100)}%, ${Math.round(100 * light(l))}%)`;
}
const READABLE = 4.5;
function legible(color: string) {
  const out = flip(color);
  if (plain(color)[0] !== '#') return out;
  const onInk = Math.min(READABLE, contrast(color, LIGHT.ink[0])),
    onPaper = Math.min(READABLE, contrast(color, '#ffffff')),
    asLine = contrast(color, '#ffffff') > contrast(color, LIGHT.ink[0]);
  const against = asLine ? '#161618' : DARK.ink[0],
    goal = asLine ? onPaper : onInk;
  if (contrast(out, against) >= goal && luminance(out) > luminance(against) === asLine) return out;
  const [h, s, l] = out.match(/[\d.]+/g)!.map(Number) as [number, number, number];
  for (let at = l; at >= 0 && at <= 100; at += asLine ? 1 : -1) {
    const next = `hsl(${h}, ${s}%, ${at}%)`;
    if (contrast(next, against) >= goal && luminance(next) > luminance(against) === asLine) return next;
  }
  return out;
}
export const stored = (color: string) =>
  theme.dark ? plain(flip(color, l => Math.max(0, Math.min(1, 1 - (l - 0.12) / 0.8)))) : color;
export function css(color: string) {
  if (!theme.dark) return color;
  let out = flipped.get(color);
  if (!out) flipped.set(color, (out = legible(color)));
  return out;
}
let onPage = { page: '#ffffff', mark: '#1b1b1f', soft: '#66666e' };
export function setPage(color: string) {
  const solid = plain(color),
    page = solid[0] === '#' ? solid : paper(),
    pick = (a: string, b: string) => (contrast(a, page) >= contrast(b, page) ? a : b);
  const mark = pick('#1b1b1f', '#eeeef0'),
    soft = pick('#66666e', '#a0a0a9');
  onPage = { page, mark, soft: contrast(soft, page) >= READABLE ? soft : mark };
}
export const accent = () => onPage.mark;
export const faint = () => onPage.soft;
export const page = () => onPage.page;

export const UI = '"Haffer", "Funnel Sans", system-ui, sans-serif';
export const FONTS = {
  Handwritten: ['Gaegu', 'Excalifont', 'Patrick Hand', 'Kalam'],
  Sans: ['Haffer', 'Matter', 'Funnel Sans', 'Google Sans Flex'],
  Serif: ['Apple Garamond', 'Coconat', 'Goudy Bookletter', 'Behind The Nineties'],
  Mono: ['Geist Mono', 'iA Writer Mono'],
} as const;
export type FontGroup = keyof typeof FONTS;
export const GROUPS = Object.keys(FONTS) as FontGroup[];
const NUMBER: Record<FontGroup, number> = { Handwritten: 5, Sans: 2, Serif: 2, Mono: 3 };
const FALLBACK: Record<FontGroup, string> = {
  Handwritten: 'Gaegu',
  Sans: 'Funnel Sans',
  Serif: 'Goudy Bookletter',
  Mono: 'Geist Mono',
};
const FROM_NUMBER: Record<number, string> = { 1: 'Excalifont', 5: 'Excalifont', 3: 'Geist Mono', 8: 'Geist Mono' };
export const PAID: Record<string, string[]> = {
  Haffer: ['Haffer XH', 'HafferXH-Regular'],
  Matter: ['Matter VF', 'MatterVF'],
  'Apple Garamond': ['Apple Garamond', 'AppleGaramond'],
  'Behind The Nineties': ['Behind The Nineties', 'BehindTheNineties', 'BehindTheNineties-Regular'],
};
export const groupOf = (font: string) => GROUPS.find(g => (FONTS[g] as readonly string[]).includes(font)) ?? 'Sans';
export const fontNumber = (font: string) => NUMBER[groupOf(font)];
export const fontOf = (el: El): string => el.customData?.font ?? FROM_NUMBER[el.fontFamily ?? 5] ?? 'Funnel Sans';
export const fontStack = (font: string) => `"${font}", "${FALLBACK[groupOf(font)]}", system-ui`;
export const weightOf = (font: string) => (font === 'Gaegu' ? 700 : 400);
export const fontCss = (font: string, size: number) => `${weightOf(font)} ${size}px ${fontStack(font)}`;
let installed: Promise<Set<string>> | null = null;
export const fontsHere = () =>
  (installed ??= Promise.all(
    GROUPS.flatMap(g => FONTS[g] as readonly string[]).map(async f => {
      const names = PAID[f];
      if (!names) return f;
      return new FontFace('probe', names.map(n => `local("${n}")`).join(',')).load().then(
        () => f,
        () => '',
      );
    }),
  ).then(list => new Set(list.filter(Boolean))));

export type Style = 'pencil' | 'pen' | 'marker' | 'dashed';
export const styleOf = (el: El): Style =>
  el.customData?.marker
    ? 'marker'
    : el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted'
      ? 'dashed'
      : el.roughness === 0
        ? 'pen'
        : 'pencil';
export type Slop = 0 | 1 | 2;
export const slopOf = (el: El): Slop => (el.type === 'freedraw' ? 0 : (el.customData?.wobble ?? 0));
export const sloppy = (el: El, slop: Slop): Partial<El> => ({
  roughness: styleOf(el) === 'pencil' ? Math.max(1, slop) : 0,
  customData: { ...el.customData, wobble: slop },
});
export const MARKER_SCALE = 7;
export const widthOf = (el: El) => (el.customData?.marker ? el.strokeWidth / MARKER_SCALE : el.strokeWidth);
export function styled(el: El, style: Style): Partial<El> {
  const was = styleOf(el),
    base = widthOf(el),
    { marker, was: before, ...rest } = el.customData ?? {};
  const patch: Partial<El> = {
    roughness: style === 'pencil' ? Math.max(1, slopOf(el)) : 0,
    strokeStyle: style === 'dashed' ? 'dashed' : 'solid',
    strokeWidth: base,
    customData: rest,
  };
  if (el.type !== 'freedraw') rest.wobble = slopOf(el);
  if (style === 'marker')
    Object.assign(patch, {
      strokeWidth: base * MARKER_SCALE,
      opacity: 45,
      customData: { ...rest, marker: 1, was: was === 'marker' ? before : el.strokeColor },
      strokeColor: was === 'marker' ? el.strokeColor : MARKER,
    });
  else if (was === 'marker')
    Object.assign(patch, {
      opacity: 100,
      strokeColor: el.strokeColor === MARKER ? (before ?? stroke('ink')) : el.strokeColor,
    });
  return patch;
}
export type Path = 'straight' | 'curve' | 'elbow';
export const pathOf = (el: El): Path =>
  el.elbowed || el.customData?.path === 'elbow' ? 'elbow' : el.roundness ? 'curve' : 'straight';
