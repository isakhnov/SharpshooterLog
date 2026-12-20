import type { BlankInput, GroupOverrides, Hole, ScreenRead, XeroRead } from '@sharpshooterlog/engine';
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
  note?: string;
  technique?: boolean;
  /** Corrections, beside the read or carried values. */
  overrides: GroupOverrides;
}

export interface LocalSession extends Owned {
  date: string;
  rifleId: string;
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
  groups: { id: string; label: string; size: number; shots: number; elevation: number | null; se: number | null }[];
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
}
