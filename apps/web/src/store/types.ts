import type { BlankInput, Fit, GroupOverrides, Hole, RefRow, ScreenRead, XeroRead } from '@sharpshooterlog/engine';
import type { Ammo, Conditions, Owned } from '@sharpshooterlog/model';

export type { Ammo };

/** How a screenshot's values got into the app. A typed read is a raw input too. */
export type ReadSource = 'reader' | 'typed' | 'example';

/** One group as captured: a screenshot (or none), its read, and what was typed. */
export interface LocalGroup {
  id: string;
  /** Stored screenshot file id. */
  screenshotId: string | null;
  /** The screenshot read, stored once and never edited. Null while waiting to be read. */
  read: ScreenRead | null;
  /** Holes already in MOA (example data), used when the read has no pixel centres. */
  holesMoa?: Hole[];
  readBy: ReadSource | null;
  /**
   * The phone's reader's last go at the screenshot: its version, the checks that failed, and what it
   * read. With no failed checks the read is used; otherwise it is a draft to check and complete.
   */
  reading?: { reader: string; flags: string[]; draft?: ScreenRead | null };
  /** Load fired in this group; null or missing means the session's load. */
  ammoId?: string | null;
  note?: string;
  technique?: boolean;
  /** Corrections, beside the read or carried values. */
  overrides: GroupOverrides;
}

export interface LocalSession extends Owned {
  date: string;
  rifleId: string;
  /** The session's load: the default for every group, which can each name another. */
  ammoId: string | null;
  suppressorId: string | null;
  distanceYd: number;
  /** Downrange velocity (ShotMarker's reading), fps; filled from the screenshots when not typed. */
  vDownrange: number | null;
  conditions: Conditions;
  /** Xero readings, merged from every CSV added, in file order. */
  reads: XeroRead[];
  /** Stored Xero CSV file ids. */
  xeroFiles: string[];
  groups: LocalGroup[];
  /** Placeholders, kept for their ids, notes and typed counts. */
  blanks: BlankInput[];
  notes?: string;
}

export interface StoredFile {
  id: string;
  ownerId: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
  blob: Blob;
  createdAt: string;
}

/** What the engine derived from a session, kept so lists and dope don't rerun it. Rebuilt, never edited. */
export interface SessionDerived {
  sessionId: string;
  engineVersion: string;
  computedAt: string;
  /** Changes when the session's inputs change. */
  inputKey: string;
  rifleId: string;
  date: string;
  distanceYd: number;
  rounds: number;
  unit: 'MOA' | 'mil' | null;
  /** The zero the session was shot on (see zeroKey in the model). */
  zeroKey: string;
  groups: {
    id: string;
    label: string;
    ammoId: string | null;
    size: number;
    shots: number;
    /** Mean muzzle velocity of the group and how many readings, when the Xero saw it. */
    vm: number | null;
    nv: number;
    elevation: number | null;
    se: number | null;
  }[];
  /** Elevation dialled on the last group, carried into the rifle's next session at this distance. */
  lastDial: number | null;
}

export interface OutboxItem {
  /** store:id, so queueing the same record twice keeps one item. */
  id: string;
  store: string;
  refId: string;
  at: string;
  attempts: number;
  /** The record was removed: other devices remove it too. */
  del?: boolean;
}

/**
 * A load's elevation dope on one rifle and zero, kept so it is worked out once and reused. Calculated
 * from the load's BC and this rifle's muzzle velocity, or imported from a ballistic tool.
 */
export interface DopeCard {
  id: string;
  ownerId: string;
  rifleId: string;
  zeroKey: string;
  ammoId: string;
  source: 'calculated' | 'imported';
  /** Elevation to dial, MOA up, by range in yards. */
  rows: { yd: number; moa: number }[];
  /** What it was calculated from, so it can be checked and redone. */
  inputs: {
    mvFps: number;
    mvSource: string;
    bc: number;
    model: 'G1' | 'G7';
    sightHeightIn: number;
    zeroYd: number;
    tempF: number | null;
    pressureInHg: number | null;
  };
  engineVersion: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * A reference dope table for one rifle, zero and load, 100 to 1800 yd: worked out once and stored as
 * it was built, with everything it came from. Rebuilding makes a new one; old ones are kept.
 */
export interface RefTable {
  id: string;
  ownerId: string;
  rifleId: string;
  zeroKey: string;
  ammoId: string;
  /** The zero load's own table (fitted to the hits), or another load's (from its bullet data). */
  zeroLoad: boolean;
  /** The air it is worked out for, and the note shown with it. */
  air: { tempF: number; altitudeFt: number; pressureInHg: number };
  note: string;
  sightHeightIn: number;
  zeroYd: number;
  winds: number[];
  rows: RefRow[];
  /** The zero load and how it was fitted. */
  fit: Fit & { startFps: number; startSource: string; bc: number; model: 'G1' | 'G7'; dragFrom: string | null; dragRms: number | null; dragCurve?: [number, number][] | null };
  /** The load as flown for this table. */
  flown: { mvFps: number; bc: number; model: 'G1' | 'G7'; how: string };
  zeroShift: number | null;
  /** Where the zero shift came from. */
  zeroShiftHow?: string | null;
  /** The hits used, so the page can tell when there are newer ones. */
  hits: { yd: number; moa: number; se: number | null; date: string }[];
  engineVersion: string;
  createdAt: string;
  updatedAt: string;
}
