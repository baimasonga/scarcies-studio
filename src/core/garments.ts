// The garment blocks the studio can draft. Each project names one (its
// template's garment); everything garment-specific goes through this table.

import { GarmentDef, GarmentType } from './garment';
import { DEFAULT_KAFTAN, KAFTAN_DRAFT_VERSION, KAFTAN_PARAM_INFO, KaftanParams, autoArmholeDepth, draftKaftan } from './kaftan';
import { IRO_BUBA } from './iroBuba';
import { SHIRT } from './shirt';
import { AGBADA } from './agbada';
import { SOKOTO } from './sokoto';
import { PARTS } from './parts';
import { reshapeHandles, warpZone } from './tools';

export const KAFTAN: GarmentDef = {
  id: 'kaftan',
  name: 'Kaftan',
  draftVersion: KAFTAN_DRAFT_VERSION,
  defaults: DEFAULT_KAFTAN,
  params: KAFTAN_PARAM_INFO,
  shortLabels: {
    length: 'Length',
    chestEase: 'Chest ease',
    hemFlare: 'Hem flare',
    sleeveLength: 'Sleeve length',
    cuffWidth: 'Cuff',
    neckWidth: 'Neck width',
    frontNeckDepth: 'Front neck',
    backNeckDepth: 'Back neck',
    sideSlit: 'Side slit',
    shoulderSlope: 'Shoulder slope',
    armholeDepth: 'Armhole',
  },
  draft: (m, p) => draftKaftan(m, { ...DEFAULT_KAFTAN, ...p }),
  handles: reshapeHandles,
  warpZone,
  autoValues: (m, p) => ({ armholeDepth: autoArmholeDepth(m, { ...DEFAULT_KAFTAN, ...p } as KaftanParams) }),
};

export const GARMENTS: Record<GarmentType, GarmentDef> = { kaftan: KAFTAN, 'iro-buba': IRO_BUBA, shirt: SHIRT, agbada: AGBADA, sokoto: SOKOTO, parts: PARTS };

export const garmentDef = (id: string | undefined): GarmentDef => GARMENTS[id as GarmentType] ?? KAFTAN;
