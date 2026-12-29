import type { El } from '../types';
import type { Color, FontGroup, Path, Slop, Style } from '../look';
import type { Ends, Picked } from '../state';
import type { Editor } from './editor';
import { generateKeyBetween } from 'fractional-indexing';
import { bump } from '../scene';
import { isLinear, isShape } from '../geom';
import {
  colorOf,
  fill,
  fontCss,
  fontNumber,
  fontOf,
  FONTS,
  MARKER,
  MARKER_SCALE,
  pathOf,
  sloppy,
  slopOf,
  stroke,
  styled,
  styleOf,
  widthOf,
} from '../look';
import { cornered, fitBox, reroute, straighten } from '../links';
import { settle, SIZES } from '../text';
import { create } from '../files';
import { closed } from '../ink';
import { bow } from './draw';

export interface Defaults {
  color: Color;
  fill: 'none' | 'solid' | 'hatch';
  back: string | null;
  wobble: Slop;
  style: Style;
  path: Path | null;
  ends: Ends;
  width: number;
  font: string;
  size: number;
}
export const WIDTHS = [1, 2, 4];
export class Styling {
  next: Defaults = {
    color: 'ink',
    fill: 'none',
    back: null,
    wobble: 0,
    style: 'pencil',
    path: null,
    ends: 'arrow',
    width: 2,
    font: 'Gaegu',
    size: 16,
  };

  private copied: { from: El; words?: El } | null = null;

