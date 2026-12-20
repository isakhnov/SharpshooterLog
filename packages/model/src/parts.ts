// The component library. Every physical part is a record; a rifle is an assembly of them.

/** Every record carries these, so sharing and history can be added without a rebuild. */
export interface Owned {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export type PartKind = 'chassis' | 'action' | 'trigger' | 'barrel' | 'scope' | 'suppressor';
export const PART_KINDS: readonly PartKind[] = ['chassis', 'action', 'trigger', 'barrel', 'scope', 'suppressor'];

export interface ProductLink {
  url: string;
  /** "maker" for the maker's own page; "retailer" until a maker page is found. */
  source: 'maker' | 'retailer';
  note?: string;
}

interface PartBase extends Owned {
  kind: PartKind;
  maker: string;
  model: string;
  partNumber?: string;
  /** Short name shown in lists, such as "Proof Research 26\" 1:8". */
  name: string;
  links: ProductLink[];
  notes?: string;
  /** Photos and documents, as stored file ids. */
  files?: string[];
  /** The part this one was cloned from. Specs are copied; rounds, zero and dope never are. */
  clonedFrom?: string | null;
  /** Each edit to a part in use is kept as a new version, so old sessions show it as it was. */
  version: number;
  retired?: boolean;
}

export interface Chassis extends PartBase {
  kind: 'chassis';
  footprint?: string;
  material?: string;
  colour?: string;
}

export interface Action extends PartBase {
  kind: 'action';
  footprint?: string;
  /** Takes quick-change barrels (the Terminus Zeus) or a fixed, shouldered one. */
  barrelMount: 'fixed' | 'qc';
  lugs?: number;
  boltThrowDeg?: number;
}

export interface Trigger extends PartBase {
  kind: 'trigger';
  stages?: 1 | 2;
  pullWeight?: string;
}

export interface Barrel extends PartBase {
  kind: 'barrel';
  calibre: string;
  lengthIn?: number;
  /** One turn in this many inches. */
  twistIn?: number;
  contour?: string;
  rifling?: string;
  chamber?: string;
  muzzleThread?: string;
  /** Which actions it fits, such as "Terminus Zeus QC" or "Defiance Ruckus". */
  fits?: string;
  /** Rated life in rounds; the app warns as it nears the end. Unset until the person enters it. */
  ratedLife?: number | null;
  /** Rounds fired before it was logged here. */
  roundsBefore?: number | null;
  muzzleDevice?: string;
}

export interface Scope extends PartBase {
  kind: 'scope';
  /** MOA or mil. Without it, groups are measured but no dope is recorded. */
  unit?: 'MOA' | 'mil' | null;
  /** Value of one click in that unit, such as 0.25 or 0.1. */
  click?: number | null;
  magnification?: string;
  tubeMm?: number;
  mount?: string;
  /** Centre of the bore to centre of the scope, inches. */
  sightHeightIn?: number | null;
}

export interface Suppressor extends PartBase {
  kind: 'suppressor';
  thread?: string;
  lengthIn?: number;
  weightOz?: number;
  mount?: 'direct thread' | 'qd';
}

export type Part = Chassis | Action | Trigger | Barrel | Scope | Suppressor;

/** Copy a part to start a new one: same specs, new id, no history. */
export function clonePart<P extends Part>(p: P, id: string, now: string, changes: Partial<P> = {}): P {
  return {
    ...p,
    ...changes,
    id,
    createdAt: now,
    updatedAt: now,
    clonedFrom: p.id,
    version: 1,
    retired: false,
    roundsBefore: undefined,
  } as P;
}
