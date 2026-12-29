import { generateNKeysBetween } from 'fractional-indexing';
import { bump } from '../scene';
import { bounds, union } from '../geom';
import { create, download, parse, serialize } from '../files';
import { get, say } from '../state';
import { withLabels } from '../editor/arrange';
import { current, editor, env, files, fitted, run, scene, wall, wallView, shown } from './world';
import { keepFiles, need, usedFiles } from './media';
import { make, openPage, unused } from './pages';

export async function saveFile() {
  await need(scene.list());
  const p = current();
  download(
    new Blob([serialize(scene.list(), usedFiles(scene.list()), p.background, p.rest)], { type: 'application/json' }),
    p.name + '.excalidraw',
  );
}
export async function openFile(f: File) {
  const doc = parse(await f.text());
  for (const [id, file] of Object.entries(doc.files)) files.set(id, file);
  await keepFiles(Object.values(doc.files));
  const page = await make(
    unused(f.name.replace(/\.(excalidraw|json)$/i, '') || 'Untitled'),
    { background: doc.background, rest: doc.rest },
    doc.elements,
  );
  await openPage(page.id);
}
export function choose(accept: string, take: (f: File[]) => unknown) {
  const i = document.createElement('input');
  i.type = 'file';
  i.accept = accept;
  i.multiple = accept.includes('image');
  i.onchange = () => run(() => take([...(i.files ?? [])]));
  i.click();
}
export async function output(kind: 'png' | 'svg') {
  const list = scene.selected.size
    ? withLabels(editor, scene.selected)
    : scene.list().filter(el => el.type !== 'comment');
  if (!list.length) {
    say('There is nothing to export yet.');
    return;
  }
  await need(list);
  const m = await import('../export');
  download(kind === 'png' ? await m.png(list, env) : await m.svg(list, env, files), `${current().name}.${kind}`);
}
export async function arrange() {
  const { tidy } = await import('../tidy');
  if (get().mode === 'overview') {
    if (shown !== wall) return;
    tidy(wall, new Set(wall.selected.size > 1 ? wall.selected : []));
    await wallView.glide(fitted(wall, wallView));
  } else if (get().mode === 'page' && !tidy(scene, new Set(scene.selected.size > 1 ? scene.selected : [])))
    say('Everything is already tidy.');
}
export function toFrame() {
  const els = withLabels(editor, scene.selected).filter(el => el.type !== 'frame');
  if (!els.length) return;
  const b = union(els.map(bounds)),
    frame = create('frame', {
      x: b[0] - 32,
      y: b[1] - 32,
      width: b[2] - b[0] + 64,
      height: b[3] - b[1] + 64,
      name: 'Frame',
      index: scene.nextIndex(),
    });
  scene.begin();
  scene.update([frame]);
  scene.patch(
    els.map(el => el.id),
    () => ({ frameId: frame.id }),
  );
  scene.end();
  scene.select([frame.id]);
}
export function order(front: boolean) {
  const ids = new Set(withLabels(editor, scene.selected).map(el => el.id)),
    all = scene.list(),
    mine = all.filter(el => ids.has(el.id));
  if (!mine.length || mine.length === all.length) return;
  const keys = front
    ? generateNKeysBetween(all.at(-1)!.index, null, mine.length)
    : generateNKeysBetween(null, all[0]!.index, mine.length);
  scene.update(mine.map((el, i) => bump(el, { index: keys[i]! })));
}
