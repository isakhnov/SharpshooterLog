// Everything is kept on the device first, so the app works with no signal. Each write also queues an
// outbox item; the sync step sends those to the server once it exists, keyed by record id so a
// retry never makes a duplicate.
//
// Two backends sit behind the same functions: IndexedDB for the app, and memory for the try-out
// build, which keeps nothing once the page is closed.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Part, Pistol, Rifle, RifleBase } from '@sharpshooterlog/model';
import seed from '@seed/library.json';
import { DEMO } from '../mode';
import { FACTORY_AMMO } from './ammo';
import type { Ammo, DopeCard, RefTable, LocalSession, OutboxItem, SessionDerived, StoredFile } from './types';

export const OWNER = 'local';

interface Schema extends DBSchema {
  parts: { key: string; value: Part };
  bases: { key: string; value: RifleBase };
  rifles: { key: string; value: Rifle };
  pistols: { key: string; value: Pistol };
  ammo: { key: string; value: Ammo };
  sessions: { key: string; value: LocalSession };
  cards: { key: string; value: DopeCard };
  refs: { key: string; value: RefTable };
  files: { key: string; value: StoredFile; indexes: { sha256: string } };
  derived: { key: string; value: SessionDerived };
  outbox: { key: string; value: OutboxItem };
  meta: { key: string; value: unknown };
}

type StoreName = 'parts' | 'bases' | 'rifles' | 'pistols' | 'ammo' | 'sessions' | 'cards' | 'refs' | 'files' | 'derived' | 'outbox' | 'meta';
export type RecordStore = 'parts' | 'bases' | 'rifles' | 'pistols' | 'ammo' | 'sessions' | 'cards' | 'refs';
type Value<S extends StoreName> = Schema[S]['value'];
type Op = { store: StoreName; value: unknown; key?: string };

interface Backend {
  get<S extends StoreName>(store: S, key: string): Promise<Value<S> | undefined>;
  getAll<S extends StoreName>(store: S): Promise<Value<S>[]>;
  /** Several writes that land together or not at all. */
  write(ops: Op[]): Promise<void>;
  del(store: StoreName, key: string): Promise<void>;
  fileBySha(hash: string): Promise<StoredFile | undefined>;
  wipe(): Promise<void>;
}

const keyOf = (store: StoreName, v: unknown, key?: string): string =>
  key ?? (store === 'derived' ? (v as SessionDerived).sessionId : (v as { id: string }).id);

function idbBackend(): Backend {
  let dbp: Promise<IDBPDatabase<Schema>> | null = null;
  const db = () =>
    (dbp ??= openDB<Schema>('sharpshooterlog', 4, {
      upgrade(d, old) {
        if (old < 1) {
          for (const s of ['parts', 'bases', 'rifles', 'ammo', 'sessions', 'outbox', 'meta'] as const)
            d.createObjectStore(s, s === 'meta' ? undefined : { keyPath: 'id' });
          d.createObjectStore('files', { keyPath: 'id' }).createIndex('sha256', 'sha256', { unique: true });
          d.createObjectStore('derived', { keyPath: 'sessionId' });
        }
        if (old < 2) d.createObjectStore('cards', { keyPath: 'id' });
        if (old < 3) d.createObjectStore('pistols', { keyPath: 'id' });
        if (old < 4) d.createObjectStore('refs', { keyPath: 'id' });
      },
    }));
  return {
    get: async (s, k) => (await db()).get(s, k) as never,
    getAll: async (s) => (await db()).getAll(s) as never,
    async write(ops) {
      const d = await db();
      const tx = d.transaction([...new Set(ops.map((o) => o.store))], 'readwrite');
      for (const o of ops) await tx.objectStore(o.store).put(o.value as never, (o.store === 'meta' ? o.key : undefined) as never);
      await tx.done;
    },
    del: async (s, k) => (await db()).delete(s, k),
    fileBySha: async (h) => (await db()).getFromIndex('files', 'sha256', h),
    async wipe() {
      (await db()).close();
      dbp = null;
      await new Promise<void>((res, rej) => {
        const r = indexedDB.deleteDatabase('sharpshooterlog');
        r.onsuccess = () => res();
        r.onerror = () => rej(r.error);
      });
    },
  };
}

function memoryBackend(): Backend {
  const m = new Map<StoreName, Map<string, unknown>>();
  const t = (s: StoreName) => m.get(s) ?? (m.set(s, new Map()), m.get(s)!);
  // Copies in and out, as IndexedDB does, so a screen never edits a stored record by accident.
  const copy = <T,>(v: T): T => (v instanceof Blob || v == null ? v : structuredClone(v));
  return {
    get: async (s, k) => copy(t(s).get(k)) as never,
    getAll: async (s) => [...t(s).values()].map(copy) as never,
    async write(ops) {
      for (const o of ops) t(o.store).set(keyOf(o.store, o.value, o.key), copy(o.value));
    },
    del: async (s, k) => void t(s).delete(k),
    fileBySha: async (h) => [...t('files').values()].find((f) => (f as StoredFile).sha256 === h) as StoredFile | undefined,
    wipe: async () => m.clear(),
  };
}

