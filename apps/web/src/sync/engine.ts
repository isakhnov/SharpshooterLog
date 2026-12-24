// Sync through a shared folder (your Google Drive). Each device only ever adds files there:
//   raw/<sha256>.<ext>                       screenshots and Xero files, exactly as captured
//   log/<time>__<device>__<n>.jsonl          one file per send: the records changed since the last send
// No file is ever edited, so two devices can't write over each other. A record that changed on two
// devices keeps the later change (ties go to the device name). Results are never synced: each device
// rebuilds them from the records with the engine.
import type { OutboxItem, StoredFile } from '../store/types';

export type SyncedStore = 'parts' | 'bases' | 'rifles' | 'pistols' | 'ammo' | 'sessions' | 'cards' | 'refs';
const STORES: readonly string[] = ['parts', 'bases', 'rifles', 'pistols', 'ammo', 'sessions', 'cards', 'refs'];

export interface LogLine {
  op: 'put' | 'del';
  store: SyncedStore | 'files';
  id: string;
  at: string;
  device: string;
  /** The record as it stands (files: without the bytes, which are in raw/). */
  record?: Record<string, unknown>;
}

/** The shared folder. */
export interface Remote {
  listLogs(): Promise<{ id: string; name: string }[]>;
  readLog(id: string): Promise<string>;
  writeLog(name: string, text: string): Promise<void>;
  /** Names of the files in raw/. */
  rawNames(): Promise<Set<string>>;
  putRaw(name: string, blob: Blob): Promise<void>;
  getRaw(name: string): Promise<Blob | null>;
}

/** This device's store, as sync sees it. */
export interface Local {
  outbox(): Promise<OutboxItem[]>;
  get(store: SyncedStore, id: string): Promise<{ id: string; updatedAt?: string } | undefined>;
  getFile(id: string): Promise<StoredFile | undefined>;
  fileBySha(sha: string): Promise<StoredFile | undefined>;
  meta<T>(key: string): Promise<T | undefined>;
  setMeta(key: string, value: unknown): Promise<void>;
  sent(items: OutboxItem[]): Promise<void>;
  applyPut(store: SyncedStore, value: { id: string }): Promise<void>;
  applyDel(store: SyncedStore, id: string): Promise<void>;
  applyFile(f: StoredFile): Promise<void>;
  done(): void;
}

export interface SyncResult {
  sent: number;
  filesUp: number;
  received: number;
  filesDown: number;
  /** Log files from other devices that couldn't be applied yet (a raw file not there yet); tried again next time. */
  waiting: number;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'text/csv': 'csv', 'text/plain': 'csv' };
export const rawName = (f: Pick<StoredFile, 'sha256' | 'type' | 'name'>) =>
  `${f.sha256}.${EXT[f.type] ?? (f.name.split('.').pop() || 'bin').toLowerCase()}`;

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

export async function deviceId(local: Local): Promise<string> {
  let d = await local.meta<string>('sync.device');
  if (!d) {
    d = 'd' + Math.random().toString(36).slice(2, 10);
    await local.setMeta('sync.device', d);
  }
  return d;
}

