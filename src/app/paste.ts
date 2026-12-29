import type { El, Pt } from '../types';
import { bounds, union } from '../geom';
import { copyOf, create, parse, takeImage } from '../files';
import { fontNumber, stroke } from '../look';
import { settle } from '../text';
import { add as addElements, reveal, withLabels } from '../editor/arrange';
import { editor, files, images, pointerSpot, scene, view } from './world';
import { fetchImages, keepFiles, usedFiles } from './media';

export async function addImages(list: Blob[], at = pointerSpot()) {
  const added: El[] = [];
  for (const blob of list) {
    const { file, image } = await takeImage(blob),
      fit = Math.min(
        1,
        (view.w * 0.6) / view.z / (image.naturalWidth || 300),
        (view.h * 0.6) / view.z / (image.naturalHeight || 200),
      );
    files.set(file.id, file);
    images.set(file.id, image);
    await keepFiles([file]);
    const width = (image.naturalWidth || 300) * fit,
      height = (image.naturalHeight || 200) * fit;
    added.push(
      create('image', {
        fileId: file.id,
        status: 'saved',
        scale: [1, 1],
        crop: null,
        x: at[0] - width / 2 + added.length * 24,
        y: at[1] - height / 2 + added.length * 24,
        width,
        height,
        strokeColor: 'transparent',
      }),
    );
  }
  addElements(editor, added);
  editor.pick('select');
  scene.select(added.map(el => el.id));
}
function insert(els: El[], at: Pt) {
  const b = union(els.map(bounds));
  addElements(editor, copyOf(els, at[0] - (b[0] + b[2]) / 2, at[1] - (b[1] + b[3]) / 2));
}
export async function pasteText(text: string, at = pointerSpot()) {
  if (/^\s*\{/.test(text) && (await pasteExcalidraw(text, at))) return;
  if (/^\s*(```|---|%%|graph|flowchart)/.test(text) && (await pasteMermaid(text))) return;
  if (text.trim()) pastePlain(text, at);
}
async function pasteExcalidraw(text: string, at: Pt) {
  let raw: { type?: unknown; elements?: unknown } | null = null;
  try {
    raw = JSON.parse(text);
  } catch {}
  if (!raw || !Array.isArray(raw.elements) || !String(raw.type).startsWith('excalidraw')) return false;
  const doc = parse(text),
    list = doc.elements.filter(el => !el.isDeleted);
  for (const [id, f] of Object.entries(doc.files)) files.set(id, f);
  await keepFiles(Object.values(doc.files));
  if (list.length) {
    insert(list, at);
    fetchImages(list);
  }
  return true;
}
async function pasteMermaid(text: string) {
  const m = await import('../mermaid/build');
  if (!m.isMermaid(text)) return false;
  const { font, wobble } = editor.style.next;
  await document.fonts.load(`700 20px "${font}"`);
  insert(m.build(text, font, wobble), editor.middle());
  reveal(editor, scene.picked());
  return true;
}
function pastePlain(text: string, at: Pt) {
  const el = editor.style.base('text') as El,
    next = editor.style.next,
    block = {
      ...el,
      text,
      originalText: text.trimEnd(),
      fontSize: next.size,
      fontFamily: fontNumber(next.font),
      customData: { font: next.font },
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      lineHeight: 1.25,
      autoResize: true,
      backgroundColor: 'transparent',
      opacity: 100,
      strokeColor: stroke(next.color),
      x: at[0],
      y: at[1],
    } as El;
  const done = { ...block, ...settle(block) } as El;
  addElements(editor, [{ ...done, x: at[0] - done.width / 2, y: at[1] - done.height / 2 }]);
}
export function copyData() {
  const els = withLabels(editor, scene.selected);
  return JSON.stringify({ type: 'excalidraw/clipboard', elements: els, files: usedFiles(els) });
}
