import { afterEach, describe, expect, it, vi } from 'vitest';
import { DriveFolder } from '../src/sync/drive';
import { rawName } from '../src/sync/engine';

/** Just enough of Drive's REST API: files.list with the queries the app makes, create, multipart upload, download. */
function fakeDrive() {
  type F = { id: string; name: string; mimeType?: string; parents: string[]; appProperties?: Record<string, string>; body?: Blob; n: number };
  const files: F[] = [];
  let n = 0;
  const calls: string[] = [];
  const auth: string[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    auth.push(String((init.headers as Record<string, string>).Authorization));
    calls.push(`${init.method ?? 'GET'} ${u.pathname}`);
    const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (u.pathname === '/drive/v3/files' && (init.method ?? 'GET') === 'GET') {
      const q = u.searchParams.get('q')!;
      const parent = /'([^']+)' in parents/.exec(q)?.[1];
      const tag = /value='([^']+)'/.exec(q)?.[1];
      const folder = q.includes("mimeType='application/vnd.google-apps.folder'");
      const hit = files
        .filter((f) => (!parent || f.parents.includes(parent)) && (!tag || f.appProperties?.sharpshooterlog === tag) && (!folder || f.mimeType === 'application/vnd.google-apps.folder'))
        .sort((a, b) => a.n - b.n);
      return json({ files: hit.map(({ id, name }) => ({ id, name })) });
    }
    if (u.pathname === '/drive/v3/files' && init.method === 'POST') {
      const meta = JSON.parse(String(init.body));
      const f = { id: 'id' + ++n, n, parents: [], ...meta };
      files.push(f);
      return json({ id: f.id, name: f.name });
    }
    if (u.pathname === '/upload/drive/v3/files') {
      const boundary = /boundary=(\S+)/.exec((init.headers as Record<string, string>)['Content-Type'])![1];
      const text = await (init.body as Blob).text();
      const parts = text.split(`--${boundary}`);
      const meta = JSON.parse(parts[1].split('\r\n\r\n')[1]);
      const body = parts[2].split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
      const f = { id: 'id' + ++n, n, parents: [], ...meta, body: new Blob([body]) };
      files.push(f);
      return json({ id: f.id, name: f.name });
    }
    const m = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m && u.searchParams.get('alt') === 'media') return new Response(files.find((f) => f.id === m[1])!.body);
    return new Response('{}', { status: 404 });
  });
  return { files, fetch, calls, auth };
}

afterEach(() => vi.unstubAllGlobals());

describe('Drive folder', () => {
  it('makes SharpshooterLog/raw and log once, and reads back what it wrote', async () => {
    const d = fakeDrive();
    vi.stubGlobal('fetch', d.fetch);
    const a = new DriveFolder(async () => 'tok');
    await a.writeLog('20261220T100000Z__d1__1.jsonl', '{"op":"put"}\n');
    await a.putRaw(rawName({ sha256: 'abc', type: 'image/png', name: 'x.png' }), new Blob(['PNGBYTES'], { type: 'image/png' }));
    // Another device finds the same folders instead of making new ones.
    const b = new DriveFolder(async () => 'tok');
    const logs = await b.listLogs();
    expect(logs.map((l) => l.name)).toEqual(['20261220T100000Z__d1__1.jsonl']);
    expect(await b.readLog(logs[0].id)).toBe('{"op":"put"}\n');
    expect([...(await b.rawNames())]).toEqual(['abc.png']);
    expect(await (await b.getRaw('abc.png'))!.text()).toBe('PNGBYTES');
    expect(await b.getRaw('missing.png')).toBeNull();
    const folders = d.files.filter((f) => f.mimeType === 'application/vnd.google-apps.folder');
    expect(folders.map((f) => f.name).sort()).toEqual(['SharpshooterLog', 'log', 'raw']);
    expect(d.files.some((f) => f.name === 'README.txt')).toBe(true);
    expect(await b.folderUrl()).toBe(`https://drive.google.com/drive/folders/${folders.find((f) => f.name === 'SharpshooterLog')!.id}`);
  });

  it('gets a fresh token once when Google says the old one expired', async () => {
    const d = fakeDrive();
    let first = true;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (first) {
        first = false;
        return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
      }
      return d.fetch(url, init);
    });
    const asked: boolean[] = [];
    const f = new DriveFolder(async (fresh) => (asked.push(fresh), fresh ? 'new' : 'old'));
    await f.listLogs();
    expect(asked.slice(0, 2)).toEqual([false, true]);
    expect(d.auth[0]).toBe('Bearer new');
  });

  it('refuses a file over 5 MB with a plain reason', async () => {
    vi.stubGlobal('fetch', fakeDrive().fetch);
    const f = new DriveFolder(async () => 'tok');
    await expect(f.putRaw('big.png', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]))).rejects.toThrow('over 5 MB');
  });
});
