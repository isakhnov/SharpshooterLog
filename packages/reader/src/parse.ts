/**
 * ShotMarker's panel, line by line in a fixed order. Each value is rebuilt from its digits with the
 * decimals ShotMarker always prints, so a dropped or misread decimal point can't move a value.
 */
export const PANEL_LINES = [
  { key: 'shots', re: /^(\d+)shots?/, dec: 0 },
  { key: 'x_moa', re: /^x/, dec: 2 },
  { key: 'y_moa', re: /^y/, dec: 2 },
  { key: 'size_moa', re: /^size/, dec: 2 },
  { key: 'width_moa', re: /^w/, dec: 2 },
  { key: 'height_moa', re: /^h/, dec: 2 },
  { key: 'mr_moa', re: /^mr/, dec: 2 },
  { key: 'xsd_moa', re: /^xsd/, dec: 2 },
  { key: 'ysd_moa', re: /^ysd/, dec: 2 },
  { key: 'rsd_moa', re: /^rsd/, dec: 2 },
  { key: 'p90_moa', re: /^90/, dec: 2 },
  { key: 'v_fps', re: /^v/, dec: 0 },
  { key: 'sd_fps', re: /^sd/, dec: 1 },
  { key: 'es_fps', re: /^es/, dec: 1 },
] as const;

export type PanelKey = (typeof PANEL_LINES)[number]['key'];

/** The value on one panel line: the digits after the label, with a minus sign if printed. */
export function lineValue(line: string, key: PanelKey, dec: number): number | null {
  const t = line.replace(/\s+/g, '');
  let rest: string;
  if (key === 'shots') {
    const m = t.match(/^(\d+)/);
    return m ? +m[1] : null;
  }
  // Drop the label (letters, or "90" and its "%"), keep what follows up to the unit.
  const lab = key === 'p90_moa' ? /^90\W*/ : /^[a-z]+[.:,;]*/i;
  rest = t.replace(lab, '');
  rest = rest.replace(/(moa|fps).*$/i, '');
  const neg = /^[-–—~]/.test(rest);
  const digits = rest.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const v = +digits / 10 ** dec;
  // Only the centre can be left of or below the aim.
  return neg && (key === 'x_moa' || key === 'y_moa') ? -v : v;
}

const keyOf = (line: string) => line.replace(/\s+/g, '').toLowerCase();

/**
 * Panel lines in order. A line is matched by its label; a label that didn't read is taken from its
 * place in the fixed order, if the lines around it are in place.
 */
export function parsePanel(lines: string[]): Partial<Record<PanelKey, number | null>> {
  const ls = lines.map((l) => l.trim()).filter((l) => /\d|moa|fps/i.test(l));
  const out: Partial<Record<PanelKey, number | null>> = {};
  // Most specific label first, so "xsd" isn't read as "x" or "sd" as "size".
  const order = [...PANEL_LINES].sort((a, b) => b.re.source.length - a.re.source.length);
  const matched = ls.map((l) => order.find((p) => p.re.test(keyOf(l))) ?? null);
  // "sd" against "size" and "x" against "xsd": decide by place when both could match.
  // A line whose label didn't read (hidden behind a bubble, say) takes the place between its neighbours.
  const idx = (p: (typeof PANEL_LINES)[number] | null) => (p ? PANEL_LINES.indexOf(p) : -1);
  for (let i = 0; i < ls.length; i++) {
    if (matched[i]) continue;
    let j = i;
    while (j < ls.length && !matched[j]) j++;
    const prev = i > 0 ? idx(matched[i - 1]) : -1;
    const next = j < ls.length ? idx(matched[j]) : PANEL_LINES.length;
    // Fill only when the run is exactly the lines missing between its neighbours.
    if (next - prev - 1 === j - i) for (let k = i; k < j; k++) matched[k] = PANEL_LINES[prev + 1 + k - i];
    i = j;
  }
  ls.forEach((l, i) => {
    let p = matched[i];
    if (ls.length === PANEL_LINES.length && (!p || p !== PANEL_LINES[i])) p = PANEL_LINES[i];
    if (!p || out[p.key] != null) return;
    out[p.key] = lineValue(l, p.key, p.dec);
  });
  return out;
}

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';

export interface Header {
  title: string | null;
  date: string | null;
  time: string | null;
  shots: number | null;
  score: string | null;
  target: string | null;
  distance: { value: number; unit: 'yd' | 'm' } | null;
}

/** Title, date, time, score and target from the bubbles' lines (top to bottom, left to right). */
export function parseHeader(lines: { text: string; x0: number; y0: number; x1: number; y1: number }[]): Header {
  const h: Header = { title: null, date: null, time: null, shots: null, score: null, target: null, distance: null };
  const dateRe = new RegExp(`\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i');
  for (const l of lines) {
    const t = l.text.trim();
    const d = t.match(dateRe);
    if (d && !h.date) {
      h.date = `${d[1][0].toUpperCase()}${d[1].slice(1).toLowerCase()} ${+d[2]}, ${d[3]}`;
      // The title is the line just above the date, overlapping it across.
      const above = lines
        .filter((o) => o !== l && o.y1 <= l.y0 + 4 && l.y0 - o.y1 < (l.y1 - l.y0) * 1.5 && o.x0 < l.x1 && l.x0 < o.x1)
        .sort((a, b) => b.y1 - a.y1)[0];
      if (above) h.title = above.text.trim();
    }
    const tm = t.match(/\b(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\b/i);
    if (tm && !h.time) h.time = `${+tm[1]}:${tm[2]} ${tm[3].toLowerCase()}m`;
    const sh = t.match(/\b(\d{1,3})\s*shots?\b/i);
    if (sh && h.shots == null) h.shots = +sh[1];
    const sc = t.match(/\b(\d{1,3})\s*-\s*(\d{1,2})\s*[xX]\b/);
    if (sc && !h.score) h.score = `${sc[1]}-${sc[2]}X`;
    const dist = t.match(/\bat\s*(\d{2,4})\s*(yd|yards?|m)\b/i);
    if (dist && !h.distance) {
      h.distance = { value: +dist[1], unit: /^y/i.test(dist[2]) ? 'yd' : 'm' };
      const name = lines.filter((o) => o !== l && o.y1 <= l.y0 + 4 && l.y0 - o.y1 < (l.y1 - l.y0) * 1.5 && o.x0 < l.x1 && l.x0 < o.x1).sort((a, b) => b.y1 - a.y1)[0];
      h.target = name ? name.text.trim() : null;
    }
  }
  return h;
}

/** Per-shot scores from the score row: "10 9 10 10 X". */
export function parseScores(text: string): string[] {
  return (text.toUpperCase().replace(/[^0-9XV ]/g, ' ').match(/10|X|V|[0-9]/g) ?? []).map((s) => s);
}

export const scoreValue = (s: string) => (s === 'X' || s === 'V' ? 10 : +s);
