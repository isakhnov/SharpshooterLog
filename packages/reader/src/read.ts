import type { ScreenRead } from '@sharpshooterlog/engine';
import { inkCrop, type Box, type Img } from './image.js';
import { findHoles, findLabels, findPanel, labelFor, type Disc } from './layout.js';
import type { Ocr, OcrLine } from './ocr.js';
import { PANEL_LINES, parseHeader, parsePanel, parseScores, scoreValue, type Header, type PanelKey } from './parse.js';

/**
 * Stored with every read. Bump it when the reader can give a different read for the same
 * screenshot, so old reads can be found and done again.
 */
export const READER_VERSION = 'shotmarker-0.1.0';

export interface Reading {
  /** What was read, in the same shape as a typed or Claude read. Null when the layout didn't fit. */
  read: ScreenRead | null;
  header: Header;
  /** Checks that failed, in plain words. A read with flags needs a look before it's trusted. */
  flags: string[];
  reader: string;
}

const SCALE = 3;
const PAD = 24;
/** The panel and the bubbles are read at these sizes; a value counts when most reads agree. */
const VOTE_SCALES = [3, 4, 5];

/** The value most reads agree on, or null with the reads that disagreed. */
function vote<T>(reads: (T | null | undefined)[]): { value: T | null; split: T[] | null } {
  const ks = reads.map((r) => (r == null ? null : JSON.stringify(r)));
  const count = new Map<string, number>();
  for (const k of ks) if (k != null) count.set(k, (count.get(k) ?? 0) + 1);
  const best = [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  if (best && best[1] * 2 > reads.length) return { value: JSON.parse(best[0]) as T, split: null };
  const seen = [...count.keys()].map((k) => JSON.parse(k) as T);
  return { value: null, split: seen.length ? seen : null };
}

/** Lines from a crop, with boxes back in screenshot pixels. */
async function linesIn(ocr: Ocr, im: Img, b: Box, ink: (r: number, g: number, b: number) => number, mode: 'block' | 'line' | 'word' | 'sparse', chars?: string, SCALE = 3) {
  const crop = inkCrop(im, b, ink, SCALE, PAD);
  const res = await ocr.read(crop, { mode, chars });
  const back = (o: { x0: number; y0: number; x1: number; y1: number }) => ({
    x0: b.x0 + (o.x0 - PAD) / SCALE,
    y0: b.y0 + (o.y0 - PAD) / SCALE,
    x1: b.x0 + (o.x1 - PAD) / SCALE,
    y1: b.y0 + (o.y1 - PAD) / SCALE,
  });
  return {
    text: res.text,
    lines: res.lines.map((l: OcrLine) => ({ text: l.text, ...back(l.bbox), words: l.words.map((w) => ({ text: w.text, ...back(w.bbox) })) })),
  };
}

/** White text on the panel's blue (its darkest channel is about 68). */
const panelInk = (r: number, g: number, b: number) => (Math.min(r, g, b) - 90) / 140;
/** White hole numbers; their black outline and the disc count as paper. */
const labelInk = (r: number, g: number, b: number) => (Math.min(r, g, b) - 120) / 110;
/** Black text in the bubbles; lavender, white and grey are paper. */
const darkInk = (r: number, g: number, b: number) => (150 - Math.max(r, g, b)) / 110;

const near = (a: number | null | undefined, b: number | null | undefined, tol: number) => a != null && b != null && Math.abs(a - b) <= tol;

/** Read a ShotMarker screenshot: the panel, the bubbles at the top, and each numbered hole. */
export async function readShotMarker(im: Img, ocr: Ocr): Promise<Reading> {
  const flags: string[] = [];
  const empty = (why: string): Reading => ({ read: null, header: parseHeader([]), flags: [why], reader: READER_VERSION });
  const found = findPanel(im);
  if (!found) return empty("No ShotMarker stats panel found: this doesn't look like a ShotMarker screenshot.");
  const { panel } = found;

  // Panel.
  const panels = [];
  for (const k of VOTE_SCALES) {
    const pl = await linesIn(ocr, im, panel, panelInk, 'block', '0123456789.-:%abcdefghijklmnopqrstuvwxyzXYR ', k);
    panels.push(parsePanel(pl.lines.map((l) => l.text)));
  }
  const P: Partial<Record<PanelKey, number | null>> = {};
  for (const { key } of PANEL_LINES) {
    const v = vote(panels.map((p) => p[key]));
    P[key] = v.value;
    if (v.split && v.split.length > 1) flags.push(`Panel ${key.replace(/_(moa|fps)$/, '')} read as ${v.split.join(' or ')}: type the right one.`);
  }
  const missing = (['x_moa', 'y_moa', 'size_moa', 'width_moa', 'height_moa'] as const).filter((k) => P[k] == null);
  if (missing.length) flags.push(`Panel ${missing.map((k) => k.replace('_moa', '')).join(', ')} not read (part of the panel may be hidden): type ${missing.length > 1 ? 'them' : 'it'}.`);

  // Holes and their numbers, inside the group box: right of the panel's left edge, below its top.
  const region = { x0: panel.x0, y0: panel.y0, x1: im.width, y1: im.height };
  const H = findHoles(im, region);
  const discs: Disc[] = H?.discs ?? [];
  const r = H?.r ?? 0;
  const topOfGroup = discs.length ? Math.min(...discs.map((d) => d.y)) - (1.8 + 0.8) * r : panel.y0;

  // Bubbles: everything above the panel, and right of it down to the group.
  const bands: Box[] = [{ x0: 0, y0: 0, x1: im.width, y1: panel.y0 }];
  if (topOfGroup > panel.y0 + 10) bands.push({ x0: panel.x1, y0: panel.y0, x1: im.width, y1: Math.floor(topOfGroup) });
  type Line = { text: string; x0: number; y0: number; x1: number; y1: number; words: { text: string; x0: number; y0: number; x1: number; y1: number }[] };
  const heads: Line[][] = [];
  for (const k of VOTE_SCALES) {
    const head: Line[] = [];
    for (const b of bands) if (b.y1 - b.y0 > 8) head.push(...(await linesIn(ocr, im, b, darkInk, 'sparse', undefined, k)).lines);
    head.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
    heads.push(head);
  }
  const hs = heads.map(parseHeader);
  const header = {} as Header;
  for (const key of Object.keys(hs[0]) as (keyof Header)[]) {
    const v = vote(hs.map((h) => h[key]));
    (header as unknown as Record<string, unknown>)[key] = v.value;
    if (v.split && v.split.length > 1 && (key === 'time' || key === 'score' || key === 'shots'))
      flags.push(`The ${key} read as ${v.split.map((x) => JSON.stringify(x).replace(/"/g, '')).join(' or ')}: type the right one.`);
  }
  const head = heads[0];
  // The time matters most (it matches the chrono), so its line is read again on its own, digits only.
  const tl = head.find((l) => /\d{1,2}\s*[:.]\s*\d{2}\s*[ap]\.?\s*m/i.test(l.text));
  if (tl) {
    const b = { x0: Math.floor(tl.x0 - 4), y0: Math.floor(tl.y0 - 4), x1: Math.ceil(tl.x1 + 4), y1: Math.ceil(tl.y1 + 4) };
    const ts = [];
    for (const k of VOTE_SCALES) ts.push(parseHeader([{ text: (await linesIn(ocr, im, b, darkInk, 'line', '0123456789:apm ', k)).text, x0: 0, y0: 0, x1: 1, y1: 1 }]).time);
    const v = vote(ts);
    header.time = v.value;
    if (!v.value) flags.push(`The time read as ${(v.split ?? []).join(' or ')}: type the right one.`);
  }
  if (header.time) {
    const h = +header.time.split(':')[0];
    if (h < 1 || h > 12) {
      flags.push(`The time read as ${header.time}, which can't be right: type it.`);
      header.time = null;
    }
  }

  // Score row: right of the word "Score".
  let shotScores: string[] = [];
  const sw = head.flatMap((l) => l.words).find((w) => /^score$/i.test(w.text.replace(/[^a-z]/gi, '')));
  if (sw) {
    const hgt = sw.y1 - sw.y0;
    const row = { x0: Math.ceil(sw.x1 + 4), y0: Math.floor(sw.y0 - hgt * 0.6), x1: im.width, y1: Math.ceil(sw.y1 + hgt * 0.6) };
    const rows = [];
    for (const k of VOTE_SCALES) rows.push(parseScores((await linesIn(ocr, im, row, darkInk, 'line', '0123456789X ', k)).text));
    const v = vote(rows);
    shotScores = v.value ?? [];
    if (!v.value) flags.push(`The score row read as ${(v.split ?? []).map((x) => x.join(' ')).join(' or ')}.`);
  }

  const shots = P.shots ?? header.shots ?? null;
  if (shots == null) flags.push('Shot count not read.');
  if (header.shots != null && P.shots != null && header.shots !== P.shots) flags.push(`The panel says ${P.shots} shots, the score bubble ${header.shots}.`);
  if (shots != null && discs.length !== shots) flags.push(`Found ${discs.length} holes for ${shots} shots: holes may sit on top of each other.`);

  // Numbers on the holes.
  const labels = r ? findLabels(im, r, { ...region, y0: Math.max(0, Math.floor(panel.y0 - 2.6 * r)) }, panel) : [];
  // A number drawn above its hole is that hole's; one sitting on a disc only if no hole claimed it.
  const above = discs.map((d) => labelFor(d, r, labels, 'above'));
  const mine = above.map((l, i) => l ?? (() => {
    const c = labelFor(discs[i], r, labels, 'on');
    return c && !above.includes(c) ? c : null;
  })());
  const nums: (number | null)[] = [];
  for (const l of mine) {
    if (!l) {
      nums.push(null);
      continue;
    }
    const t = await linesIn(ocr, im, { x0: l.box.x0 - 3, y0: l.box.y0 - 3, x1: l.box.x1 + 3, y1: l.box.y1 + 3 }, labelInk, 'word', '0123456789');
    const n = parseInt(t.text.replace(/\D/g, ''), 10);
    nums.push(Number.isFinite(n) ? n : null);
  }
  // One hole without a readable number takes the one number left over.
  const N = shots ?? discs.length;
  const used = new Set(nums.filter((n): n is number => n != null));
  const left = Array.from({ length: N }, (_, i) => i + 1).filter((n) => !used.has(n));
  if (nums.filter((n) => n == null).length === 1 && left.length === 1) nums[nums.indexOf(null)] = left[0];
  const okNums = nums.length === N && nums.every((n) => n != null && n >= 1 && n <= N) && new Set(nums).size === N;
  if (discs.length && !okNums) flags.push(`Hole numbers read as ${nums.map((n) => n ?? '?').join(', ')}: they should be 1 to ${N} once each.`);

  // Scores: one per shot, adding up to the total, with the X count.
  if (shotScores.length && shots != null && shotScores.length !== shots) flags.push(`Score row read as ${shotScores.join(' ')}: ${shotScores.length} scores for ${shots} shots.`);
  if (shotScores.length && header.score) {
    const [, tot, xs] = header.score.match(/(\d+)-(\d+)X/) ?? [];
    const sum = shotScores.reduce((s, v) => s + scoreValue(v), 0);
    const xc = shotScores.filter((v) => v === 'X' || v === 'V').length;
    if (sum !== +tot || xc !== +xs) flags.push(`Score row ${shotScores.join(' ')} doesn't add up to ${header.score}.`);
  }

  // The panel against itself.
  if (P.size_moa != null && P.width_moa != null && P.height_moa != null) {
    if (P.size_moa < Math.max(P.width_moa, P.height_moa) - 0.01 || P.size_moa > Math.hypot(P.width_moa, P.height_moa) + 0.01)
      flags.push(`Panel size ${P.size_moa} doesn't fit its width ${P.width_moa} and height ${P.height_moa}.`);
  }
  if (P.xsd_moa != null && P.ysd_moa != null && P.rsd_moa != null && !near(Math.sqrt((P.xsd_moa ** 2 + P.ysd_moa ** 2) / 2), P.rsd_moa, 0.011))
    flags.push(`Panel Rsd ${P.rsd_moa} doesn't follow from Xsd ${P.xsd_moa} and Ysd ${P.ysd_moa}.`);
  if (P.sd_fps != null && P.es_fps != null && P.es_fps < P.sd_fps) flags.push(`Panel es ${P.es_fps} is below its sd ${P.sd_fps}.`);

  const holes = okNums ? discs.map((d, i) => ({ n: nums[i] as number, px: d.x, py: d.y })).sort((a, b) => a.n - b.n) : [];

  // The holes against the panel: their centre is the panel's by construction, so check the spread.
  if (holes.length >= 2 && P.width_moa && P.height_moa && P.size_moa != null) {
    const xs = holes.map((h) => h.px), ys = holes.map((h) => h.py);
    const kx = P.width_moa / (Math.max(...xs) - Math.min(...xs) || 1), ky = P.height_moa / (Math.max(...ys) - Math.min(...ys) || 1);
    let size = 0;
    for (const a of holes) for (const b of holes) size = Math.max(size, Math.hypot((a.px - b.px) * kx, (a.py - b.py) * ky));
    if (!near(size, P.size_moa, 0.05)) flags.push(`The holes span ${size.toFixed(2)} MOA where the panel says ${P.size_moa}.`);
    if (Math.abs(kx / ky - 1) > 0.12) flags.push('The holes are scaled differently across and up: a hole may be misplaced.');
    // Numbers against scores: a shot that scored higher is nearer the aim (scored by the bullet's
    // edge, so allow a little), which catches two numbers swapped.
    if (shotScores.length === holes.length && P.x_moa != null && P.y_moa != null) {
      const mx = holes.reduce((s, h) => s + h.px, 0) / holes.length, my = holes.reduce((s, h) => s + h.py, 0) / holes.length;
      const dist = holes.map((h) => Math.hypot(P.x_moa! + (h.px - mx) * kx, P.y_moa! - (h.py - my) * ky));
      const rank = (v: string) => (v === 'X' || v === 'V' ? 11 : +v);
      const bad: string[] = [];
      holes.forEach((a, i) =>
        holes.forEach((b, j) => {
          if (rank(shotScores[a.n - 1]) > rank(shotScores[b.n - 1]) && dist[i] > dist[j] + 0.15) bad.push(`${a.n} and ${b.n}`);
        }),
      );
      if (bad.length) flags.push(`Hole numbers don't fit the scores (shots ${bad.join(', ')}): two numbers may be swapped.`);
    }
  }

  const read: ScreenRead = {
    name: header.title,
    time: header.time,
    score: header.score,
    shot_scores: shotScores,
    x_moa: P.x_moa ?? null,
    y_moa: P.y_moa ?? null,
    size_moa: P.size_moa ?? null,
    width_moa: P.width_moa ?? null,
    height_moa: P.height_moa ?? null,
    mr_moa: P.mr_moa ?? null,
    xsd_moa: P.xsd_moa ?? null,
    ysd_moa: P.ysd_moa ?? null,
    rsd_moa: P.rsd_moa ?? null,
    p90_moa: P.p90_moa ?? null,
    v_fps: P.v_fps ?? null,
    sd_fps: P.sd_fps ?? null,
    es_fps: P.es_fps ?? null,
    handwritten: null,
    holes,
  };
  return { read, header, flags, reader: READER_VERSION };
}
