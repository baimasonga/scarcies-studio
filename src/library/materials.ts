// Fabrics: what the cloth is, how it behaves, and a print to show for it.
// Weights and widths are typical ranges for guidance only; always check the
// actual bolt. `drapeId` picks the cloth-simulation preset (sim/solver.ts).

import { Material } from './types';

export const MATERIALS: Material[] = [
  {
    id: 'ankara', name: 'Ankara (African wax print)', aka: ['wax print', 'wax hollandais', 'kitambaa', 'pagne'], region: 'West Africa',
    fibre: '100% cotton', construction: 'Plain weave, resin-resist printed both sides', weightGsm: [110, 140], widthCm: [112, 120],
    drapeId: 'ankara', printId: 'wax-rings', uses: ['Ankara gowns', 'iro and buba', 'kaba and slit', 'shirts', 'kaftans'],
    care: 'Cold wash inside out, dry in shade; colour is the same on both faces.', tags: ['ankara', 'wax', 'cotton', 'print', 'nigeria', 'ghana'],
    note: 'Sold by the "piece" (often 6 yards). Fairly crisp; holds gathers and pleats well.',
  },
  {
    id: 'kitenge', name: 'Kitenge / chitenge', aka: ['chitenge', 'kanga cotton', 'liputa'], region: 'East Africa',
    fibre: 'Cotton', construction: 'Plain weave, roller or screen printed', weightGsm: [100, 130], widthCm: [110, 115],
    drapeId: 'soft-cotton', printId: 'kitenge-bands', uses: ['wrappers', 'dresses', 'shirts'],
    care: 'Cold wash; may bleed on first wash.', tags: ['kitenge', 'chitenge', 'cotton', 'print', 'kenya', 'tanzania', 'zambia', 'congo'],
    note: 'Often printed with a border; plan the border at the hem.',
  },
  {
    id: 'kente', name: 'Kente (strip-woven)', aka: ['nwentoma', 'Ewe cloth'], region: 'West Africa',
    fibre: 'Cotton, rayon or silk', construction: 'Narrow strips (about 10 cm) hand-woven, then sewn edge to edge', weightGsm: [250, 400], widthCm: [9, 11],
    drapeId: 'handwoven-strip', printId: 'strip-weave', uses: ['ceremonial wraps', 'stoles', 'agbada accents', 'wedding outfits'],
    care: 'Dry clean or gentle hand wash; do not wring.', tags: ['kente', 'woven', 'strip', 'ghana', 'togo', 'ceremonial'],
    note: 'Width given is one strip. Cut so strip seams run with the grainline and match blocks across seams.',
  },
  {
    id: 'aso-oke', name: 'Aso-oke', aka: ['aso oke', 'sanyan', 'alaari', 'etu'], region: 'West Africa',
    fibre: 'Cotton, silk or lurex', construction: 'Strip-woven on a narrow loom, often with metallic threads', weightGsm: [200, 350], widthCm: [10, 15],
    drapeId: 'handwoven-strip', printId: 'asooke-stripe', uses: ['gele', 'fila', 'iro', 'agbada', 'wedding outfits'],
    care: 'Dry clean. Store flat or rolled.', tags: ['aso-oke', 'yoruba', 'nigeria', 'wedding', 'gele', 'woven', 'metallic'],
    note: 'Stiff: gele holds its shape. Sold as joined strips (a "piece" or "bundle").',
  },
  {
    id: 'adire', name: 'Adire', aka: ['adire eleko', 'adire oniko', 'adire alabere'], region: 'West Africa',
    fibre: 'Cotton (sometimes damask or silk)', construction: 'Resist-dyed in indigo: starch paste, tying or stitching', weightGsm: [90, 140], widthCm: [100, 115],
    drapeId: 'soft-cotton', printId: 'adire-eleko', uses: ['buba', 'shirts', 'wrappers', 'dresses'],
    care: 'Cold hand wash alone; indigo can rub off at first.', tags: ['adire', 'indigo', 'yoruba', 'nigeria', 'abeokuta', 'resist', 'tie-dye'],
    note: 'Hand-dyed: no two pieces match exactly, so plan motif placement on the actual cloth.',
  },
  {
    id: 'gara', name: 'Gara (Sierra Leone tie-dye)', aka: ['gara cloth', 'kola dye'], region: 'West Africa',
    fibre: 'Cotton or damask', construction: 'Tie-dye, pleat-dye and batik with indigo, kola or synthetic dyes', weightGsm: [90, 160], widthCm: [100, 120],
    drapeId: 'soft-cotton', printId: 'gara-pleat', uses: ['dresses', 'shirts', 'ronko', 'wrappers'],
    care: 'Cold wash; wash separately at first.', tags: ['gara', 'sierra leone', 'makeni', 'freetown', 'tie-dye', 'kola', 'indigo'],
    note: 'Made by dyers in Makeni, Freetown and across Sierra Leone; damask gara has a woven sheen.',
  },
  {
    id: 'country-cloth', name: 'Country cloth', aka: ['kpokpo', 'ronko cloth'], region: 'West Africa',
    fibre: 'Handspun cotton', construction: 'Narrow strips woven on a horizontal loom and sewn together', weightGsm: [300, 450], widthCm: [10, 18],
    drapeId: 'mudcloth', printId: 'country-cloth', uses: ['ronko (smock)', 'gowns', 'chiefs\' gowns', 'bags'],
    care: 'Hand wash gently or dry clean; shrinks if washed hot.', tags: ['country cloth', 'sierra leone', 'liberia', 'mende', 'temne', 'handwoven', 'ronko'],
    note: 'Thick and warm. Width given is one strip.',
  },
  {
    id: 'bogolan', name: 'Bogolan (mud cloth)', aka: ['bògòlanfini', 'mudcloth'], region: 'West Africa',
    fibre: 'Handwoven cotton', construction: 'Strip-woven, dyed with leaves and painted with fermented mud', weightGsm: [300, 450], widthCm: [90, 110],
    drapeId: 'mudcloth', printId: 'bogolan-bands', uses: ['jackets', 'skirts', 'trousers', 'accent panels'],
    care: 'Cold hand wash or dry clean; mud dye fades with harsh washing.', tags: ['bogolan', 'mud cloth', 'mali', 'bamana', 'handwoven', 'earth'],
    note: 'Heavy and textured. Great for structured jackets and accents.',
  },
  {
    id: 'shweshwe', name: 'Shweshwe', aka: ['isishweshwe', 'German print', 'sejeremane'], region: 'Southern Africa',
    fibre: '100% cotton', construction: 'Plain weave, discharge (acid) printed, starched', weightGsm: [130, 160], widthCm: [90, 92],
    drapeId: 'shweshwe', printId: 'shweshwe-floret', uses: ['dresses', 'skirts', 'traditional wear'],
    care: 'Wash before cutting: the starch washes out and it shrinks a little.', tags: ['shweshwe', 'south africa', 'lesotho', 'cotton', 'print', 'indigo'],
    note: 'Narrow bolts (about 90 cm): check the lay plan width.',
  },
  {
    id: 'bazin', name: 'Bazin riche', aka: ['bazin', 'damask', 'shadda', 'getzner style'], region: 'West Africa',
    fibre: 'Cotton damask', construction: 'Jacquard damask, dyed then beaten and polished for shine', weightGsm: [180, 260], widthCm: [150, 160],
    drapeId: 'bazin', printId: 'bazin-damask', uses: ['grand boubou', 'agbada', 'kaftans', 'senator'],
    care: 'Dry clean or gentle hand wash; iron on the reverse to keep the shine.', tags: ['bazin', 'damask', 'mali', 'senegal', 'guinea', 'boubou', 'shine'],
    note: 'Stiff and lustrous; heavy embroidery at the neck is typical.',
  },
  {
    id: 'brocade', name: 'Brocade (Guinea brocade)', aka: ['jacquard', 'Guinea brocade', 'atiku fabric'], region: 'Pan-African',
    fibre: 'Cotton, polyester or blends with metallic yarn', construction: 'Jacquard with supplementary floats', weightGsm: [180, 280], widthCm: [140, 150],
    drapeId: 'brocade', printId: 'brocade-ogee', uses: ['agbada', 'kaftans', 'senator', 'iro and buba', 'occasion wear'],
    care: 'Dry clean.', tags: ['brocade', 'jacquard', 'metallic', 'occasion'],
    note: 'Frays easily: neaten raw edges straight after cutting.',
  },
  {
    id: 'guipure', name: 'Cord lace (guipure)', aka: ['guipure lace', 'cord lace', 'cupion'], region: 'Pan-African',
    fibre: 'Polyester or cotton cord', construction: 'Motifs joined by bars, no net ground', weightGsm: [150, 260], widthCm: [125, 135],
    drapeId: 'guipure', printId: 'guipure-lace', uses: ['iro and buba', 'wedding gowns', 'kaba', 'agbada'],
    care: 'Dry clean or hand wash cold; dry flat.', tags: ['lace', 'guipure', 'cord', 'wedding', 'owambe'],
    note: 'Needs a lining; the lining colour shows through and changes the look. Cut around whole motifs at edges.',
  },
  {
    id: 'voile-lace', name: 'Voile (Swiss) lace', aka: ['Swiss lace', 'voile lace', 'eyelet'], region: 'Pan-African',
    fibre: 'Cotton voile', construction: 'Fine plain weave with machine embroidery and cut eyelets', weightGsm: [70, 110], widthCm: [125, 135],
    drapeId: 'voile-lace', printId: 'eyelet-lace', uses: ['buba', 'kaftans', 'senator', 'blouses'],
    care: 'Gentle wash; iron on the reverse.', tags: ['lace', 'voile', 'swiss', 'eyelet', 'cotton'],
    note: 'Soft and breathable; often lined only in the bodice.',
  },
  {
    id: 'george', name: 'George', aka: ['George wrapper', 'India George', 'madras'], region: 'West Africa',
    fibre: 'Silk, cotton or blends; sometimes embroidered or sequinned', construction: 'Woven checks or embroidered silk', weightGsm: [150, 250], widthCm: [110, 120],
    drapeId: 'linen', printId: 'madras-check', uses: ['wrappers', 'Igbo and Niger Delta outfits', 'shirts'],
    care: 'Dry clean (embroidered); hand wash (madras).', tags: ['george', 'madras', 'igbo', 'ijaw', 'niger delta', 'wrapper', 'check'],
    note: 'Heavy George wrappers are tied in two pieces; madras is lighter.',
  },
  {
    id: 'faso-dan-fani', name: 'Faso dan fani', aka: ['Faso cotton'], region: 'West Africa',
    fibre: 'Handspun cotton', construction: 'Handwoven narrow strips', weightGsm: [220, 320], widthCm: [15, 25],
    drapeId: 'mudcloth', printId: 'faso-stripe', uses: ['shirts', 'dresses', 'tunics'],
    care: 'Hand wash cold.', tags: ['faso dan fani', 'burkina faso', 'handwoven', 'stripe'],
    note: 'Bold stripes; match stripes at the centre front.',
  },
  {
    id: 'kuba', name: 'Kuba raffia cloth', aka: ['Kuba cloth', 'raffia velvet'], region: 'Central Africa',
    fibre: 'Raffia palm fibre', construction: 'Woven raffia, embroidered and cut-pile', weightGsm: [250, 400], widthCm: [50, 70],
    drapeId: 'raffia', printId: 'raffia-maze', uses: ['accent panels', 'bags', 'trims'],
    care: 'Do not wash; brush clean.', tags: ['kuba', 'raffia', 'congo', 'woven'],
    note: 'Small, stiff panels: best used as appliqué or trims.',
  },
  {
    id: 'toghu', name: 'Toghu (embroidered velvet)', aka: ['atoghu', 'Bamenda velvet'], region: 'Central Africa',
    fibre: 'Velvet with satin-stitch embroidery', construction: 'Black velvet ground hand or machine embroidered', weightGsm: [280, 380], widthCm: [110, 140],
    drapeId: 'velvet', printId: 'toghu', uses: ['gowns', 'jackets', 'caps', 'ceremonial wear'],
    care: 'Dry clean only.', tags: ['toghu', 'cameroon', 'bamenda', 'velvet', 'embroidery'],
    note: 'Pile has a direction: cut every piece the same way up.',
  },
  {
    id: 'habesha', name: 'Habesha cotton (with tibeb)', aka: ['shemma', 'netela', 'habesha kemis cloth'], region: 'East Africa',
    fibre: 'Handspun cotton', construction: 'Fine handwoven gauze with woven border (tibeb)', weightGsm: [60, 110], widthCm: [100, 130],
    drapeId: 'gauze', printId: 'tibeb-border', uses: ['habesha kemis', 'netela shawls', 'dresses'],
    care: 'Hand wash cold; dry flat.', tags: ['habesha', 'tibeb', 'ethiopia', 'eritrea', 'cotton', 'gauze'],
    note: 'Place the tibeb along hems, cuffs and the front panel.',
  },
  {
    id: 'linen', name: 'Linen', aka: ['flax'], region: 'Pan-African',
    fibre: 'Flax', construction: 'Plain weave', weightGsm: [140, 200], widthCm: [140, 150],
    drapeId: 'linen', printId: 'adire-alabere', uses: ['kaftans', 'shirts', 'senator'],
    care: 'Machine wash; creases easily.', tags: ['linen', 'plain', 'cool'],
    note: 'Cool and breathable for hot weather.',
  },
  {
    id: 'chiffon', name: 'Chiffon', aka: ['georgette'], region: 'Pan-African',
    fibre: 'Polyester or silk', construction: 'Sheer plain weave with twisted yarns', weightGsm: [40, 70], widthCm: [140, 150],
    drapeId: 'chiffon', printId: 'wax-leaves', uses: ['sleeves', 'overlays', 'gele alternatives', 'linings'],
    care: 'Hand wash cold.', tags: ['chiffon', 'sheer', 'light'],
    note: 'Slippery: cut single layer on tissue paper.',
  },
];

export const materialById = (id: string) => MATERIALS.find((m) => m.id === id);
