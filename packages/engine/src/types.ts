// Inputs and results of the analysis engine. Everything here is plain data, so it can be stored,
// sent between phone and server, and recomputed by a newer engine version from the same inputs.

export type Unit = 'MOA' | 'mil';

/** One Garmin Xero reading. */
export interface XeroRead {
  /** Shot number in the Xero file. */
  n: number;
  /** Velocity, fps. */
  v: number;
  /** Seconds since midnight, or null when the file has no time. */
  t: number | null;
  /** Time as written in the file. */
  tt: string;
  cold?: boolean;
  note?: string;
}

/** The stats panel printed on a ShotMarker screenshot, all in MOA except velocities. */
export interface ShotMarkerPanel {
  x?: number | null;
  y?: number | null;
  size?: number | null;
  w?: number | null;
  h?: number | null;
  mr?: number | null;
  xsd?: number | null;
  ysd?: number | null;
  rsd?: number | null;
  p90?: number | null;
  /** ShotMarker's own velocity reading (downrange), fps. */
  vt?: number | null;
  sdt?: number | null;
  est?: number | null;
}

/** A hole on target, MOA from the aim point (x right, y up). */
export interface Hole {
  n: number;
  x: number;
  y: number;
  score?: string;
}

/** What the person typed to correct or complete a group. Every field is optional. */
export interface GroupOverrides {
  /** Typed label, such as "#7". Its number is used for matching. */
  label?: string | null;
  /** Typed group number used for matching. */
  idx?: number | null;
  /** Chrono group chosen by hand: the key of a chrono cluster (first reading's time, or shot number). */
  pin?: number | null;
  /** Shots fired, when the devices missed some. */
  shots?: number | null;
  /** Elevation dialled, in the scope's unit. */
  dialE?: number | null;
  /** Wind hold used, in the scope's unit; left negative. Never dialled, never carried. */
  dialW?: number | null;
  /** Which hole-to-reading match to use, when several fit. */
  matchIdx?: number;
}

/** One ShotMarker string (one screenshot). */
export interface StringInput {
  id: string;
  name?: string;
  /** Screenshot time, seconds since midnight. */
  t: number | null;
  score?: string;
  /** Handwriting on the screenshot, such as "M147 #6; 12 3/4 x 1/2 L". */
  hand?: string;
  /** Group number written on the screenshot, as read. */
  gno?: number | null;
  /** Elevation dial written on the screenshot, as read. */
  rE?: number | null;
  /** Wind hold written on the screenshot, as read (left negative). */
  rW?: number | null;
  note?: string;
  /** Marked as a technique change. */
  tech?: boolean;
  panel: ShotMarkerPanel;
  holes: Hole[];
  overrides?: GroupOverrides;
  /**
   * The load fired in this group (an ammo id). Velocity statistics, the velocity/vertical split,
   * expected sizes and the ladder are worked out only among groups of the same load.
   */
  load?: string | null;
}

/** A group the chrono saw that no screenshot matches, or one added by hand. */
export interface BlankInput {
  id: string;
  /** Key of the chrono cluster it stands for. */
  key?: number | null;
  manual?: boolean;
  shots?: number | null;
  note?: string;
  load?: string | null;
}

export interface SessionInput {
  distanceYd?: number | null;
  /**
   * Downrange velocity at the target, fps, for the ballistic slope. Leave it out to use each load's
   * mean ShotMarker reading.
   */
  vDownrange?: number | null;
  inclinationDeg?: number | null;
  /** The rifle's scope unit. */
  unit?: Unit;
  reads: XeroRead[];
  strings: StringInput[];
  /** Placeholders kept from before (to keep their ids, notes and typed counts) and manual ones. */
  blanks?: BlankInput[];
  /** Elevation dial carried from the rifle's last session, if any. */
  priorDial?: { e: number; src: string } | null;
}