  constructor(private ed: Editor) {
    try {
      Object.assign(this.next, JSON.parse(localStorage.getItem('canvas-next') ?? '{}'));
    } catch {}
  }
  base(type: string): Partial<El> {
    const next = this.next,
      bg =
        next.fill === 'none' || type === 'arrow' || type === 'line' || type === 'freedraw' || type === 'text'
          ? 'transparent'
          : (next.back ?? fill(next.color));
    const el = create(type, {
      strokeColor: stroke(next.color),
      backgroundColor: bg,
      fillStyle: next.fill === 'hatch' ? 'hachure' : 'solid',
      strokeWidth: next.width,
      index: this.ed.scene.nextIndex(),
    });
    if (type === 'text') return el;
    const out = { ...el, ...styled(el, next.style) };
    return type === 'freedraw' ? out : { ...out, ...sloppy(out, next.wobble) };
  }
  private look(change: (el: El) => Partial<El> | null, labels = false) {
    if (labels) this.lookAtText(change);
    else this.ed.scene.patch(this.ed.scene.selected, change);
    if (this.ed.text.writing) this.ed.text.place();
    this.ed.scene.onSelect();
  }
  private lookAtText(change: (el: El) => Partial<El> | null) {
    const ids = new Set<string>();
    for (const el of this.ed.scene.picked()) {
      const t = el.type === 'text' ? el : this.ed.label(el);
      if (t) ids.add(t.id);
    }
    const out: El[] = [];
    for (const id of ids) {
      const el = this.ed.scene.get(id)!,
        p = change(el);
      if (!p) continue;
      const next = bump(el, p),
        host = el.containerId ? this.ed.scene.get(el.containerId) : undefined;
      out.push(...(host ? fitBox(next, host) : [{ ...next, ...settle(next) } as El]));
    }
    this.ed.scene.update(out);
  }
  private keep(patch: Partial<Defaults>) {
    Object.assign(this.next, patch);
    try {
      localStorage.setItem('canvas-next', JSON.stringify(this.next));
    } catch {}
  }
  setColor(c: Color) {
    this.keep({ color: c });
    this.ed.scene.begin();
    const texts = this.ed.scene
      .picked()
      .map(el => this.ed.label(el))
      .filter((t): t is El => !!t && t.type === 'text');
    this.look(el => (el.type === 'image' || el.type === 'frame' ? null : { strokeColor: stroke(c) }));
    this.ed.scene.patch(
      texts.map(t => t.id),
      () => ({ strokeColor: stroke(c) }),
    );
    this.ed.scene.end();
  }
  setFill(f: Defaults['fill']) {
    this.keep({ fill: f });
    this.look(el =>
      isShape(el) || el.type === 'line'
        ? {
            backgroundColor:
              f === 'none'
                ? 'transparent'
                : el.backgroundColor !== 'transparent'
                  ? el.backgroundColor
                  : (this.next.back ?? fill(colorOf(el.strokeColor) ?? 'gray')),
            fillStyle: f === 'hatch' ? 'hachure' : 'solid',
          }
        : null,
    );
  }
  setBack(color: string) {
    const none = color === 'transparent',
      frames = this.ed.scene.picked().filter(el => el.type === 'frame');
    this.keep({
      fill: none ? 'none' : this.next.fill === 'hatch' ? 'hatch' : 'solid',
      back: none ? this.next.back : color,
    });
    this.ed.scene.begin();
    this.look(el => {
      if (el.type === 'text') {
        const { back: _, ...rest } = el.customData ?? {};
        return { customData: none ? rest : { ...rest, back: color } };
      }
      return this.fills(el) ? { backgroundColor: color } : null;
    });
    if (!none)
      for (const f of frames) {
        const list = this.ed.scene.list(),
          i = list.findIndex(el => el.frameId === f.id);
        if (i >= 0 && list[i]!.index < f.index)
          this.ed.scene.patch([f.id], () => ({
            index: generateKeyBetween(list[i - 1]?.index ?? null, list[i]!.index),
          }));
      }
    this.ed.scene.end();
  }
  private fills = (el: El) =>
    isShape(el) || el.type === 'frame' || (el.type === 'text' && !el.containerId) || (el.type === 'line' && closed(el));
  toggleFill() {
    const p = this.summary();
    this.setFill((p?.fill ?? this.next.fill) === 'none' ? 'solid' : 'none');
  }
  private drawn = (el: El) => isShape(el) || isLinear(el) || el.type === 'freedraw';
  setStyle(s: Style) {
    this.keep({ style: s });
    this.look(el => (this.drawn(el) ? styled(el, s) : null));
  }
  setSlop(slop: Slop) {
    this.keep({ wobble: slop });
    this.look(el => (isShape(el) || isLinear(el) ? sloppy(el, slop) : null));
  }
  cycleSlop() {
    this.setSlop((((this.summary()?.slop ?? this.next.wobble) + 1) % 3) as Slop);
  }
  setWidth(w: number) {
    this.keep({ width: w });
    this.look(el => (this.drawn(el) ? { strokeWidth: el.customData?.marker ? w * MARKER_SCALE : w } : null));
  }
  setPath(path: Path) {
    this.keep({ path });
    this.look(el => {
      if (!isLinear(el)) return null;
      const { path: _, ...rest } = el.customData ?? {},
        was = pathOf(el);
      const next = {
        ...el,
        elbowed: el.type === 'arrow' && path === 'elbow',
        roundness: path === 'curve' ? { type: 2 } : null,
        customData: path === 'elbow' && el.type === 'line' ? { ...rest, path: 'elbow' } : rest,
      } as El;
      if (path === 'straight' && was !== 'straight') Object.assign(next, straighten(next));
      if (path === 'elbow' && el.type === 'line') Object.assign(next, cornered(next));
      if (path === 'curve') Object.assign(next, next.points!.length === 2 ? bow(this.ed, next) : null);
      const {
        id: _id,
        version: _v,
        ...patch
      } = {
        ...next,
        ...(el.startBinding || el.endBinding || next.elbowed ? reroute(this.ed.scene, next) : null),
      } as El;
      return patch;
    });
  }
  setEnds(ends: Ends) {
    this.keep({ ends });
    this.look(el =>
      isLinear(el)
        ? {
            type: ends === 'none' ? el.type : 'arrow',
            startArrowhead: ends === 'both' ? (el.startArrowhead ?? 'arrow') : null,
            endArrowhead: ends === 'none' ? null : (el.endArrowhead ?? 'arrow'),
          }
        : null,
    );
  }
  copyStyle() {
    const els = this.ed.scene.picked(),
      from = els.find(this.drawn) ?? els.find(el => el.type === 'text');
    if (from) this.copied = { from, words: from.type === 'text' ? from : this.ed.label(from) };
    return !!from;
  }
  pasteStyle() {
    if (!this.copied) return false;
    const { from, words } = this.copied,
      color = words?.strokeColor ?? from.customData?.was ?? from.strokeColor;
    this.ed.scene.begin();
    if (this.drawn(from))
      this.look(el => {
        if (!this.drawn(el)) return null;
        const { marker: _m, was: _w, wobble: _o, ...rest } = el.customData ?? {},
          { marker, was, wobble } = from.customData ?? {};
        return {
          strokeColor: from.strokeColor,
          strokeWidth: from.strokeWidth,
          strokeStyle: from.strokeStyle,
          roughness: from.roughness,
          opacity: from.opacity,
          customData: {
            ...rest,
            ...(marker && { marker }),
            ...(was && { was }),
            ...(wobble != null && { wobble }),
          },
          ...(this.fills(from) &&
            this.fills(el) && { backgroundColor: from.backgroundColor, fillStyle: from.fillStyle }),
          ...(isShape(from) && isShape(el) && { roundness: from.roundness }),
        };
      });
    this.look(
      el => ({
        strokeColor: color,
        ...(words && {
          fontSize: words.fontSize,
          fontFamily: words.fontFamily,
          customData: { ...el.customData, font: fontOf(words) },
        }),
      }),
      true,
    );
    this.ed.scene.end();
    return true;
  }
  setFont(font: string) {
    this.keep({ font });
    const go = () => this.look(el => ({ fontFamily: fontNumber(font), customData: { ...el.customData, font } }), true);
    go();
    void document.fonts.load(fontCss(font, 20)).then(
      l => {
        if (l.length && this.summary()?.font === font) go();
      },
      () => {},
    );
  }
  cycleFont(group: FontGroup, here: Set<string>) {
    const list = (FONTS[group] as readonly string[]).filter(f => here.has(f)),
      now = this.summary()?.font ?? this.next.font;
    this.setFont(list[(list.indexOf(now) + 1) % list.length]!);
  }
  setSize(size: number) {
    this.keep({ size });
    this.look(() => ({ fontSize: size }), true);
  }
  step(by: 1 | -1) {
    const p = this.summary(),
      move = (list: number[], v: number) => {
        const i = by > 0 ? list.findIndex(n => n > v + 0.01) : list.findLastIndex(n => n < v - 0.01);
        return list[i] ?? v;
      };
    if (p?.kind === 'text') this.setSize(move(SIZES, p.size));
    else this.setWidth(move(WIDTHS, p?.width ?? this.next.width));
  }
  cyclePath() {
    const all: Path[] = ['straight', 'curve', 'elbow'];
    this.setPath(all[(all.indexOf(this.summary()?.path ?? this.next.path ?? 'straight') + 1) % 3]!);
  }
  cycleEnds() {
    const all: Ends[] = ['none', 'arrow', 'both'];
    this.setEnds(all[(all.indexOf(this.summary()?.ends ?? this.next.ends) + 1) % 3]!);
  }

