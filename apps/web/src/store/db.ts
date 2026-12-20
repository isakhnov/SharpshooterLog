// Everything is kept on the device first, so the app works with no signal. Each write also queues an
// outbox item; the sync step sends those to the server once it exists, keyed by record id so a
// retry never makes a duplicate.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Part, Rifle, RifleBase } from '@sharpshooterlog/model';
import seed from '@seed/library.json';
import { FACTORY_AMMO } from './ammo';
import type { Ammo, LocalSession, OutboxItem, SessionDerived, StoredFile } from './types';

export const OWNER = 'local';

interface Schema extends DBSchema {
  parts: { key: string; value: Part };
  bases: { key: string; value: RifleBase };
  rifles: { key: string; value: Rifle };
  ammo: { key: string; value: Ammo };
  sessions: { key: string; value: LocalSession };
  files: { key: string; value: StoredFile; indexes: { sha256: string } };
  derived: { key: string; value: SessionDerived };
  outbox: { key: string; value: OutboxItem };
  meta: { key: string; value: unknown };
}

export type RecordStore = 'parts' | 'bases' | 'rifles' | 'ammo' | 'sessions';

let dbp: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  if (!dbp)
    dbp = openDB<Schema>('sharpshooterlog', 1, {
      upgrade(d) {
        for (const s of ['parts', 'bases', 'rifles', 'ammo', 'sessions', 'outbox', 'meta'] as const)
          d.createObjectStore(s, s === 'meta' ? undefined : { keyPath: 'id' });
        d.createObjectStore('files', { keyPath: 'id' }).createIndex('sha256', 'sha256', { unique: true });
        d.createObjectStore('derived', { keyPath: 'sessionId' });
      },
    }).then(async (d) => {
      if (!(await d.get('meta', 'seeded'))) await seedLibrary(d);
      return d;
    });
  return dbp;
}

async function seedLibrary(d: IDBPDatabase<Schema>) {
  const tx = d.transaction(['parts', 'bases', 'rifles', 'ammo', 'meta'], 'readwrite');
  const own = <T extends { ownerId: string }>(x: T): T => ({ ...x, ownerId: OWNER });
  for (const p of seed.parts as Part[]) await tx.objectStore('parts').put(own(p));
  for (const b of seed.bases as RifleBase[]) await tx.objectStore('bases').put(own(b));
  for (const r of seed.rifles as Rifle[]) await tx.objectStore('rifles').put(own(r));
  for (const a of FACTORY_AMMO) await tx.objectStore('ammo').put(a);
  await tx.objectStore('meta').put(new Date().toISOString(), 'seeded');
  await tx.done;
}

// A tiny change feed: screens re-read when something they show was written.
type Listener = () => void;
const listeners = new Set<Listener>();
export const onChange = (f: Listener) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const changed = () => listeners.forEach((f) => f());

export const now = () => new Date().toISOString();
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function all<S extends RecordStore>(store: S): Promise<Schema[S]['value'][]> {
  return (await db()).getAll(store);
}

export async function get<S extends RecordStore>(store: S, id: string): Promise<Schema[S]['value'] | undefined> {
  return (await db()).get(store, id);
}

/** Save a record and queue it for sync. */
export async function put<S extends RecordStore>(store: S, value: Schema[S]['value']): Promise<void> {
  const d = await db();
  const v = { ...value, updatedAt: now() } as Schema[S]['value'];
  const tx = d.transaction([store, 'outbox'], 'readwrite');
  await tx.objectStore(store).put(v as never);
  await tx.objectStore('outbox').put({ id: `${store}:${v.id}`, store, refId: v.id, at: v.updatedAt, attempts: 0 });
  await tx.done;
  changed();
}

export async function remove(store: RecordStore, id: string): Promise<void> {
  const d = await db();
  await d.delete(store, id);
  if (store === 'sessions') await d.delete('derived', id);
  changed();
}

async function sha256(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Keep a raw file as captured. The same file added twice is stored once. */
export async function addFile(file: File | Blob, name?: string): Promise<StoredFile> {
  const d = await db();
  const hash = await sha256(file);
  const have = await d.getFromIndex('files', 'sha256', hash);
  if (have) return have;
  const f: StoredFile = {
    id: newId('file'),
    ownerId: OWNER,
    name: name ?? (file instanceof File ? file.name : 'file'),
    type: file.type,
    size: file.size,
    sha256: hash,
    blob: file,
    createdAt: now(),
  };
  const tx = d.transaction(['files', 'outbox'], 'readwrite');
  await tx.objectStore('files').put(f);
  await tx.objectStore('outbox').put({ id: `files:${f.id}`, store: 'files', refId: f.id, at: f.createdAt, attempts: 0 });
  await tx.done;
  changed();
  return f;
}

export async function getFile(id: string): Promise<StoredFile | undefined> {
  return (await db()).get('files', id);
}

export async function getDerived(sessionId: string): Promise<SessionDerived | undefined> {
  return (await db()).get('derived', sessionId);
}

export async function allDerived(): Promise<SessionDerived[]> {
  return (await db()).getAll('derived');
}

export async function putDerived(v: SessionDerived): Promise<void> {
  await (await db()).put('derived', v);
  changed();
}

export async function outbox(): Promise<OutboxItem[]> {
  return (await db()).getAll('outbox');
}

/** Wipe the device copy and seed again. Only for the "start over" button. */
export async function resetAll(): Promise<void> {
  const d = await db();
  d.close();
  dbp = null;
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase('sharpshooterlog');
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
  });
  await db();
  changed();
}
