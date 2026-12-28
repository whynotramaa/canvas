import type { El, FileData } from './types';
import { bounds, center, grow, union } from './geom';
import { css, fontCss, fontOf, faint, line } from './look';
import { ink, PathText } from './ink';
import { labelOf, picture, type Env } from './paint';
import { baseline, LINE, widthIn } from './text';
import { readAs } from './files';
import { FACES } from './faces';

const n = (v: unknown) => +Number(v).toFixed(2) || 0;
const word = (s: unknown) => String(s).replace(/[^\w-]/g, '_');
const colour = (c: unknown) =>
  typeof c === 'string' && /^(#[0-9a-f]+|[a-z]+|(rgb|hsl)a?\([\d\s.,%/+-]*(deg)?[\d\s.,%/+-]*\))$/i.test(c)
    ? c
    : 'transparent';
const safe = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const area = (els: El[]) =>
  grow(
    union(
      els.map(el => {
        const b = bounds(el);
        return el.type === 'frame' ? [b[0], b[1] - 24, b[2], b[3]] : b;
      }),
    ),
    32,
  );
export async function png(els: El[], env: Env) {
  const box = area(els),
    w = box[2] - box[0],
    h = box[3] - box[1],
    k = Math.min(2, 12000 / Math.max(w, h));
  const canvas = picture(els, box, w * k, h * k, env, env.background);
  return new Promise<Blob>((ok, no) =>
    canvas.toBlob(b => (b ? ok(b) : no(new Error('This drawing is too large for a PNG.'))), 'image/png'),
  );
}
export async function svg(els: El[], env: Env, files: Map<string, FileData>) {
  const box = area(els),
    out: string[] = [],
    defs: string[] = [],
    fonts = new Set<string>(),
    clips = new Set<string>();
  for (const el of els) {
    if (el.type === 'comment') continue;
    const c = center(el),
      turn = el.angle ? ` rotate(${n((el.angle * 180) / Math.PI)} ${n(c[0] - el.x)} ${n(c[1] - el.y)})` : '',
      body: string[] = [];
    const host = el.containerId ? env.get(el.containerId) : undefined;
    if (el.type === 'text') {
      const font = String(fontOf(el)).replace(/[^\w -]/g, ''),
        size = n(el.fontSize) || 20,
        lh = n(el.lineHeight) || LINE,
        align = el.textAlign ?? 'left',
        base = baseline(font, size, lh);
      fonts.add(font);
      if (!host && el.customData?.back)
        body.push(
          `<rect x="-4" y="-2" width="${n(el.width + 8)}" height="${n(el.height + 4)}" rx="6" fill="${colour(css(el.customData.back))}"/>`,
        );
      (el.text ?? '').split('\n').forEach((t, i) => {
        const x = align === 'left' ? 0 : (el.width - widthIn(t, font, size)) * (align === 'center' ? 0.5 : 1);
        body.push(
          `<text xml:space="preserve" x="${n(x)}" y="${n(i * size * lh + base)}" style="font:${safe(fontCss(font, size))}" fill="${colour(css(el.strokeColor))}">${safe(t)}</text>`,
        );
      });
    } else if (el.type === 'image') {
      const f = files.get(el.fileId ?? ''),
        c2 = el.crop,
        [sx, sy] = el.scale ?? [1, 1];
      const flip =
        sx < 0 || sy < 0
          ? ` transform="translate(${sx < 0 ? n(el.width) : 0} ${sy < 0 ? n(el.height) : 0}) scale(${n(sx)} ${n(sy)})"`
          : '';
      if (f && c2)
        body.push(
          `<svg width="${n(el.width)}" height="${n(el.height)}" viewBox="${n(c2.x)} ${n(c2.y)} ${n(c2.width)} ${n(c2.height)}" preserveAspectRatio="none"><image href="${safe(f.dataURL)}" width="${n(c2.naturalWidth)}" height="${n(c2.naturalHeight)}" preserveAspectRatio="none"/></svg>`,
        );
      else if (f)
        body.push(
          `<image href="${safe(f.dataURL)}" width="${n(el.width)}" height="${n(el.height)}" preserveAspectRatio="none"${flip}/>`,
        );
    } else if (el.type === 'frame')
      body.push(
        `<rect width="${n(el.width)}" height="${n(el.height)}" rx="8" fill="${el.backgroundColor === 'transparent' ? 'none' : colour(css(el.backgroundColor))}" stroke="${line()}"/><text y="-7" font-family="system-ui" font-size="13" fill="${faint()}">${safe(String(el.name || 'Frame'))}</text>`,
      );
    else
      for (const l of ink(el, true, () => new PathText())) {
        const color = colour(css(l.back ? el.backgroundColor : el.strokeColor)),
          alpha = l.alpha < 1 ? ` opacity="${n(l.alpha)}"` : '';
        body.push(
          l.width
            ? `<path d="${l.path.d}" fill="none" stroke="${color}" stroke-width="${n(l.width)}" stroke-linecap="round" stroke-linejoin="round"${l.dash ? ` stroke-dasharray="${l.dash.map(n).join(' ')}"` : ''}${alpha}/>`
            : `<path d="${l.path.d}" fill="${color}"${alpha}/>`,
        );
      }
    const frame = el.frameId ? env.get(el.frameId) : undefined,
      clipped = frame && 'f-' + word(frame.id);
    if (frame && !clips.has(clipped!)) {
      clips.add(clipped!);
      defs.push(
        `<clipPath id="${clipped}"><rect x="${n(frame.x)}" y="${n(frame.y)}" width="${n(frame.width)}" height="${n(frame.height)}" rx="8"/></clipPath>`,
      );
    }
    const label = labelOf(el, env),
      id = 'l-' + word(el.id);
    if (label) {
      const r = box[2] - box[0],
        h = box[3] - box[1];
      defs.push(
        `<clipPath id="${id}"><path clip-rule="evenodd" d="M${n(box[0])} ${n(box[1])}h${n(r)}v${n(h)}h${n(-r)}ZM${n(label.x - 6)} ${n(label.y - 1)}h${n(label.width + 12)}v${n(label.height + 2)}h${n(-label.width - 12)}Z"/></clipPath>`,
      );
    }
    const inner = `<g transform="translate(${n(el.x)} ${n(el.y)})${turn}"${el.opacity < 100 ? ` opacity="${n(el.opacity / 100)}"` : ''}>${body.join('')}</g>`,
      g = label ? `<g clip-path="url(#${id})">${inner}</g>` : inner;
    out.push(clipped ? `<g clip-path="url(#${clipped})">${g}</g>` : g);
  }
  const faces = await Promise.all(
    [...fonts]
      .filter(f => Object.hasOwn(FACES, f))
      .map(async f => `@font-face{font-family:"${f}";src:url(${await readAs(await (await fetch(FACES[f]!)).blob())})}`),
  );
  const [x, y, r, b] = box;
  return new Blob(
    [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(x)} ${n(y)} ${n(r - x)} ${n(b - y)}" width="${n(r - x)}" height="${n(b - y)}"><defs><style>${faces.join('')}</style>${defs.join('')}</defs><rect x="${n(x)}" y="${n(y)}" width="100%" height="100%" fill="${colour(env.background)}"/>${out.join('')}</svg>`,
    ],
    { type: 'image/svg+xml' },
  );
}
