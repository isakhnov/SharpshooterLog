// "Update available": the newest GitHub release tagged vX.Y[.Z] with an .apk attached, if newer than
// the installed version. Asked at most once a day, or when you tap "Check now" in Settings.
import { NATIVE, openExternal } from './native';

export const REPO = 'isakhnov/SharpshooterLog';
export const RELEASES_PAGE = `https://github.com/${REPO}/releases/latest`;
const API = `https://api.github.com/repos/${REPO}/releases?per_page=20`;
const DAY = 24 * 3_600_000;
const KEY = 'sharpshooterlog.update';

export interface Update {
  version: string;
  apkUrl: string;
  pageUrl: string;
}

const parts = (v: string) => v.replace(/^v/, '').split('-')[0].split('.').map((x) => parseInt(x, 10) || 0);

/** "1.2" vs "1.10.1". A version with a suffix ("0.2.0-dev.14") counts as older than the release itself. */
export function isNewer(candidate: string, installed: string): boolean {
  const a = parts(candidate);
  const b = parts(installed);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return installed.includes('-') && !candidate.includes('-');
}

interface Release {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  html_url?: string;
  assets?: { name?: string; browser_download_url?: string }[];
}

/** The newest app release (tag vX.Y…, not a draft or prerelease, with an .apk), if newer than installed. */
export function pick(releases: Release[], installed: string): Update | null {
  let best: Update | null = null;
  for (const r of releases) {
    const tag = r.tag_name ?? '';
    if (r.draft || r.prerelease || !/^v\d+(\.\d+)*$/.test(tag)) continue;
    const apk = r.assets?.find((a) => a.name?.endsWith('.apk'))?.browser_download_url;
    if (!apk) continue;
    const v = tag.slice(1);
    if (isNewer(v, installed) && (!best || isNewer(v, best.version))) best = { version: v, apkUrl: apk, pageUrl: r.html_url ?? RELEASES_PAGE };
  }
  return best;
}

/** The installed version: the app's own on the phone, the build's in a browser. */
export async function installedVersion(): Promise<string> {
  if (NATIVE) {
    const { App } = await import('@capacitor/app');
    return (await App.getInfo()).version;
  }
  return import.meta.env.VITE_APP_VERSION ?? '0.0.0-local';
}

interface Saved {
  checkedAt: number;
  update: Update | null;
  error?: string;
}

const saved = (): Saved | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};

export interface UpdateState {
  installed: string;
  update: Update | null;
  checkedAt: number;
  error?: string;
}

export async function checkForUpdate(force = false): Promise<UpdateState> {
  const installed = await installedVersion();
  const s = saved();
  if (!force && s && Date.now() - s.checkedAt < DAY)
    return { installed, update: s.update && isNewer(s.update.version, installed) ? s.update : null, checkedAt: s.checkedAt, error: s.error };
  let next: Saved;
  try {
    const res = await fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.status === 404) throw new Error('GitHub shows no releases to this app (the repository is private)');
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    next = { checkedAt: Date.now(), update: pick(await res.json(), installed) };
  } catch (e) {
    next = { checkedAt: Date.now(), update: s?.update ?? null, error: (e as Error).message };
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* the try-out page has no storage; the answer just isn't kept */
  }
  return { installed, update: next.update && isNewer(next.update.version, installed) ? next.update : null, checkedAt: next.checkedAt, error: next.error };
}

/** Hand the APK link to the phone's browser, which downloads it; opening the file installs it. */
export const download = (u: Update) => openExternal(u.apkUrl);
