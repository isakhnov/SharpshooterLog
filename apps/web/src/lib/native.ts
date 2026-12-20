// The phone side: files shared into the app, and the Android back button. Does nothing in a browser.
import { Capacitor } from '@capacitor/core';
import { go } from '../ui/kit';

export const NATIVE = Capacitor.isNativePlatform();

let pending: File[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

/** Files shared into the app and not yet added to a session. */
export const sharedFiles = () => pending;
export function clearShared() {
  pending = [];
  changed();
}
export function onShared(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/** Take files as shared (also used by tests and the browser fallback). */
export function receive(files: File[]) {
  if (!files.length) return;
  pending = [...pending, ...files];
  changed();
  go('share');
}

const guessType = (name: string, mime?: string) =>
  mime && mime !== 'application/octet-stream' ? mime : /\.csv$/i.test(name) ? 'text/csv' : /\.(png|jpe?g|webp)$/i.test(name) ? 'image/' + name.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg') : mime ?? '';

export async function startNative() {
  if (!NATIVE) return;
  const [{ CapacitorShareTarget }, { App }] = await Promise.all([import('@capgo/capacitor-share-target'), import('@capacitor/app')]);
  await CapacitorShareTarget.addListener('shareReceived', async (e) => {
    const files: File[] = [];
    for (const f of e.files ?? []) {
      try {
        const blob = await (await fetch(Capacitor.convertFileSrc(f.uri))).blob();
        files.push(new File([blob], f.name || 'shared', { type: guessType(f.name ?? '', f.mimeType || blob.type) }));
      } catch {
        /* a file the app could not open is skipped; the share screen counts what arrived */
      }
    }
    // A Xero export can arrive as text rather than a file.
    for (const t of e.texts ?? []) if (/^[^\n]*,[^\n]*\n/.test(t)) files.push(new File([t], 'shared.csv', { type: 'text/csv' }));
    receive(files);
  });
  await App.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : App.exitApp()));
}

/** Open a web page outside the app: the phone's browser on Android (links off the app's own site go there). */
export function openExternal(url: string) {
  if (NATIVE) location.href = url;
  else window.open(url, '_blank', 'noopener');
}