/** Send what is waiting in the outbox as one new log file, raw files first. */
export async function push(local: Local, remote: Remote, now = new Date()): Promise<Pick<SyncResult, 'sent' | 'filesUp'>> {
  const items = await local.outbox();
  if (!items.length) return { sent: 0, filesUp: 0 };
  const device = await deviceId(local);
  const lines: LogLine[] = [];
  let have: Set<string> | null = null;
  let filesUp = 0;
  for (const i of items) {
    if (i.store === 'files') {
      const f = await local.getFile(i.refId);
      if (!f) continue;
      const name = rawName(f);
      have ??= await remote.rawNames();
      if (!have.has(name)) {
        await remote.putRaw(name, f.blob);
        have.add(name);
        filesUp++;
      }
      const { blob: _bytes, ...meta } = f;
      lines.push({ op: 'put', store: 'files', id: f.id, at: f.createdAt, device, record: meta });
    } else if (STORES.includes(i.store)) {
      const store = i.store as SyncedStore;
      const rec = i.del ? undefined : await local.get(store, i.refId);
      lines.push(rec ? { op: 'put', store, id: rec.id, at: rec.updatedAt ?? i.at, device, record: rec } : { op: 'del', store, id: i.refId, at: i.at, device });
    }
  }
  if (lines.length) {
    const n = ((await local.meta<number>('sync.n')) ?? 0) + 1;
    const name = `${stamp(now)}__${device}__${n}.jsonl`;
    await remote.writeLog(name, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    await local.setMeta('sync.n', n);
    await markApplied(local, [name]);
    // Remember what we sent, removals especially: an older change from elsewhere must not bring a record back.
    const seen = (await local.meta<Record<string, { at: string; device: string }>>('sync.seen')) ?? {};
    for (const l of lines) if (l.store !== 'files') seen[`${l.store}:${l.id}`] = { at: l.at, device };
    await local.setMeta('sync.seen', seen);
  }
  await local.sent(items);
  return { sent: lines.length, filesUp };
}

async function markApplied(local: Local, names: string[]) {
  const applied = new Set((await local.meta<string[]>('sync.applied')) ?? []);
  for (const n of names) applied.add(n);
  await local.setMeta('sync.applied', [...applied]);
}

/** Later change wins; the same time goes to the higher device name, so every device picks the same one. */
const wins = (at: string, device: string, than: { at: string; device?: string } | undefined) =>
  !than || at > than.at || (at === than.at && device > (than.device ?? ''));

/** Read the log files other devices added since the last time, oldest first, and apply them. */
export async function pull(local: Local, remote: Remote): Promise<Pick<SyncResult, 'received' | 'filesDown' | 'waiting'>> {
  const device = await deviceId(local);
  const applied = new Set((await local.meta<string[]>('sync.applied')) ?? []);
  const fresh = (await remote.listLogs()).filter((l) => !applied.has(l.name)).sort((a, b) => (a.name < b.name ? -1 : 1));
  // What this device last saw of each record from elsewhere, and removals, so an older change never wins later.
  const seen = (await local.meta<Record<string, { at: string; device: string }>>('sync.seen')) ?? {};
  let received = 0;
  let filesDown = 0;
  let waiting = 0;
  const done: string[] = [];
  let raw: Set<string> | null = null;
  for (const log of fresh) {
    if (log.name.split('__')[1] === device) {
      done.push(log.name); // our own, sent from before a reinstall; nothing to apply over what we have
      continue;
    }
    const lines = (await remote.readLog(log.id))
      .split('\n')
      .filter(Boolean)
      .map((t) => JSON.parse(t) as LogLine);
    let ok = true;
    for (const l of lines) {
      if (l.store === 'files') {
        const meta = l.record as Omit<StoredFile, 'blob'> | undefined;
        if (!meta || (await local.fileBySha(meta.sha256))) {
          if (meta) await local.applyFile({ ...meta, blob: new Blob() }); // records the alias if the id differs
          continue;
        }
        raw ??= await remote.rawNames();
        const name = rawName(meta);
        const blob = raw.has(name) ? await remote.getRaw(name) : null;
        if (!blob) {
          ok = false;
          continue;
        }
        await local.applyFile({ ...meta, blob: new Blob([blob], { type: meta.type }) });
        filesDown++;
        continue;
      }
      if (!STORES.includes(l.store)) continue;
      const key = `${l.store}:${l.id}`;
      const mine = await local.get(l.store, l.id);
      const localAt = mine?.updatedAt ? { at: mine.updatedAt, device } : undefined;
      if (!wins(l.at, l.device, seen[key]) || !wins(l.at, l.device, localAt)) continue;
      if (l.op === 'put' && l.record) await local.applyPut(l.store, l.record as { id: string });
      else if (l.op === 'del') await local.applyDel(l.store, l.id);
      seen[key] = { at: l.at, device: l.device };
      received++;
    }
    if (ok) done.push(log.name);
    else waiting++;
  }
  await local.setMeta('sync.seen', seen);
  if (done.length) await markApplied(local, done);
  if (received || filesDown) local.done();
  return { received, filesDown, waiting };
}

/** Send first, so this device's changes are out even if receiving fails. */
export async function sync(local: Local, remote: Remote, now = new Date()): Promise<SyncResult> {
  const a = await push(local, remote, now);
  const b = await pull(local, remote);
  return { ...a, ...b };
}
