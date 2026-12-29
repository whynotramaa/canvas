import type { El, FileData } from './types';
import { nonce, uid, withIndexes } from './scene';
import { stroke } from './look';

interface Doc {
  elements: El[];
  files: Record<string, FileData>;
  background: string;
  rest: Record<string, unknown>;
}
const BLANK = {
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
export const create = (type: string, props: Partial<El>): El =>
  ({
    ...BLANK,
    id: uid(),
    type,
    seed: Math.abs(nonce()) || 1,
    versionNonce: nonce(),
    updated: Date.now(),
    index: '',
    groupIds: [],
    ...props,
  }) as El;
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
function clean(raw: unknown): El | null {
  if (!isRecord(raw) || typeof raw.type !== 'string' || raw.type === 'selection') return null;
  const el: El = {
    ...BLANK,
    seed: 1,
    versionNonce: 0,
    updated: 0,
    index: '',
    ...raw,
    type: raw.type,
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
  };
  el.x = num(raw.x, 0);
  el.y = num(raw.y, 0);
  el.width = num(raw.width, 0);
  el.height = num(raw.height, 0);
  el.angle = num(raw.angle, 0);
  el.opacity = num(raw.opacity, 100);
  el.strokeWidth = num(raw.strokeWidth, 2);
  el.version = num(raw.version, 1);
  if (!Array.isArray(raw.groupIds)) el.groupIds = [];
  if (raw.type === 'arrow' || raw.type === 'line' || raw.type === 'freedraw') {
    if (
      !Array.isArray(raw.points) ||
      !raw.points.every((p: unknown) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    )
      return null;
    if (!raw.points.length) return null;
  }
  if (raw.type === 'text' && typeof raw.text !== 'string') return null;
  return el;
}
export function parse(text: string): Doc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This is not an Excalidraw file.');
  }
  if (!isRecord(raw) || !Array.isArray(raw.elements)) throw new Error('This is not an Excalidraw file.');
  const { elements, files, canvasComments, ...rest } = raw;
  const list = [...elements, ...(Array.isArray(canvasComments) ? canvasComments : [])]
    .map(clean)
    .filter((el): el is El => !!el);
  const kept: Record<string, FileData> = {},
    background = isRecord(raw.appState) ? raw.appState.viewBackgroundColor : null;
  for (const [id, f] of Object.entries(isRecord(files) ? files : {}))
    if (isRecord(f) && typeof f.dataURL === 'string' && f.dataURL.startsWith('data:image/'))
      kept[id] = { ...f, id } as FileData;
  return {
    elements: withIndexes(list),
    files: kept,
    background: typeof background === 'string' ? background : '#ffffff',
    rest,
  };
}
export function serialize(
  els: El[],
  files: Record<string, FileData>,
  background: string,
  rest: Record<string, unknown> = {},
) {
  const notes = els.filter(el => el.type === 'comment' && !el.isDeleted);
  return JSON.stringify(
    {
      ...rest,
      type: 'excalidraw',
      version: rest.version ?? 2,
      source: rest.source ?? location.origin,
      elements: els.filter(el => el.type !== 'comment' && !el.isDeleted),
      appState: { ...(isRecord(rest.appState) ? rest.appState : {}), viewBackgroundColor: background },
      files,
      ...(notes.length && { canvasComments: notes }),
    },
    null,
    2,
  );
}
export function copyOf(els: El[], dx = 0, dy = 0): El[] {
  const ids = new Map(els.map(el => [el.id, uid()])),
    groups = new Map<string, string>();
  const group = (g: string) => {
    if (!groups.has(g)) groups.set(g, uid());
    return groups.get(g)!;
  };
  const link = <T extends { elementId: string } | null | undefined>(b: T): T =>
    b && ids.has(b.elementId) ? { ...b, elementId: ids.get(b.elementId)! } : (null as T);
  return els.map(el => ({
    ...el,
    id: ids.get(el.id)!,
    x: el.x + dx,
    y: el.y + dy,
    index: '',
    seed: Math.abs(nonce()) || 1,
    version: 1,
    versionNonce: nonce(),
    updated: Date.now(),
    groupIds: el.groupIds.map(group),
    frameId: el.frameId ? (ids.get(el.frameId) ?? el.frameId) : null,
    boundElements: el.boundElements?.filter(b => ids.has(b.id)).map(b => ({ ...b, id: ids.get(b.id)! })) ?? null,
    ...(el.points && { startBinding: link(el.startBinding), endBinding: link(el.endBinding) }),
    ...(el.containerId && { containerId: ids.get(el.containerId) ?? null }),
  }));
}
export const readAs = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });
export function decode(url: string) {
  return new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error('Could not read this image.'));
    i.src = url;
  });
}
export async function takeImage(blob: Blob): Promise<{ file: FileData; image: HTMLImageElement }> {
  let mimeType = blob.type,
    dataURL = await readAs(blob),
    image = await decode(dataURL);
  const long = Math.max(image.naturalWidth, image.naturalHeight);
  if (mimeType !== 'image/svg+xml' && mimeType !== 'image/gif' && (long > 1600 || blob.size > 1.5e6)) {
    const k = Math.min(1, 1600 / long),
      c = document.createElement('canvas');
    c.width = Math.round(image.naturalWidth * k);
    c.height = Math.round(image.naturalHeight * k);
    c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
    dataURL = c.toDataURL('image/webp', 0.85);
    mimeType = dataURL.slice(5, dataURL.indexOf(';'));
    image = await decode(dataURL);
  }
  return { file: { id: uid(), mimeType, dataURL, created: Date.now() }, image };
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Canvas';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