const B: Backend = DEMO ? memoryBackend() : idbBackend();
let ready: Promise<void> | null = null;

/** Seed the library (and, in the try-out build, the example sessions) on first use. */
function init(): Promise<void> {
  return (ready ??= (async () => {
    if (await B.get('meta', 'seeded')) return migrate();
    const own = <T extends { ownerId: string }>(x: T): T => ({ ...x, ownerId: OWNER });
    const ops: Op[] = [
      ...(seed.parts as Part[]).map((p) => ({ store: 'parts' as const, value: own(p) })),
      ...(seed.bases as RifleBase[]).map((b) => ({ store: 'bases' as const, value: own(b) })),
      ...(seed.rifles as Rifle[]).map((r) => ({ store: 'rifles' as const, value: own(r) })),
      ...FACTORY_AMMO.map((a) => ({ store: 'ammo' as const, value: a })),
      { store: 'meta', value: new Date().toISOString(), key: 'seeded' },
      { store: 'meta', value: new Date().toISOString(), key: 'mig.sightHeight' },
    ];
    if (DEMO) {
      const { demoSessions } = await import('../lib/demo');
      for (const s of demoSessions()) ops.push({ store: 'sessions', value: s });
    }
    await B.write(ops);
    await migrate();
  })());
}

/** One-time changes to data seeded by an earlier version. */
async function migrate() {
  if (!(await B.get('meta', 'mig.sightHeight'))) {
    // Sight height became a rifle detail: 2 1/4" on both rifles, as measured.
    const ops: Op[] = [{ store: 'meta', value: new Date().toISOString(), key: 'mig.sightHeight' }];
    for (const r of seed.rifles as Rifle[]) {
      const have = await B.get('rifles', r.id);
      if (have && have.sightHeightIn == null) {
        const v = { ...have, sightHeightIn: r.sightHeightIn ?? null, updatedAt: new Date().toISOString() };
        ops.push({ store: 'rifles', value: v }, { store: 'outbox', value: { id: `rifles:${v.id}`, store: 'rifles', refId: v.id, at: v.updatedAt, attempts: 0 } satisfies OutboxItem });
      }
    }
    await B.write(ops);
  }
  if (!(await B.get('meta', 'mig.mpaZeroLoad'))) {
    // The MPA is zeroed with Federal 140 SMK. Only fills an unset zero load; never overrides one.
    const at = new Date().toISOString();
    const ops: Op[] = [{ store: 'meta', value: at, key: 'mig.mpaZeroLoad' }];
    const r = await B.get('rifles', 'rifle-mpa-bronze');
    if (r?.zero && !r.zero.ammoId) {
      const v = { ...r, zero: { ...r.zero, ammoId: 'f-fgm140smk' }, updatedAt: at };
      ops.push({ store: 'rifles', value: v }, { store: 'outbox', value: { id: `rifles:${v.id}`, store: 'rifles', refId: v.id, at, attempts: 0 } satisfies OutboxItem });
    }
    await B.write(ops);
  }
  if (!(await B.get('meta', 'mig.hornadyMpaSmk'))) {
    // Hornady 4DOF solution you sent for the MPA with Federal 140 SMK: 2721 fps, 2.25" sight height,
    // 100 yd zero, 70°F, 0 ft, 29.92 inHg. Its drag then sets the SMK's reference table on the MPA.
    const at = new Date().toISOString();
    const card: DopeCard = {
      id: 'card-hornady-mpa-smk',
      ownerId: OWNER,
      rifleId: 'rifle-mpa-bronze',
      zeroKey: '',
      ammoId: 'f-fgm140smk',
      source: 'imported',
      rows: (
        [[100, 0], [200, 1.46], [300, 3.87], [400, 6.72], [500, 9.93], [600, 13.53], [700, 17.53], [800, 21.99], [900, 26.98], [1000, 32.58],
          [1100, 38.9], [1200, 46.08], [1300, 54.28], [1400, 63.57], [1500, 73.95], [1600, 85.37]] as const
      ).map(([yd, moa]) => ({ yd, moa })),
      inputs: { mvFps: 2721, mvSource: 'Hornady 4DOF (MPA)', bc: 0, model: 'G7', sightHeightIn: 2.25, zeroYd: 100, tempF: 70, pressureInHg: 29.92 },
      engineVersion: 'imported',
      createdAt: at,
      updatedAt: at,
    };
    const ops: Op[] = [{ store: 'meta', value: at, key: 'mig.hornadyMpaSmk' }];
    if ((await B.get('rifles', card.rifleId)) && !(await B.get('cards', card.id)))
      ops.push({ store: 'cards', value: card }, { store: 'outbox', value: { id: `cards:${card.id}`, store: 'cards', refId: card.id, at, attempts: 0 } satisfies OutboxItem });
    await B.write(ops);
  }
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
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function all<S extends RecordStore>(store: S): Promise<Value<S>[]> {
  await init();
  return B.getAll(store);
}

export async function get<S extends RecordStore>(store: S, id: string): Promise<Value<S> | undefined> {
  await init();
  return B.get(store, id);
}

/** Save a record and queue it for sync. */
export async function put<S extends RecordStore>(store: S, value: Value<S>): Promise<void> {
  await init();
  const v = { ...value, updatedAt: now() } as Value<S>;
  const item: OutboxItem = { id: `${store}:${v.id}`, store, refId: v.id, at: v.updatedAt, attempts: 0 };
  await B.write([
    { store, value: v },
    { store: 'outbox', value: item },
  ]);
  changed();
}

export async function remove(store: RecordStore, id: string): Promise<void> {
  await init();
  await B.del(store, id);
  if (store === 'sessions') await B.del('derived', id);
  await B.write([{ store: 'outbox', value: { id: `${store}:${id}`, store, refId: id, at: now(), attempts: 0, del: true } satisfies OutboxItem }]);
  changed();
}

async function sha256(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Keep a raw file as captured. The same file added twice is stored once. */
export async function addFile(file: File | Blob, name?: string): Promise<StoredFile> {
  await init();
  const hash = await sha256(file);
  const have = await B.fileBySha(hash);
  if (have) return have;
  const f: StoredFile = {
    // Named by its content, so the same screenshot added on two devices is one file everywhere.
    id: fileIdOf(hash),
    ownerId: OWNER,
    name: name ?? (file instanceof File ? file.name : 'file'),
    type: file.type,
    size: file.size,
    sha256: hash,
    blob: file,
    createdAt: now(),
  };
  await B.write([
    { store: 'files', value: f },
    { store: 'outbox', value: { id: `files:${f.id}`, store: 'files', refId: f.id, at: f.createdAt, attempts: 0 } },
  ]);
  changed();
  return f;
}

export const fileIdOf = (sha: string) => `file-${sha.slice(0, 32)}`;

export const getFile = async (id: string) => {
  await init();
  return (await B.get('files', id)) ?? (await fileAlias(id));
};
// A file another device added under an older id, when this device has the same bytes under its own id.
async function fileAlias(id: string): Promise<StoredFile | undefined> {
  const alias = ((await B.get('meta', 'sync.fileAlias')) ?? {}) as Record<string, string>;
  return alias[id] ? B.get('files', alias[id]) : undefined;
}
export const getDerived = async (sessionId: string) => (await init(), B.get('derived', sessionId));
export const allDerived = async () => (await init(), B.getAll('derived'));
export const outbox = async () => (await init(), B.getAll('outbox'));

export async function putDerived(v: SessionDerived): Promise<void> {
  await B.write([{ store: 'derived', value: v }]);
  changed();
}

/**
 * What sync uses: writes that come from another device, so they are not queued to be sent back.
 * Each returns whether anything changed on this device.
 */
export const syncStore = {
  outbox: () => outbox(),
  get: async (store: RecordStore, id: string) => (await init(), B.get(store, id) as Promise<{ id: string; updatedAt?: string } | undefined>),
  getFile: (id: string) => getFile(id),
  fileBySha: async (sha: string) => (await init(), B.fileBySha(sha)),
  meta: async <T,>(key: string): Promise<T | undefined> => (await init(), B.get('meta', key) as Promise<T | undefined>),
  setMeta: async (key: string, value: unknown) => B.write([{ store: 'meta', value, key }]),
  /** Drop sent items, unless the record changed again while sending (then it goes next time). */
  sent: async (items: OutboxItem[]) => {
    const live = new Map((await B.getAll('outbox')).map((o) => [o.id, o]));
    for (const i of items) if (live.get(i.id)?.at === i.at) await B.del('outbox', i.id);
    changed();
  },
  applyPut: async (store: RecordStore, value: { id: string }) => {
    await B.write([{ store, value }]);
  },
  applyDel: async (store: RecordStore, id: string) => {
    await B.del(store, id);
    if (store === 'sessions') await B.del('derived', id);
  },
  applyFile: async (f: StoredFile) => {
    const have = await B.fileBySha(f.sha256);
    if (have && have.id !== f.id) {
      const alias = ((await B.get('meta', 'sync.fileAlias')) ?? {}) as Record<string, string>;
      await B.write([{ store: 'meta', key: 'sync.fileAlias', value: { ...alias, [f.id]: have.id } }]);
    } else if (!have) await B.write([{ store: 'files', value: f }]);
  },
  done: () => changed(),
};

/** Wipe the device copy and seed again. Only for the "start over" button. */
export async function resetAll(): Promise<void> {
  await B.wipe();
  ready = null;
  await init();
  changed();
}
