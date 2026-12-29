import type { El, FileData } from './types';
import { newer } from './scene';

export interface Room {
  id: string;
  key: string;
  owner?: string;
}
export interface Page {
  id: string;
  name: string;
  tags: string[];
  background: string;
  edited: number;
  created: number;
  named?: number;
  deleted?: number;
  room?: Room;
  view?: [number, number, number];
  words?: string;
  rest?: Record<string, unknown>;
}
export interface Version {
  id: string;
  page: string;
  at: number;
  elements: El[];
  background: string;
}
type Name = 'pages' | 'elements' | 'files' | 'thumbnails' | 'versions';
const DAY = 864e5;
const wait = <T>(q: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
const done = (t: IDBTransaction) =>
  new Promise<void>((ok, no) => {
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => no(t.error ?? new Error('Storage stopped'));
  });
let db: Promise<IDBDatabase> | null = null;
const open = () =>
  (db ??= new Promise((ok, no) => {
    const request = indexedDB.open('canvas', 1);
    request.onupgradeneeded = () => {
      const d = request.result;
      d.createObjectStore('pages', { keyPath: 'id' });
      d.createObjectStore('elements');
      d.createObjectStore('files', { keyPath: 'id' });
      d.createObjectStore('thumbnails');
      d.createObjectStore('versions', { keyPath: 'id' }).createIndex('page', 'page');
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        db = null;
      };
      request.result.onclose = () => {
        db = null;
      };
      ok(request.result);
    };
    request.onerror = () => {
      db = null;
      no(request.error);
    };
  }));
const tx = async (names: Name | Name[], mode: IDBTransactionMode = 'readonly') => {
  try {
    return (await open()).transaction(names, mode);
  } catch {
    db = null;
    return (await open()).transaction(names, mode);
  }
};
const span = (id: string) => IDBKeyRange.bound([id], [id, []]);
const channel = new BroadcastChannel('canvas');
type News = { page: string; els?: El[]; meta?: Page };
export const listen = (hear: (news: News) => void) => {
  channel.onmessage = e => hear(e.data);
};

export const pages = async () => wait((await tx('pages')).objectStore('pages').getAll() as IDBRequest<Page[]>);
export async function savePage(page: Page) {
  const t = await tx('pages', 'readwrite');
  t.objectStore('pages').put(page);
  await done(t);
  channel.postMessage({ page: page.id, meta: page } satisfies News);
}
export const elements = async (id: string) =>
  wait((await tx('elements')).objectStore('elements').getAll(span(id)) as IDBRequest<El[]>);
export async function saveElements(page: string, els: El[]) {
  const transaction = await tx('elements', 'readwrite'),
    store = transaction.objectStore('elements');
  for (const el of els) {
    const key = [page, el.id],
      held = store.get(key);
    held.onsuccess = () => {
      if (!held.result || newer(el, held.result)) store.put(el, key);
    };
  }
  await done(transaction);
  channel.postMessage({ page, els } satisfies News);
}
export async function file(id: string) {
  return wait((await tx('files')).objectStore('files').get(id) as IDBRequest<FileData | undefined>);
}
export async function saveFiles(list: FileData[]) {
  if (!list.length) return;
  const t = await tx('files', 'readwrite');
  for (const f of list) t.objectStore('files').put(f);
  await done(t);
}
export async function thumb(key: string) {
  return wait(
    (await tx('thumbnails')).objectStore('thumbnails').get(key) as IDBRequest<{ at: number; blob: Blob } | undefined>,
  );
}
export async function saveThumb(key: string, at: number, blob: Blob) {
  const t = await tx('thumbnails', 'readwrite');
  t.objectStore('thumbnails').put({ at, blob }, key);
  await done(t);
}
export const versions = async (page: string) =>
  (await wait((await tx('versions')).objectStore('versions').index('page').getAll(page) as IDBRequest<Version[]>)).sort(
    (a, b) => b.at - a.at,
  );
export async function saveVersion(v: Version) {
  const transaction = await tx('versions', 'readwrite'),
    store = transaction.objectStore('versions'),
    keys = store.index('page').getAllKeys(v.page);
  keys.onsuccess = () => {
    for (const key of keys.result.sort().slice(0, Math.max(0, keys.result.length - 39))) store.delete(key);
    store.put(v);
  };
  await done(transaction);
}
const each = <T>(walk: IDBRequest<IDBCursorWithValue | null>, visit: (value: T, at: IDBCursorWithValue) => void) =>
  new Promise<void>((ok, no) => {
    walk.onsuccess = () => {
      const at = walk.result;
      if (!at) return ok();
      visit(at.value as T, at);
      at.continue();
    };
    walk.onerror = () => no(walk.error);
  });
async function purge(transaction: IDBTransaction, page: string) {
  transaction.objectStore('pages').delete(page);
  transaction.objectStore('elements').delete(span(page));
  transaction.objectStore('thumbnails').delete(IDBKeyRange.bound(page, page + '\uffff'));
  const history = transaction.objectStore('versions');
  for (const key of await wait(history.index('page').getAllKeys(page))) history.delete(key);
}
async function dropUnusedFiles(transaction: IDBTransaction) {
  const used = new Set<string>(),
    note = (el: El) => {
      if (el.fileId) used.add(el.fileId);
    },
    before = Date.now() - DAY;
  await each<El>(transaction.objectStore('elements').openCursor(), note);
  await each<Version>(transaction.objectStore('versions').openCursor(), version => version.elements.forEach(note));
  await each<FileData>(transaction.objectStore('files').openCursor(), (kept, at) => {
    if (kept.created < before && !used.has(kept.id)) at.delete();
  });
}
export async function clean() {
  const old = (await pages()).filter(p => p.deleted && p.deleted < Date.now() - 30 * DAY);
  if (!old.length) return;
  const transaction = await tx(['pages', 'elements', 'files', 'thumbnails', 'versions'], 'readwrite');
  for (const { id } of old) await purge(transaction, id);
  await dropUnusedFiles(transaction);
  await done(transaction);
}
export const versionTimes = async (page: string) =>
  (await wait((await tx('versions')).objectStore('versions').index('page').getAllKeys(page))).map(k =>
    Number(String(k).slice(page.length + 1)),
  );
export async function forget(page: string, ids: string[]) {
  const t = await tx('elements', 'readwrite');
  for (const id of ids) t.objectStore('elements').delete([page, id]);
  await done(t);
}
