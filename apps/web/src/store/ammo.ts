import type { Ammo } from '@sharpshooterlog/model';

const T = '2026-12-20T00:00:00Z';
const f = (
  id: string,
  name: string,
  maker: string,
  itemNumber: string,
  bullet: string,
  weightGr: number,
  g1: number,
  g7: number | null,
  velocityFps: number,
  testBarrelIn: number | null,
  url: string,
): Ammo => ({
  id,
  ownerId: 'local',
  createdAt: T,
  updatedAt: T,
  name,
  maker,
  itemNumber,
  calibre: '6.5 Creedmoor',
  bullet,
  weightGr,
  g1,
  g7,
  velocityFps,
  testBarrelIn,
  lot: null,
  factory: true,
  url,
});

/** Factory loads, with the makers' published figures. */
export const FACTORY_AMMO: Ammo[] = [
  f('f-fgm140smk', 'Federal Gold Medal 140 gr Sierra MatchKing', 'Federal', 'GM65CRD1', 'Sierra MatchKing BTHP', 140, 0.535, 0.261, 2675, 24,
    'https://www.federalpremium.com/rifle/gold-medal/gold-medal-sierra-matchking/11-GM65CRD1.html'),
  f('f-fgm140berger', 'Federal Gold Medal 140 gr Berger Hybrid', 'Federal', 'GM65CRDBH2', 'Berger Hybrid Target', 140, 0.607, 0.311, 2725, null,
    'https://www.federalpremium.com/rifle/gold-medal/gold-medal-berger/11-GM65CRDBH2.html'),
  f('f-h140ag', 'Hornady American Gunner 140 gr BTHP', 'Hornady', '81482', 'BTHP Match', 140, 0.58, null, 2690, null,
    'https://www.hornady.com/ammunition/rifle/6.5-creedmoor-140-gr-bthp-american-gunner'),
  f('f-h140eldm', 'Hornady Match 140 gr ELD Match', 'Hornady', '81500', 'ELD Match', 140, 0.646, 0.326, 2710, 24,
    'https://www.hornady.com/ammunition/rifle/6-5-creedmoor-140-gr-eld-match'),
  f('f-h147eldm', 'Hornady Match 147 gr ELD Match', 'Hornady', '81501', 'ELD Match', 147, 0.697, 0.351, 2695, 24,
    'https://www.hornady.com/ammunition/rifle/6.5-creedmoor-147-gr-eld-match'),
];