  summary(): Picked | null {
    const els = this.ed.scene.picked();
    if (!els.length) return null;
    const drawn = els.find(this.drawn) ?? els[0]!,
      lines = els.every(el => isLinear(el) || el.type === 'freedraw'),
      text = els.map(el => (el.type === 'text' ? el : this.ed.label(el))).find(t => t);
    const kind = lines
      ? 'line'
      : els.every(el => el.type === 'text')
        ? 'text'
        : els.every(el => el.type === 'image' || el.type === 'frame')
          ? 'image'
          : 'shape';
    const line = els.find(isLinear),
      filled = els.find(isShape),
      group = els[0]!.groupIds.at(-1);
    const plane = els.find(this.fills);
    const color = drawn.strokeColor === MARKER ? null : (colorOf(drawn.strokeColor) ?? null),
      back = plane?.type === 'text' ? plane.customData?.back : plane?.backgroundColor;
    return {
      kind,
      count: els.length,
      color: els.every(el => el.strokeColor === drawn.strokeColor || el.type === 'image') ? color : null,
      fill:
        !filled || filled.backgroundColor === 'transparent' ? 'none' : filled.fillStyle === 'solid' ? 'solid' : 'hatch',
      style: styleOf(drawn),
      width: widthOf(drawn),
      path: line ? pathOf(line) : 'straight',
      ends:
        !line || (!line.startArrowhead && !line.endArrowhead)
          ? 'none'
          : line.startArrowhead && line.endArrowhead
            ? 'both'
            : 'arrow',
      font: text ? fontOf(text) : this.next.font,
      size: text?.fontSize ?? this.next.size,
      words: !!text,
      fillable: !!plane,
      shaped: !!filled,
      slop: (filled ?? line) ? slopOf((filled ?? line)!) : null,
      back: back ?? 'transparent',
      grouped: els.length > 1 && !!group && els.every(el => el.groupIds.includes(group)),
      arrows: els.some(isLinear),
    };
  }
}
