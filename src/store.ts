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
  rest?: Record<string, any>;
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
    const q = indexedDB.open('canvas', 1);
    q.onupgradeneeded = () => {
      const d = q.result;
      d.createObjectStore('pages', { keyPath: 'id' });
      d.createObjectStore('elements');
      d.createObjectStore('files', { keyPath: 'id' });
      d.createObjectStore('thumbnails');
      d.createObjectStore('versions', { keyPath: 'id' }).createIndex('page', 'page');
    };
    q.onsuccess = () => {
      q.result.onversionchange = () => {
        q.result.close();
        db = null;
      };
      q.result.onclose = () => {
        db = null;
      };
      ok(q.result);
    };
    q.onerror = () => {
      db = null;
      no(q.error);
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
export type News = { page: string; els?: El[]; meta?: Page };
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
  const t = await tx('elements', 'readwrite'),
    s = t.objectStore('elements');
  for (const el of els) {
    const key = [page, el.id],
      q = s.get(key);
    q.onsuccess = () => {
      if (!q.result || newer(el, q.result)) s.put(el, key);
    };
  }
  await done(t);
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
  const t = await tx('versions', 'readwrite'),
    s = t.objectStore('versions'),
    q = s.index('page').getAllKeys(v.page);
  q.onsuccess = () => {
    for (const key of q.result.sort().slice(0, Math.max(0, q.result.length - 39))) s.delete(key);
    s.put(v);
  };
  await done(t);
}
export async function clean() {
  const old = (await pages()).filter(p => p.deleted && p.deleted < Date.now() - 30 * DAY);
  for (const { id } of old) {
    const t = await tx(['pages', 'elements', 'thumbnails', 'versions'], 'readwrite');
    t.objectStore('pages').delete(id);
    t.objectStore('elements').delete(span(id));
    t.objectStore('thumbnails').delete(IDBKeyRange.bound(id, id + '\uffff'));
    const q = t.objectStore('versions').index('page').openKeyCursor(IDBKeyRange.only(id));
    q.onsuccess = () => {
      if (q.result) {
        t.objectStore('versions').delete(q.result.primaryKey);
        q.result.continue();
      }
    };
    await done(t);
  }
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
