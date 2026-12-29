import type { El, Pt } from '../types';
import type { Editor } from './editor';
import type { Defaults } from './styling';
import { bump } from '../scene';
import { isLinear, isShape } from '../geom';
import { colorOf, css, fontCss, fontNumber, fontOf, stroke } from '../look';
import { fitBox } from '../links';
import { flow, LINE, room, settle } from '../text';

export class Writer {
  private box = document.createElement('textarea');
  private edit: { id: string; host: string | null; fresh: boolean } | null = null;

  constructor(private ed: Editor) {
    this.box.className = 'write';
    this.box.spellcheck = false;
    this.box.setAttribute('aria-label', 'Text');
    this.box.addEventListener('input', () => this.typed());
    this.box.addEventListener('blur', () => this.finish());
    this.box.addEventListener('keydown', e => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        this.finish();
        this.ed.host.focus();
      }
    });
    ed.host.append(this.box);
  }
  owns(target: EventTarget | null) {
    return target === this.box;
  }
  writeAt(p: Pt) {
    const under = this.ed.hit(p, true);
    if (under && (isShape(under) || under.type === 'text')) {
      this.write(under);
      return;
    }
    const next = this.ed.style.next,
      el = {
        ...this.ed.style.base('text'),
        ...this.plain(next),
        x: p[0],
        y: p[1] - (next.size * LINE) / 2,
        width: 4,
        height: next.size * LINE,
      } as El;
    this.begin(el, null, true);
  }
  private plain(next: Defaults): Partial<El> {
    return {
      text: '',
      originalText: '',
      fontSize: next.size,
      fontFamily: fontNumber(next.font),
      customData: { font: next.font },
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      lineHeight: LINE,
      autoResize: true,
      backgroundColor: 'transparent',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      strokeColor: stroke(next.color),
    };
  }
  write(el: El) {
    if (el.locked) return;
    if (el.type === 'text') {
      this.begin(el, el.containerId ?? null, false);
      return;
    }
    if (!isShape(el) && el.type !== 'arrow') return;
    const old = this.ed.label(el);
    if (old) {
      this.begin(old, el.id, false);
      return;
    }
    const color = colorOf(el.strokeColor);
    this.begin(
      {
        ...this.ed.style.base('text'),
        ...this.plain(this.ed.style.next),
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: el.id,
        groupIds: el.groupIds,
        frameId: el.frameId,
        strokeColor: color ? stroke(color) : el.strokeColor,
      } as El,
      el.id,
      true,
    );
  }
  private begin(el: El, host: string | null, fresh: boolean) {
    this.finish();
    if (this.ed.tool !== 'select') this.ed.choose('select');
    this.ed.scene.begin();
    if (fresh) this.ed.scene.update([{ ...el, ...settle(el, host ? this.ed.scene.get(host) : undefined) }]);
    this.edit = { id: el.id, host, fresh };
    this.ed.renderer.editing = el.id;
    this.ed.renderer.changed([this.ed.scene.box.get(el.id)!], []);
    this.ed.renderer.refresh();
    this.ed.scene.select([host ?? el.id]);
    this.box.value = el.originalText ?? el.text ?? '';
    this.box.style.display = 'block';
    this.place();
    this.box.focus({ preventScroll: true });
    if (!fresh) this.box.select();
    void document.fonts.load(fontCss(fontOf(el), 20)).then(
      () => {
        if (this.edit?.id === el.id) this.typed();
      },
      () => {},
    );
  }
  private typed() {
    const e = this.edit;
    if (!e) return;
    const el = this.ed.scene.get(e.id),
      host = e.host ? this.ed.scene.get(e.host) : undefined;
    if (!el) {
      this.finish();
      return;
    }
    const next = bump(el, { originalText: this.box.value, text: this.box.value });
    this.ed.scene.update(host ? fitBox(next, host) : [{ ...next, ...settle(next) }]);
    this.place();
  }
  place() {
    const edit = this.edit,
      el = edit && this.ed.scene.get(edit.id);
    if (!el) return;
    const style = this.box.style,
      zoom = this.ed.view.z,
      host = edit.host ? this.ed.scene.get(edit.host) : undefined,
      font = fontOf(el),
      size = el.fontSize ?? 20;
    const fixed = host ? (isLinear(host) ? el.width + 2 : room(host)[0]) : el.autoResize === false ? el.width : 0;
    const w = fixed || flow(this.box.value || ' ', font, size).width + 2,
      x = host && !isLinear(host) ? host.x + host.width / 2 - w / 2 : el.x - (host ? 1 : 0);
    const [sx, sy] = this.ed.view.screen(x, el.y);
    style.font = fontCss(font, size);
    style.lineHeight = String(el.lineHeight ?? LINE);
    style.width = w + 'px';
    style.height = el.height + 1 + 'px';
    style.whiteSpace = fixed ? 'pre-wrap' : 'pre';
    style.textAlign = el.textAlign ?? 'left';
    style.color = css(el.strokeColor);
    style.transformOrigin = `${w / 2}px ${el.height / 2}px`;
    style.transform = `translate(${sx - (w / 2) * (1 - zoom)}px,${sy - (el.height / 2) * (1 - zoom)}px) scale(${zoom}) rotate(${el.angle}rad)`;
  }
  get writing() {
    return !!this.edit;
  }
  finish() {
    const e = this.edit;
    if (!e) return;
    this.edit = null;
    this.box.style.display = 'none';
    const el = this.ed.scene.get(e.id);
    this.ed.renderer.editing = null;
    if (el && !this.box.value.trim()) this.ed.scene.patch([e.id], () => ({ isDeleted: true }));
    else if (el && this.ed.scene.box.get(e.id)) this.ed.renderer.changed([this.ed.scene.box.get(e.id)!], []);
    this.ed.scene.end();
    if (el && !this.box.value.trim() && !e.host) this.ed.scene.select([]);
  }
}
