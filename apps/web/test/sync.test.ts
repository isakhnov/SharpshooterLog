import { describe, expect, it } from 'vitest';
import { pull, push, rawName, sync, type Local, type Remote, type SyncedStore } from '../src/sync/engine';
import type { OutboxItem, StoredFile } from '../src/store/types';

/** A Drive folder in memory. */
class Folder implements Remote {
  logs = new Map<string, string>();
  raw = new Map<string, Blob>();
  async listLogs() {
    return [...this.logs.keys()].map((name) => ({ id: name, name }));
  }
  async readLog(id: string) {
    return this.logs.get(id)!;
  }
  async writeLog(name: string, text: string) {
    if (this.logs.has(name)) throw new Error('log files are never rewritten');
    this.logs.set(name, text);
  }
  async rawNames() {
    return new Set(this.raw.keys());
  }
  async putRaw(name: string, blob: Blob) {
    this.raw.set(name, blob);
  }
  async getRaw(name: string) {
    return this.raw.get(name) ?? null;
  }
}

type Rec = { id: string; updatedAt?: string; [k: string]: unknown };

/** One device's store, with the app's rules: every write queues an outbox item. */
class Phone implements Local {
  recs = new Map<string, Rec>();
  files = new Map<string, StoredFile>();
  box = new Map<string, OutboxItem>();
  m = new Map<string, unknown>();
  alias: Record<string, string> = {};
  constructor(public name: string) {
    this.m.set('sync.device', name);
  }
  // what the app does
  edit(store: SyncedStore, id: string, at: string, fields: Record<string, unknown>) {
    const v = { ...(this.recs.get(`${store}:${id}`) ?? { id }), ...fields, updatedAt: at };
    this.recs.set(`${store}:${id}`, v);
    this.box.set(`${store}:${id}`, { id: `${store}:${id}`, store, refId: id, at, attempts: 0 });
  }
  removeRec(store: SyncedStore, id: string, at: string) {
    this.recs.delete(`${store}:${id}`);
    this.box.set(`${store}:${id}`, { id: `${store}:${id}`, store, refId: id, at, attempts: 0, del: true });
  }
  addFile(id: string, sha: string, text: string) {
    const f: StoredFile = { id, ownerId: 'local', name: 'g.png', type: 'image/png', size: text.length, sha256: sha, blob: new Blob([text]), createdAt: '2026-12-20T10:00:00.000Z' };
    this.files.set(id, f);
    this.box.set(`files:${id}`, { id: `files:${id}`, store: 'files', refId: id, at: f.createdAt, attempts: 0 });
  }
  rec(store: SyncedStore, id: string) {
    return this.recs.get(`${store}:${id}`);
  }
  // what sync sees
  async outbox() {
    return [...this.box.values()];
  }
  async get(store: SyncedStore, id: string) {
    return this.recs.get(`${store}:${id}`);
  }
  async getFile(id: string) {
    return this.files.get(id) ?? this.files.get(this.alias[id]);
  }
  async fileBySha(sha: string) {
    return [...this.files.values()].find((f) => f.sha256 === sha);
  }
  async meta<T>(key: string) {
    return structuredClone(this.m.get(key)) as T | undefined;
  }
  async setMeta(key: string, value: unknown) {
    this.m.set(key, structuredClone(value));
  }
  async sent(items: OutboxItem[]) {
    for (const i of items) if (this.box.get(i.id)?.at === i.at) this.box.delete(i.id);
  }
  async applyPut(store: SyncedStore, value: { id: string }) {
    this.recs.set(`${store}:${value.id}`, structuredClone(value) as Rec);
  }
  async applyDel(store: SyncedStore, id: string) {
    this.recs.delete(`${store}:${id}`);
  }
  async applyFile(f: StoredFile) {
    const have = await this.fileBySha(f.sha256);
    if (have && have.id !== f.id) this.alias[f.id] = have.id;
    else if (!have) this.files.set(f.id, f);
  }
  done() {}
}

const t = (min: number) => new Date(Date.UTC(2026, 11, 20, 10, min)).toISOString();

