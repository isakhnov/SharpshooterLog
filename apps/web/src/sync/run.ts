// When to sync: on opening the app, when signal comes back, when the app comes back to the front,
// a little while after you change something, and every few minutes while it's open. Only one at a time.
import { DEMO } from '../mode';
import { NATIVE } from '../lib/native';
import { onChange, outbox, syncStore } from '../store/db';
import { NeedsSignIn, configured, signOut as authSignOut, signedIn, token } from './auth';
import { DriveFolder } from './drive';
import { sync, type SyncResult } from './engine';

export interface SyncStatus {
  state: 'not-set-up' | 'signed-out' | 'idle' | 'syncing' | 'error';
  lastAt?: string;
  last?: SyncResult;
  error?: string;
  folderUrl?: string;
}

const KEY = 'sharpshooterlog.sync';
const AFTER_CHANGE = 20_000;
const EVERY = 10 * 60_000;

let status: SyncStatus = initial();
const listeners = new Set<() => void>();
export const syncStatus = () => status;
export function onSyncStatus(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
function set(s: Partial<SyncStatus>) {
  status = { ...status, ...s };
  try {
    localStorage.setItem(KEY, JSON.stringify({ lastAt: status.lastAt, last: status.last, folderUrl: status.folderUrl }));
  } catch {
    /* fine */
  }
  listeners.forEach((f) => f());
}
function initial(): SyncStatus {
  if (DEMO || !configured()) return { state: 'not-set-up' };
  let kept: Partial<SyncStatus> = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    /* fine */
  }
  return { ...kept, state: signedIn() ? 'idle' : 'signed-out' };
}

let drive: DriveFolder | null = null;
let running: Promise<void> | null = null;

/** Sync now. interactive: from a tap, so Google's sign-in screens may show. */
export function syncNow(interactive = false): Promise<void> {
  if (status.state === 'not-set-up') return Promise.resolve();
  if (!interactive && !signedIn()) return Promise.resolve();
  return (running ??= (async () => {
    set({ state: 'syncing', error: undefined });
    try {
      if (interactive) await token(true);
      drive ??= new DriveFolder((fresh) => token(false, fresh));
      const r = await sync(syncStore, drive);
      set({ state: 'idle', lastAt: new Date().toISOString(), last: r, folderUrl: await drive.folderUrl() });
    } catch (e) {
      if (e instanceof NeedsSignIn) set({ state: signedIn() ? 'error' : 'signed-out', error: e.message });
      else set({ state: 'error', error: (e as Error).message });
    } finally {
      running = null;
    }
  })());
}

export async function signIn() {
  await syncNow(true);
}

export async function signOut() {
  await authSignOut();
  drive = null;
  set({ state: 'signed-out', error: undefined });
}

/** Start the automatic syncs. Called once at start-up. */
export function startSync() {
  if (status.state === 'not-set-up') return;
  void syncNow();
  addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  if (NATIVE) void import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', (s) => s.isActive && void syncNow()));
  setInterval(() => void syncNow(), EVERY);
  // Soon after a change: only if something is waiting to go (receiving also fires change events).
  let t: ReturnType<typeof setTimeout> | null = null;
  onChange(() => {
    if (t) clearTimeout(t);
    t = setTimeout(async () => {
      if ((await outbox()).length) void syncNow();
    }, AFTER_CHANGE);
  });
}
