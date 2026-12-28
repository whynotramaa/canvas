import type { El } from './types';

export const COLORS = ['ink', 'gray', 'blue', 'green', 'amber', 'red', 'violet'] as const;
export type Color = (typeof COLORS)[number];
const LIGHT: Record<Color, [string, string]> = {
  ink: ['#1f1f23', '#f2f2f4'], gray: ['#66666e', '#ededf0'], blue: ['#2563b8', '#dfeafb'], green: ['#1c7048', '#dbf1e2'],
  amber: ['#935300', '#fdedc8'], red: ['#b0322a', '#fde2dd'], violet: ['#6849b8', '#eae4fa'],
};
const DARK: Record<Color, [string, string]> = {
  ink: ['#e8e8eb', '#2b2b2f'], gray: ['#a0a0a9', '#333338'], blue: ['#86b6f7', '#1c3452'], green: ['#6cc797', '#1a3a2a'],
  amber: ['#e6ae57', '#423317'], red: ['#f2928a', '#482623'], violet: ['#b7a4f2', '#332b4e'],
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
export const accent = ink;
export const muted = () => (theme.dark ? '#a0a0a9' : '#66666e');
export const line = () => (theme.dark ? '#313136' : '#e1e1e4');

const flipped = new Map<string, string>([[MARKER, '#a8861c'], ['#ffffff', '#161618']]);
for (const c of COLORS) for (const i of [0, 1] as const) flipped.set(LIGHT[c][i], DARK[c][i]);
let probe: CanvasRenderingContext2D | null = null;
export const plain = (color: string) => { probe ??= document.createElement('canvas').getContext('2d')!; probe.fillStyle = '#000'; probe.fillStyle = color; return probe.fillStyle as string; };
function flip(color: string, light = (l: number) => .12 + (1 - l) * .8) {
  const hex = plain(color);
  if (hex[0] !== '#') return color;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `hsl(${Math.round(h * 60)}, ${Math.round(s * 100)}%, ${Math.round(100 * light(l))}%)`;
}
export const picked = (color: string) => theme.dark ? plain(flip(color, l => Math.max(0, Math.min(1, 1 - (l - .12) / .8)))) : color;
export function css(color: string) {
  if (!theme.dark) return color;
  let out = flipped.get(color);
  if (!out) flipped.set(color, out = flip(color));
  return out;
}

export const FONTS = {
  Handwritten: ['Gaegu', 'Excalifont', 'Patrick Hand', 'Kalam'],
  Sans: ['Haffer', 'Matter', 'Funnel Sans', 'Google Sans Flex'],
  Serif: ['Apple Garamond', 'Coconat', 'Goudy Bookletter', 'Behind The Nineties'],
  Mono: ['Geist Mono', 'iA Writer Mono'],
} as const;
export type FontGroup = keyof typeof FONTS;
export const GROUPS = Object.keys(FONTS) as FontGroup[];
const NUMBER: Record<FontGroup, number> = { Handwritten: 5, Sans: 2, Serif: 2, Mono: 3 };
const FALLBACK: Record<FontGroup, string> = { Handwritten: 'Gaegu', Sans: 'Funnel Sans', Serif: 'Goudy Bookletter', Mono: 'Geist Mono' };
const FROM_NUMBER: Record<number, string> = { 1: 'Excalifont', 5: 'Excalifont', 3: 'Geist Mono', 8: 'Geist Mono' };
const PAID: Record<string, string[]> = {
  Haffer: ['Haffer XH', 'HafferXH-Regular'], Matter: ['Matter VF', 'MatterVF'],
  'Apple Garamond': ['Apple Garamond', 'AppleGaramond'], 'Behind The Nineties': ['Behind The Nineties', 'BehindTheNineties', 'BehindTheNineties-Regular'],
};
export const groupOf = (font: string) => GROUPS.find(g => (FONTS[g] as readonly string[]).includes(font)) ?? 'Sans';
export const fontNumber = (font: string) => NUMBER[groupOf(font)];
export const fontOf = (el: El): string => el.customData?.font ?? FROM_NUMBER[el.fontFamily ?? 5] ?? 'Funnel Sans';
export const fontStack = (font: string) => `"${font}", "${FALLBACK[groupOf(font)]}", system-ui`;
export const fontCss = (font: string, size: number) => `${font === 'Gaegu' ? 700 : 400} ${size}px ${fontStack(font)}`;
let installed: Promise<Set<string>> | null = null;
export const fontsHere = () => (installed ??= Promise.all(GROUPS.flatMap(g => FONTS[g] as readonly string[]).map(async f => {
  const names = PAID[f];
  if (!names) return f;
  return new FontFace('probe', names.map(n => `local("${n}")`).join(',')).load().then(() => f, () => '');
})).then(list => new Set(list.filter(Boolean))));

export type Style = 'pencil' | 'pen' | 'marker' | 'dashed';
export const styleOf = (el: El): Style => el.customData?.marker ? 'marker' : el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted' ? 'dashed' : el.roughness === 0 ? 'pen' : 'pencil';
export type Slop = 0 | 1 | 2;
export const slopOf = (el: El): Slop => el.type === 'freedraw' ? 0 : el.customData?.slop ?? Math.max(0, Math.min(2, Math.round(el.roughness)));
export const sloppy = (el: El, slop: Slop): Partial<El> => ({ roughness: styleOf(el) === 'pencil' ? Math.max(1, slop) : 0, customData: { ...el.customData, slop } });
export const MARKER_SCALE = 7;
export const widthOf = (el: El) => el.customData?.marker ? el.strokeWidth / MARKER_SCALE : el.strokeWidth;
export function styled(el: El, style: Style): Partial<El> {
  const was = styleOf(el), base = widthOf(el), { marker, was: before, ...rest } = el.customData ?? {};
  const patch: Partial<El> = { roughness: style === 'pencil' ? Math.max(1, slopOf(el)) : 0, strokeStyle: style === 'dashed' ? 'dashed' : 'solid', strokeWidth: base, customData: rest };
  if (el.type !== 'freedraw') rest.slop = slopOf(el);
  if (style === 'marker') Object.assign(patch, { strokeWidth: base * MARKER_SCALE, opacity: 45, customData: { ...rest, marker: 1, was: was === 'marker' ? before : el.strokeColor }, strokeColor: was === 'marker' ? el.strokeColor : MARKER });
  else if (was === 'marker') Object.assign(patch, { opacity: 100, strokeColor: el.strokeColor === MARKER ? before ?? stroke('ink') : el.strokeColor });
  return patch;
}
export type Path = 'straight' | 'curve' | 'elbow';
export const pathOf = (el: El): Path => el.elbowed || el.customData?.path === 'elbow' ? 'elbow' : el.roundness ? 'curve' : 'straight';