describe('Drive sync', () => {
  it('carries a session and its screenshot from the phone to the computer', async () => {
    const drive = new Folder();
    const phone = new Phone('phone');
    const desk = new Phone('desk');
    phone.edit('sessions', 's1', t(1), { distanceYd: 600 });
    phone.addFile('file-abc', 'abc', 'PNGDATA');
    const r = await sync(phone, drive, new Date(t(2)));
    expect(r).toMatchObject({ sent: 2, filesUp: 1 });
    expect(phone.box.size).toBe(0);
    expect([...drive.raw.keys()]).toEqual(['abc.png']);

    const d = await sync(desk, drive);
    expect(d).toMatchObject({ received: 1, filesDown: 1, waiting: 0 });
    expect(desk.rec('sessions', 's1')).toMatchObject({ distanceYd: 600, updatedAt: t(1) });
    expect(await (await desk.getFile('file-abc'))!.blob.text()).toBe('PNGDATA');
    // Nothing new the second time; the desk doesn't send back what it received.
    expect(await sync(desk, drive)).toMatchObject({ sent: 0, received: 0 });
    expect(drive.logs.size).toBe(1);
  });

  it('keeps the later edit when both devices changed the same record offline', async () => {
    const drive = new Folder();
    const a = new Phone('a');
    const b = new Phone('b');
    a.edit('sessions', 's1', t(1), { label: 'first' });
    await sync(a, drive, new Date(t(1)));
    await sync(b, drive);
    a.edit('sessions', 's1', t(5), { label: 'from a, later' });
    b.edit('sessions', 's1', t(3), { label: 'from b, earlier' });
    await sync(b, drive, new Date(t(6)));
    await sync(a, drive, new Date(t(7)));
    await sync(b, drive, new Date(t(8)));
    expect(a.rec('sessions', 's1')!.label).toBe('from a, later');
    expect(b.rec('sessions', 's1')!.label).toBe('from a, later');
  });

  it('does not bring back a removed record with an older change', async () => {
    const drive = new Folder();
    const a = new Phone('a');
    const b = new Phone('b');
    a.edit('rifles', 'r1', t(1), { name: 'Zeus' });
    await sync(a, drive, new Date(t(1)));
    await sync(b, drive);
    b.edit('rifles', 'r1', t(2), { name: 'Zeus QC' }); // older than the removal
    a.removeRec('rifles', 'r1', t(4));
    await sync(a, drive, new Date(t(5)));
    await sync(b, drive, new Date(t(6))); // b sends its older edit, then receives the removal
    await sync(a, drive, new Date(t(7))); // a receives b's older edit: ignored
    expect(a.rec('rifles', 'r1')).toBeUndefined();
    expect(b.rec('rifles', 'r1')).toBeUndefined();
  });

  it('stores the same screenshot once, even when both devices added it', async () => {
    const drive = new Folder();
    const a = new Phone('a');
    const b = new Phone('b');
    a.addFile('file-old-a', 'same', 'BYTES');
    b.addFile('file-old-b', 'same', 'BYTES');
    await sync(a, drive, new Date(t(1)));
    const r = await sync(b, drive, new Date(t(2)));
    expect(r.filesUp).toBe(0);
    expect(drive.raw.size).toBe(1);
    await sync(a, drive, new Date(t(3)));
    // Each device finds the other's id through its own copy.
    expect(await (await a.getFile('file-old-b'))!.blob.text()).toBe('BYTES');
    expect(await (await b.getFile('file-old-a'))!.blob.text()).toBe('BYTES');
  });

  it('keeps an outbox item that changed again while sending', async () => {
    const drive = new Folder();
    const a = new Phone('a');
    a.edit('sessions', 's1', t(1), { label: 'one' });
    const slow: Remote = Object.create(drive);
    slow.writeLog = async (name, text) => {
      await drive.writeLog(name, text);
      a.edit('sessions', 's1', t(2), { label: 'two' }); // typed while the upload ran
    };
    await push(a, slow, new Date(t(1)));
    expect(a.box.get('sessions:s1')?.at).toBe(t(2));
    await push(a, drive, new Date(t(3)));
    expect(a.box.size).toBe(0);
    expect(drive.logs.size).toBe(2);
  });

  it('waits for a screenshot whose bytes are not in the folder yet, and applies it later', async () => {
    const drive = new Folder();
    const a = new Phone('a');
    const b = new Phone('b');
    a.addFile('file-x', 'x', 'LATE');
    await sync(a, drive, new Date(t(1)));
    const bytes = drive.raw.get('x.png')!;
    drive.raw.delete('x.png');
    expect(await pull(b, drive)).toMatchObject({ waiting: 1, filesDown: 0 });
    drive.raw.set('x.png', bytes);
    expect(await pull(b, drive)).toMatchObject({ waiting: 0, filesDown: 1 });
    expect(rawName({ sha256: 'x', type: 'text/csv', name: 'a.csv' })).toBe('x.csv');
  });
});
