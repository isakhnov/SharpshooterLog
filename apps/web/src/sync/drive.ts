// The SharpshooterLog folder in your Google Drive, through Drive's REST API. With the drive.file
// permission the app sees only what it made, so it finds its folders by a tag it puts on them.
import type { Remote } from './engine';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name';
const FOLDER = 'application/vnd.google-apps.folder';
const TAG = 'sharpshooterlog';
/** Drive's limit for a one-request upload. */
const MAX_UPLOAD = 5 * 1024 * 1024;

type Token = (fresh: boolean) => Promise<string>;
interface DriveFile {
  id: string;
  name: string;
}

export class DriveError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const README = `This folder is SharpshooterLog's copy of your log, kept by the app.

raw/  screenshots and Xero files, exactly as captured, named by their content
log/  what changed, one file per sync from each device; files are only ever added

Please don't edit, move or rename these files: the app reads them back on your other devices.
`;

export class DriveFolder implements Remote {
  private ids: { root: string; raw: string; log: string } | null = null;
  private rawIds: Map<string, string> | null = null;
  constructor(private token: Token) {}

  private async call(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await this.token(!retry)}` } });
    if (res.status === 401 && retry) return this.call(url, init, false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new DriveError(`Drive: ${body?.error?.message ?? res.statusText} (${res.status})`, res.status);
    }
    return res;
  }

  private async list(q: string): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let page = '';
    do {
      const u = `${API}?q=${encodeURIComponent(q + ' and trashed=false')}&fields=nextPageToken,files(id,name)&pageSize=1000&orderBy=createdTime&spaces=drive${page ? `&pageToken=${page}` : ''}`;
      const r = await (await this.call(u)).json();
      out.push(...r.files);
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  }

  private async create(meta: Record<string, unknown>, body?: Blob): Promise<DriveFile> {
    if (!body) return (await this.call(`${API}?fields=id,name`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) })).json();
    if (body.size > MAX_UPLOAD) throw new Error(`${meta.name} is over 5 MB; too big to sync yet`);
    const boundary = 'ssl' + Math.random().toString(36).slice(2);
    const multipart = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${body.type || 'application/octet-stream'}\r\n\r\n`,
      body,
      `\r\n--${boundary}--`,
    ]);
    return (await this.call(UPLOAD, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart })).json();
  }

  /** Find (or make) SharpshooterLog/, raw/ and log/. The oldest wins if two devices made one at once. */
  private async folders() {
    if (this.ids) return this.ids;
    const tagged = (v: string, parent?: string) =>
      this.list(`mimeType='${FOLDER}' and appProperties has { key='${TAG}' and value='${v}' }${parent ? ` and '${parent}' in parents` : ''}`);
    const ensure = async (v: string, name: string, parent?: string) =>
      (await tagged(v, parent))[0]?.id ?? (await this.create({ name, mimeType: FOLDER, appProperties: { [TAG]: v }, ...(parent ? { parents: [parent] } : {}) })).id;
    const root = (await tagged('root'))[0]?.id;
    const rootId = root ?? (await ensure('root', 'SharpshooterLog'));
    if (!root) await this.create({ name: 'README.txt', parents: [rootId], mimeType: 'text/plain' }, new Blob([README], { type: 'text/plain' }));
    this.ids = { root: rootId, raw: await ensure('raw', 'raw', rootId), log: await ensure('log', 'log', rootId) };
    return this.ids;
  }

  /** A link to open the folder in Drive. */
  async folderUrl() {
    return `https://drive.google.com/drive/folders/${(await this.folders()).root}`;
  }

  async listLogs() {
    return this.list(`'${(await this.folders()).log}' in parents`);
  }
  async readLog(id: string) {
    return (await this.call(`${API}/${id}?alt=media`)).text();
  }
  async writeLog(name: string, text: string) {
    await this.create({ name, parents: [(await this.folders()).log], mimeType: 'text/plain' }, new Blob([text], { type: 'text/plain' }));
  }
  private async rawMap() {
    return (this.rawIds ??= new Map((await this.list(`'${(await this.folders()).raw}' in parents`)).map((f) => [f.name, f.id])));
  }
  async rawNames() {
    return new Set((await this.rawMap()).keys());
  }
  async putRaw(name: string, blob: Blob) {
    const f = await this.create({ name, parents: [(await this.folders()).raw] }, blob);
    (await this.rawMap()).set(name, f.id);
  }
  async getRaw(name: string) {
    const id = (await this.rawMap()).get(name);
    return id ? (await this.call(`${API}/${id}?alt=media`)).blob() : null;
  }
}
