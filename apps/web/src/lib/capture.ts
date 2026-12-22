// Bring files into a session: from the file picker, a drop, or the phone's share sheet.
import { parseXero } from '@sharpshooterlog/engine';
import { addFile, all, get, getFile, newId } from '../store/db';
import type { LocalGroup, LocalSession } from '../store/types';
import { guessLoad } from './loadGuess';
import { readerAvailable, readScreenshot } from './reader';
import { saveGroup, saveSession } from './useSession';

/**
 * Read waiting screenshots on the phone. A clean read is used; one with failed checks is kept as a
 * draft on the group. The load named in the ShotMarker title ("Mpa H 147") is set on the group when
 * it fits exactly one load and the group has none.
 */
export async function readGroups(sessionId: string, gids: string[]) {
  if (!readerAvailable) return;
  const ammo = await all('ammo');
  for (const gid of gids) {
    const s = await get('sessions', sessionId);
    const g = s?.groups.find((x) => x.id === gid);
    if (!s || !g || g.read || !g.screenshotId) continue;
    const f = await getFile(g.screenshotId);
    if (!f) continue;
    let R;
    try {
      R = await readScreenshot(gid, f.blob);
    } catch (e) {
      await saveGroup(s, gid, (x) => (x.reading = { reader: 'none', flags: [`The reader didn't start: ${e instanceof Error ? e.message : String(e)}`] }));
      continue;
    }
    const fresh = (await get('sessions', sessionId)) ?? s;
    const guess = guessLoad(R.read?.name, ammo);
    await saveGroup(fresh, gid, (x) => {
      if (x.read) return;
      x.reading = { reader: R.reader, flags: R.flags, draft: R.read };
      if (R.read && !R.flags.length) {
        x.read = R.read;
        x.readBy = 'reader';
      }
      if (guess && x.ammoId == null && guess.id !== fresh.ammoId) x.ammoId = guess.id;
    });
  }
}

export /** Add screenshots and Xero files. Screenshots wait to be read; Xero readings merge into the session. */
async function addFiles(sess: LocalSession, files: File[]): Promise<string> {
  const msgs: string[] = [];
  const newGroups: LocalGroup[] = [];
  let reads = sess.reads.slice();
  const xeroFiles = sess.xeroFiles.slice();
  for (const f of files) {
    if (f.type.startsWith('image/')) {
      const stored = await addFile(f);
      if (sess.groups.some((g) => g.screenshotId === stored.id) || newGroups.some((g) => g.screenshotId === stored.id)) {
        msgs.push(`${f.name} is already in this session.`);
        continue;
      }
      newGroups.push({ id: newId('g'), screenshotId: stored.id, read: null, readBy: null, overrides: {} });
    } else if (/\.csv$/i.test(f.name) || f.type.includes('csv') || f.type === 'text/plain') {
      try {
        const got = parseXero(await f.text());
        const stored = await addFile(f);
        if (!xeroFiles.includes(stored.id)) xeroFiles.push(stored.id);
        const seen = new Set(reads.map((r) => `${r.tt}|${r.v}`));
        const add = got.filter((r) => !seen.has(`${r.tt}|${r.v}`));
        const base = reads.length;
        reads = [...reads, ...add.map((r, i) => ({ ...r, n: base + i + 1 }))];
        msgs.push(`${f.name}: ${add.length} readings added${got.length > add.length ? `, ${got.length - add.length} already here` : ''}.`);
      } catch (e) {
        msgs.push(`${f.name}: not a Xero file (${(e as Error).message}).`);
      }
    } else msgs.push(`${f.name}: not a screenshot or a Xero CSV.`);
  }
  await saveSession(sess, (c) => {
    c.groups.push(...newGroups);
    c.reads = reads;
    c.xeroFiles = xeroFiles;
  });
  if (newGroups.length) {
    msgs.unshift(`${newGroups.length} screenshot(s) added${readerAvailable ? ', reading them now' : ''}.`);
    void readGroups(sess.id, newGroups.map((g) => g.id));
  }
  return msgs.join(' ');
}

