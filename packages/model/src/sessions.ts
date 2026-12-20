import type { Owned } from './parts.js';

/**
 * A session as captured on the phone. Raw inputs are kept as captured and never overwritten;
 * analysis results are rebuilt from them by the engine and stored with its version.
 */
export interface Session extends Owned {
  date: string;
  rifleId: string;
  ammoId: string | null;
  /** Suppressor used this session, or null. */
  suppressorId: string | null;
  distanceYd: number;
  conditions: Conditions;
  /** Raw inputs, by stored file id. */
  xeroFiles: string[];
  groups: GroupCapture[];
  /** Placeholders for chrono groups with no screenshot, and ones added by hand. */
  blanks: BlankCapture[];
  notes?: string;
}

export interface Conditions {
  /** From the phone at capture time. */
  lat?: number | null;
  lon?: number | null;
  altitudeFt?: number | null;
  capturedAt?: string | null;
  /** Typed at the bench, or filled in by the server for that place and hour after sync. */
  tempF?: number | null;
  pressureInHg?: number | null;
  humidityPct?: number | null;
  windMph?: number | null;
  windFromDeg?: number | null;
  inclinationDeg?: number | null;
  source?: 'typed' | 'phone' | 'weather service' | 'kestrel';
}

/** One group as captured: a screenshot (or none) plus what the person typed. */
export interface GroupCapture {
  id: string;
  /** Stored screenshot file id. */
  screenshotId: string | null;
  /** The screenshot read, stored once per screenshot. */
  read: unknown | null;
  note?: string;
  technique?: boolean;
  /** Overrides stored beside the read or carried values, never in place of them. */
  overrides: {
    label?: string | null;
    idx?: number | null;
    pin?: number | null;
    shots?: number | null;
    /** Elevation dialled, scope unit. */
    dialE?: number | null;
    /** Wind hold, scope unit, left negative. Never dialled. */
    dialW?: number | null;
    matchIdx?: number;
  };
}

export interface BlankCapture {
  id: string;
  key?: number | null;
  manual?: boolean;
  shots?: number | null;
  note?: string;
}

/** A load, factory or hand-loaded, with lot. */
export interface Ammo extends Owned {
  name: string;
  maker?: string;
  itemNumber?: string;
  calibre: string;
  bullet?: string;
  weightGr?: number;
  g1?: number | null;
  g7?: number | null;
  /** Published muzzle velocity and test barrel. */
  velocityFps?: number | null;
  testBarrelIn?: number | null;
  lot?: string | null;
  factory: boolean;
  url?: string;
}
