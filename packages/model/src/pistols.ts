import type { Owned, ProductLink } from './parts.js';

/** A note on a pistol, such as disassembly steps, with its photos in order. */
export interface GunNote {
  id: string;
  title: string;
  text: string;
  /** Stored file ids, in the order they go with the text. */
  photos: string[];
}

/** A pistol: one serialised firearm, with its papers, photos and notes. */
export interface Pistol extends Owned {
  name: string;
  maker?: string;
  model?: string;
  calibre?: string;
  /** Maker's product page and any other reference, as for parts. */
  links: ProductLink[];
  serial?: string | null;
  /** Date of issue (or purchase or transfer), as on its papers. */
  issuedOn?: string | null;
  /** Photos of the pistol, as stored file ids, first shown first. */
  photos?: string[];
  notes: GunNote[];
  /** Rounds fired before it was logged here. */
  roundsBefore?: number | null;
  retired?: boolean;
}
