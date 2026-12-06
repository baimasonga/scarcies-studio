// The garment parts library: West African garments broken into the parts a
// tailor cuts and sews, and the outfits put together from them. Snapping a
// part onto a "Garment from parts" (parts.ts) sets that part's style and the
// lengths it is usually cut at; everything stays editable afterwards with
// the canvas tools. Outfits are recipes: a set of parts plus the garments
// worn with them (sokoto trousers under a senator, for example).
//
// Headwear is drafted too: the gele is a hemmed length of stiff cloth sized
// for the tie, the fila a cap drafted from the head measurement. Shawls
// (ipele, iborun) are plain lengths of cloth and are noted with the outfits.

import { GarmentParams, GarmentType } from './garment';
import { DEFAULT_PARTS } from './parts';

export type PartCategory = 'body' | 'length' | 'neckline' | 'collar' | 'opening' | 'sleeve' | 'cuff' | 'skirt' | 'peplum' | 'ruffle' | 'hem' | 'yoke' | 'panel' | 'pocket' | 'headwear';

export const PART_CATEGORIES: { id: PartCategory; name: string; hint: string }[] = [
  { id: 'body', name: 'Body', hint: 'Start here: the front and back the other parts are sewn to' },
  { id: 'length', name: 'Length', hint: 'How long the top or tunic is' },
  { id: 'neckline', name: 'Neckline', hint: 'The shape cut at the neck' },
  { id: 'collar', name: 'Collar', hint: 'A stand sewn round the neckline' },
  { id: 'opening', name: 'Front opening', hint: 'How the head goes through: placket or none' },
  { id: 'sleeve', name: 'Sleeves', hint: 'Sleeve length and shape' },
  { id: 'cuff', name: 'Sleeve finish', hint: 'Hemmed or a buttoned cuff band' },
  { id: 'skirt', name: 'Skirt or wrapper', hint: 'Sewn on at the waist for a dress, or a wrapper tied over' },
  { id: 'peplum', name: 'Peplum', hint: 'A short flared or gathered skirt sewn to a top at the waist' },
  { id: 'ruffle', name: 'Ruffles', hint: 'A gathered strip sewn to the hem or the sleeve ends' },
  { id: 'hem', name: 'Hem and slits', hint: 'Straight, curved or high-low; slits; flare' },
  { id: 'yoke', name: 'Yoke', hint: 'A shaped panel across the shoulders, often in contrast or embroidered' },
  { id: 'panel', name: 'Embroidery panel', hint: 'Where the embroidery goes, marked on the pattern' },
  { id: 'pocket', name: 'Pockets', hint: 'Patch pockets, marked and cut' },
  { id: 'headwear', name: 'Headwear', hint: 'Gele head tie or fila cap, cut from the same cloth or a contrast' },
];

export interface GarmentPart {
  id: string;
  category: PartCategory;
  name: string;
  /** what the part is and how it is sewn */
  note: string;
  /** garments it is seen in */
  seenIn: string[];
  /** style and lengths it sets on the garment */
  sets: GarmentParams;
}

const part = (id: string, category: PartCategory, name: string, sets: GarmentParams, note: string, seenIn: string[] = []): GarmentPart => ({ id, category, name, sets, note, seenIn });

export const GARMENT_PARTS: GarmentPart[] = [
  // body
  part('body-drop', 'body', 'Drop-shoulder body', { body: 1, chestEase: 180, shoulderSlope: 30 }, 'Straight front and back with the shoulder line running past the shoulder and a straight armhole. The cut of the kaftan, dashiki, buba and boubou: easy to sew, loose and cool.', ['Kaftan', 'Dashiki', 'Buba', 'Boubou']),
  part('body-fitted', 'body', 'Fitted bodice', { body: 2, princess: 0, chestEase: 90, waistEase: 70, hipEase: 100, shoulderSlope: 45 }, 'Shaped through the side seams from chest to waist and hip, with a curved armhole for a set-in sleeve. The base of the kaba top, the senator and fitted gowns. Add darts with the Dart tool for a closer fit.', ['Kaba', 'Senator', 'Mermaid gown']),
  part('body-princess', 'body', 'Princess-line bodice', { body: 2, princess: 1, chestEase: 80, waistEase: 60, hipEase: 90, shoulderSlope: 45 }, 'The fitted bodice cut into a centre panel and a side panel each side, the seam running from the armhole over the bust point down to the hem. The panels shape the cloth over the bust and in at the waist without darts, and each can be a different cloth. Take the bust measurements (shoulder to bust point, bust span, under bust) for the closest fit.', ['Kaba', 'Mermaid gown', 'Aso-ebi gowns']),
  part('body-princess-shoulder', 'body', 'Princess-line bodice (from the shoulder)', { body: 2, princess: 2, chestEase: 80, waistEase: 60, hipEase: 90, shoulderSlope: 45 }, 'The same panels with the seam starting at the middle of the shoulder: a longer line, good for corded or piped seams and for colour blocking.', ['Kaba', 'Gowns']),
  part('body-robe', 'body', 'Wide robe body', { body: 1, chestEase: 950, armholeDepth: 380, shoulderSlope: 20, sleeve: 0, hemFlare: 60, sideSlit: 0 }, 'A very wide front and back, folded at the shoulder and sewn only part way down the sides so the arm openings are long slots. The cut of the grand boubou and babban riga; for the agbada with its folded side panels, use the Agbada template.', ['Grand boubou', 'Babban riga', 'Women\'s boubou']),
  part('body-none', 'body', 'No top', { body: 0 }, 'Leave out the top to cut a skirt or a wrapper on its own.', ['Skirt', 'Wrapper']),
  // length
  part('len-crop', 'length', 'Cropped (waist)', { length: 480, sideSlit: 0 }, 'Ends near the waist: kaba tops and blouses worn over a wrapper.', ['Kaba top']),
  part('len-hip', 'length', 'Hip length', { length: 750, sideSlit: 120 }, 'Ends at the hip: buba, dashiki and shirts.', ['Buba', 'Dashiki']),
  part('len-knee', 'length', 'Knee length', { length: 1050, sideSlit: 220 }, 'Ends at or just above the knee: the senator tunic.', ['Senator']),
  part('len-ankle', 'length', 'Ankle length', { length: 1350, sideSlit: 280 }, 'Ends at the ankle: kaftans and gowns.', ['Kaftan', 'Boubou']),
  // neckline
  part('neck-round', 'neckline', 'Round neck', { neckline: 0, neckWidth: 190, frontNeckDepth: 100, backNeckDepth: 25 }, 'A plain round neck, faced or bound. The everyday buba and kaftan neck.', ['Buba', 'Kaftan', 'Senator']),
  part('neck-boat', 'neckline', 'Boat neck', { neckline: 0, neckWidth: 270, frontNeckDepth: 45, backNeckDepth: 30 }, 'Wide and shallow, from shoulder to shoulder. Common on women\'s buba and boubou.', ['Iro and buba', 'Boubou']),
  part('neck-scoop', 'neckline', 'Scoop neck', { neckline: 0, neckWidth: 230, frontNeckDepth: 170, backNeckDepth: 40 }, 'A wider, deeper round neck.', ['Kaba', 'Gowns']),
  part('neck-v', 'neckline', 'V-neck', { neckline: 1, neckWidth: 200, frontNeckDepth: 160, backNeckDepth: 25 }, 'Straight lines to a point at centre front. The dashiki neck, usually edged with an embroidered panel.', ['Dashiki', 'Kaftan']),
  part('neck-deepv', 'neckline', 'Deep V', { neckline: 1, neckWidth: 220, frontNeckDepth: 250, backNeckDepth: 30 }, 'A plunging V for gowns and boubou.', ['Boubou', 'Gowns']),
  part('neck-square', 'neckline', 'Square neck', { neckline: 2, neckWidth: 220, frontNeckDepth: 120, backNeckDepth: 30 }, 'Straight across the front with square corners.', ['Kaba', 'Gowns']),
  part('neck-sweetheart', 'neckline', 'Sweetheart', { neckline: 3, neckWidth: 230, frontNeckDepth: 150, backNeckDepth: 40 }, 'Two curves meeting in a dip at centre front, the classic kaba neckline.', ['Kaba and slit', 'Mermaid gown']),
  part('neck-keyhole', 'neckline', 'Keyhole', { neckline: 4, neckWidth: 190, frontNeckDepth: 90, placket: 0 }, 'A round neck with a slit below it, faced and closed with a loop and button.', ['Kaftan', 'Kaftan dress']),
  // collar
  part('collar-none', 'collar', 'No collar', { collar: 0 }, 'The neckline is faced or bound.', ['Buba', 'Dashiki']),
  part('collar-mandarin', 'collar', 'Mandarin collar', { collar: 1, collarHeight: 35 }, 'A short stand round the neck, cut in two (outer and inner) and sewn to the neckline. The senator and shirt collar.', ['Senator', 'Kaftan', 'Shirt']),
  part('collar-high', 'collar', 'High stand collar', { collar: 1, collarHeight: 55 }, 'A taller stand for a formal kaftan.', ['Kaftan']),
  part('collar-shawl', 'collar', 'Shawl collar', { collar: 2, collarHeight: 95, neckline: 1, neckWidth: 210, frontNeckDepth: 240, placket: 0 }, 'A wide band sewn round a V neck, widest at the back and narrowing to the V where its ends lap. Its outer edge is cut longer so it rolls over and lies on the chest. Seen on smoking-style kaftans, agbada inner tunics and wrap dresses.', ['Kaftan', 'Senator', 'Wrap dress']),
  // opening
  part('open-none', 'opening', 'No opening', { placket: 0 }, 'Pulled over the head: the neckline must be wide enough (check the neck opening in Finished sizes).', ['Dashiki', 'Buba']),
  part('open-placket', 'opening', 'Kaftan front placket', { placket: 1, placketLength: 260, placketWidth: 30, buttons: 5 }, 'A slash at centre front finished with two placket strips folded in half, buttoned. Lets a closer neck or a collar go over the head.', ['Kaftan', 'Senator']),
  part('open-short', 'opening', 'Short placket', { placket: 1, placketLength: 160, placketWidth: 25, buttons: 3 }, 'A shorter buttoned opening.', ['Shirt', 'Kaftan']),
  // sleeves
  part('sl-none', 'sleeve', 'Sleeveless', { sleeve: 0 }, 'The armhole is faced or bound.', ['Gowns', 'Smock', 'Boubou']),
  part('sl-cap', 'sleeve', 'Cap sleeve', { sleeve: 1, sleeveLength: 130, cuffWidth: 400 }, 'Just covers the shoulder.', ['Kaba', 'Gowns']),
  part('sl-short', 'sleeve', 'Short sleeve', { sleeve: 1, sleeveLength: 250, cuffWidth: 420 }, 'Above the elbow, loose.', ['Dashiki', 'Smock']),
  part('sl-elbow', 'sleeve', 'Elbow sleeve', { sleeve: 1, sleeveLength: 340, cuffWidth: 360 }, 'To the elbow: the women\'s buba sleeve.', ['Iro and buba']),
  part('sl-34', 'sleeve', 'Three-quarter sleeve', { sleeve: 1, sleeveLength: 460, cuffWidth: 320 }, 'Below the elbow.', ['Kaftan dress', 'Kaba']),
  part('sl-long', 'sleeve', 'Long sleeve', { sleeve: 1, sleeveLength: 600, cuffWidth: 290 }, 'To the wrist.', ['Buba', 'Kaftan', 'Senator']),
  part('sl-bell', 'sleeve', 'Bell sleeve', { sleeve: 1, sleeveLength: 480, cuffWidth: 820, cuff: 0 }, 'Narrow at the top, very wide at the hem.', ['Boubou', 'Kaftan dress']),
  part('sl-puff', 'sleeve', 'Puff sleeve', { sleeve: 2, sleeveLength: 230, cuffWidth: 340, sleeveGather: 150 }, 'The head is cut wider and gathered into the armhole so it stands up. Very common on kaba tops.', ['Kaba', 'Gowns']),
  part('sl-bishop', 'sleeve', 'Bishop sleeve', { sleeve: 2, sleeveLength: 600, cuffWidth: 440, sleeveGather: 60, cuff: 1, bandWidth: 220 }, 'Full sleeve gathered into a cuff band at the wrist.', ['Kaba', 'Blouses']),
  // cuff
  part('cuff-hem', 'cuff', 'Hemmed', { cuff: 0 }, 'The sleeve end is turned up and stitched.', ['Buba', 'Kaftan']),
  part('cuff-band', 'cuff', 'Cuff band', { cuff: 1, bandWidth: 260, cuffDepth: 50 }, 'A buttoned band at the wrist; any extra sleeve width is pleated or gathered into it.', ['Senator', 'Shirt']),
  // skirt
  part('sk-none', 'skirt', 'No skirt', { skirt: 0 }, 'The top ends at its own hem.', []),
  part('sk-slit', 'skirt', 'Slit (straight skirt)', { skirt: 1, skirtLength: 1000, skirtFlare: 25, skirtSlit: 260 }, 'A long fitted skirt with slits to walk in, sewn on at the waist. The "slit" of kaba and slit.', ['Kaba and slit']),
  part('sk-aline', 'skirt', 'A-line skirt', { skirt: 1, skirtLength: 900, skirtFlare: 220, skirtSlit: 0 }, 'Fitted at the waist, widening to the hem.', ['Ankara dress']),
  part('sk-gathered', 'skirt', 'Gathered skirt', { skirt: 2, skirtLength: 700, skirtGather: 600, skirtFlare: 40 }, 'Cut much wider than the waist and gathered onto the bodice.', ['Ankara dress', 'Children\'s dress']),
  part('sk-mermaid', 'skirt', 'Mermaid skirt', { skirt: 3, skirtLength: 1050, skirtFlare: 380, flareFrom: 560 }, 'Close over the hips to the knee, then flaring out. The aso-ebi party gown skirt.', ['Mermaid gown', 'Aso-ebi']),
  part('sk-wrapper', 'skirt', 'Wrapper (iro, pagne)', { skirt: 4, wrapperWidth: 1800, wrapperLength: 1000 }, 'One length of cloth hemmed all round and tied at the waist, not sewn on.', ['Iro and buba', 'Boubou', 'Kaba and slit']),
  // peplum
  part('pep-none', 'peplum', 'No peplum', { peplum: 0 }, 'The top ends at its own hem.', []),
  part('pep-flared', 'peplum', 'Flared peplum', { peplum: 1, peplumLength: 200, peplumFlare: 160 }, 'A short skirt cut as part of a ring and sewn to the top at the waist, so it flares without gathers. The classic kaba peplum, worn over a slit or a wrapper.', ['Kaba', 'Peplum top']),
  part('pep-circle', 'peplum', 'Full (circular) peplum', { peplum: 1, peplumLength: 220, peplumFlare: 345 }, 'Cut as a full circle, so it falls in deep waves round the hips.', ['Kaba', 'Party tops']),
  part('pep-gathered', 'peplum', 'Gathered peplum', { peplum: 2, peplumLength: 180, peplumGather: 300, peplumFlare: 40 }, 'A straight strip cut wider than the waist and gathered onto it.', ['Kaba', 'Blouses']),
  // ruffles
  part('ru-none', 'ruffle', 'No ruffles', { ruffle: 0 }, '', []),
  part('ru-hem', 'ruffle', 'Hem ruffle', { ruffle: 1, ruffleDepth: 150, ruffleFullness: 80 }, 'A strip gathered onto the lowest hem: the skirt, the peplum or the top. Its side seams close any slits.', ['Gowns', 'Kaba', 'Children\'s dress']),
  part('ru-flounce', 'ruffle', 'Deep flounce', { ruffle: 1, ruffleDepth: 300, ruffleFullness: 100 }, 'A deep, very full ruffle at the hem of a gown, often on a mermaid skirt.', ['Mermaid gown', 'Aso-ebi']),
  part('ru-sleeve', 'ruffle', 'Sleeve ruffles', { ruffle: 2, sleeveRuffleDepth: 80, ruffleFullness: 80, cuff: 0 }, 'A gathered frill at each sleeve end, sewn on instead of a hem.', ['Kaba', 'Blouses']),
  part('ru-both', 'ruffle', 'Hem and sleeve ruffles', { ruffle: 3, ruffleDepth: 120, sleeveRuffleDepth: 80, ruffleFullness: 80, cuff: 0 }, 'Both.', ['Kaba', 'Children\'s dress']),
  // hem
  part('hem-straight', 'hem', 'Straight hem', { hemCurveFront: 0, hemCurveBack: 0 }, 'Level all round.', ['Kaftan', 'Buba']),
  part('hem-curved', 'hem', 'Curved hem', { hemCurveFront: 60, hemCurveBack: 60 }, 'Longer at centre front and back than at the sides, like a shirt tail.', ['Shirt', 'Dashiki']),
  part('hem-highlow', 'hem', 'High-low hem', { hemCurveFront: 0, hemCurveBack: 180 }, 'The back falls longer than the front.', ['Tunics', 'Senator']),
  part('hem-slits', 'hem', 'Side slits', { sideSlit: 250 }, 'The side seams stop short of the hem so it moves.', ['Kaftan', 'Senator']),
  part('hem-closed', 'hem', 'Closed sides', { sideSlit: 0 }, 'Side seams sewn to the hem.', ['Gowns']),
  part('hem-flared', 'hem', 'Flared hem', { hemFlare: 220 }, 'Each side seam swings out toward the hem: the smock\'s full skirt.', ['Fugu smock', 'Ronko']),
  // yoke
  part('yoke-none', 'yoke', 'No yoke', { yoke: 0 }, '', []),
  part('yoke-front', 'yoke', 'Applied front yoke', { yoke: 1, yokeDepth: 210 }, 'Cut to the neckline and shoulders and stitched flat onto the front, in a contrast cloth or embroidered before it is applied.', ['Dashiki', 'Senator', 'Kaftan']),
  // panel
  part('panel-none', 'panel', 'No panel', { panel: 0 }, '', []),
  part('panel-neck', 'panel', 'Neck panel', { panel: 1 }, 'A band of embroidery round the front neck: the dashiki and kaftan signature. Place a design from Library → Embroidery.', ['Dashiki', 'Kaftan', 'Boubou']),
  part('panel-bib', 'panel', 'Front bib', { panel: 2 }, 'A long panel down the centre front, embroidered or in braid. Seen on the agbada, babban riga and senator.', ['Agbada', 'Babban riga', 'Senator']),
  part('panel-hem', 'panel', 'Hem band', { panel: 3 }, 'A band of embroidery or braid just above the hem.', ['Boubou', 'Kaftan dress']),
  // pockets
  part('pk-none', 'pocket', 'No pockets', { pockets: 0 }, '', []),
  part('pk-chest', 'pocket', 'Chest pocket', { pockets: 1, pocketWidth: 140, pocketDepth: 160 }, 'A patch pocket on the left chest.', ['Senator', 'Agbada', 'Ronko']),
  part('pk-hip', 'pocket', 'Hip pockets', { pockets: 2, pocketWidth: 160, pocketDepth: 180 }, 'Two patch pockets at the hip.', ['Smock', 'Dresses']),
  part('pk-both', 'pocket', 'Chest and hip pockets', { pockets: 3, pocketWidth: 150, pocketDepth: 170 }, 'All three.', ['Ronko', 'Work smock']),
  // headwear
  part('hw-none', 'headwear', 'No headwear', { headwear: 0 }, '', []),
  part('hw-gele', 'headwear', 'Gele (head tie)', { headwear: 1, geleLength: 1900, geleWidth: 460 }, 'A length of stiff cloth (aso-oke, sego or damask) hemmed all round, tied and pleated round the head. Cut, not sewn into shape.', ['Iro and buba', 'Aso-ebi', 'Kaba and slit']),
  part('hw-gele-large', 'headwear', 'Large gele (party)', { headwear: 1, geleLength: 2300, geleWidth: 560 }, 'A longer, wider gele for the tall, fanned ties worn at celebrations.', ['Aso-ebi', 'Weddings']),
  part('hw-fila', 'headwear', 'Fila: round cap (kufi)', { headwear: 2, filaHeight: 100, filaEase: 15 }, 'A band sewn into a ring and closed by a round crown, interfaced and lined. Drafted from the head measurement.', ['Kaftan', 'Buba and sokoto', 'Grand boubou']),
  part('hw-abeti', 'headwear', 'Fila: abeti aja (dog-ear)', { headwear: 4, filaHeight: 170, filaEase: 15 }, 'Two side panels sewn at centre front, centre back and along a ridge over the top, so the cap rises to a peak; an ear flap on each side is worn turned up, like a dog\'s ears, and can be turned down in the cold. Interfaced and lined. Drafted from the head measurement: a starting draft, check it on the head.', ['Agbada', 'Buba and sokoto', 'Senator']),
  part('hw-gobi', 'headwear', 'Fila: gobi', { headwear: 3, filaHeight: 280, filaEase: 15 }, 'A tall tube closed flat across the top, worn folded over to one side or the front. The Yoruba gobi cap.', ['Agbada', 'Buba and sokoto']),
];

export interface Outfit {
  id: string;
  name: string;
  who: 'men' | 'women' | 'all';
  /** where it is worn */
  region: string;
  /** what it is, as a tailor would explain it */
  note: string;
  /** the parts it is made of, in order (later parts win where they set the same thing) */
  parts: string[];
  /** lengths and ease for this outfit, over the parts */
  extra?: GarmentParams;
  /** garments worn with it, added to the ensemble */
  wearWith?: GarmentType[];
  /** worn with it but not drafted */
  accessories?: string;
}

export const OUTFITS: Outfit[] = [
  {
    id: 'kaftan-placket',
    name: 'Kaftan with placket',
    who: 'men',
    region: 'Across West Africa',
    note: 'Ankle-length drop-shoulder tunic with long sleeves, side slits and a buttoned front placket, embroidered round the neck.',
    parts: ['body-drop', 'len-ankle', 'neck-round', 'collar-none', 'open-placket', 'sl-long', 'cuff-hem', 'hem-straight', 'hem-slits', 'panel-neck', 'hw-fila'],
    extra: { chestEase: 200, cuffWidth: 320, neckWidth: 180, frontNeckDepth: 80 },
    wearWith: ['sokoto'],
    accessories: 'Fila cap (drafted with it)',
  },
  {
    id: 'senator',
    name: 'Senator',
    who: 'men',
    region: 'Nigeria',
    note: 'A tailored knee-length tunic with a mandarin collar, buttoned placket, long sleeves with cuffs and a chest pocket, over matching trousers.',
    parts: ['body-fitted', 'len-knee', 'neck-round', 'collar-mandarin', 'open-placket', 'sl-long', 'cuff-band', 'hem-straight', 'hem-slits', 'pk-chest'],
    extra: { chestEase: 140, waistEase: 160, hipEase: 140, neckWidth: 170, frontNeckDepth: 70 },
    wearWith: ['sokoto'],
  },
  {
    id: 'dashiki',
    name: 'Dashiki',
    who: 'all',
    region: 'Yoruba and Hausa (danshiki), worn across West Africa',
    note: 'A loose pull-over shirt to the hip with a V-neck framed by an embroidered panel, short sleeves and a curved hem with side slits.',
    parts: ['body-drop', 'len-hip', 'neck-v', 'collar-none', 'open-none', 'sl-short', 'cuff-hem', 'hem-curved', 'panel-neck'],
    extra: { chestEase: 240, sideSlit: 120 },
  },
  {
    id: 'buba-sokoto',
    name: 'Buba and sokoto',
    who: 'men',
    region: 'Yoruba, Nigeria',
    note: 'A loose hip-length buba with a round neck and long sleeves, over drawstring sokoto trousers. Add an agbada over it for the full three-piece.',
    parts: ['body-drop', 'len-hip', 'neck-round', 'collar-none', 'open-none', 'sl-long', 'cuff-hem', 'hem-straight', 'hw-gobi'],
    extra: { chestEase: 180, length: 800, cuffWidth: 300 },
    wearWith: ['sokoto'],
    accessories: 'Gobi cap (drafted with it); an agbada over it for occasions',
  },
  {
    id: 'grand-boubou',
    name: 'Grand boubou',
    who: 'men',
    region: 'Senegal, Mali, Guinea (babban riga in Hausa)',
    note: 'A very wide robe to the ankle, open at the arms, with an embroidered bib down the front and a chest pocket, worn over a tunic and trousers.',
    parts: ['body-robe', 'len-ankle', 'neck-round', 'collar-none', 'sl-none', 'hem-straight', 'hem-closed', 'panel-bib', 'pk-chest', 'hw-fila'],
    extra: { neckWidth: 200, frontNeckDepth: 110 },
    wearWith: ['sokoto'],
    accessories: 'Fila cap (drafted with it)',
  },
  {
    id: 'fugu',
    name: 'Fugu smock (batakari)',
    who: 'men',
    region: 'Northern Ghana',
    note: 'A sleeveless smock of strip-woven cloth, flaring wide from the chest, with a round neck and pockets.',
    parts: ['body-drop', 'len-hip', 'neck-round', 'sl-none', 'hem-straight', 'hem-flared', 'pk-hip'],
    extra: { chestEase: 220, length: 760, sideSlit: 0, hemFlare: 260 },
  },
  {
    id: 'ronko',
    name: 'Ronko (country cloth gown)',
    who: 'men',
    region: 'Sierra Leone',
    note: 'A short-sleeved gown of country cloth flaring to the knee, with a chest pocket.',
    parts: ['body-drop', 'neck-round', 'sl-short', 'hem-flared', 'pk-chest'],
    extra: { chestEase: 220, length: 900, sideSlit: 0, hemFlare: 160 },
    wearWith: ['sokoto'],
  },
  {
    id: 'iro-buba',
    name: 'Iro and buba',
    who: 'women',
    region: 'Yoruba, Nigeria',
    note: 'A loose blouse with a boat neck and elbow sleeves over a wrapper tied at the waist.',
    parts: ['body-drop', 'len-hip', 'neck-boat', 'collar-none', 'open-none', 'sl-elbow', 'cuff-hem', 'hem-straight', 'sk-wrapper', 'hw-gele'],
    extra: { chestEase: 200, length: 650, sideSlit: 100 },
    accessories: 'Gele head tie (drafted with it) and ipele (shawl over the shoulder)',
  },
  {
    id: 'kaba-slit',
    name: 'Kaba and slit',
    who: 'women',
    region: 'Ghana and Togo',
    note: 'A fitted kaba top with a sweetheart neck and puff sleeves, sewn to a long slit skirt. A third piece of the same cloth is worn as a wrapper or head tie.',
    parts: ['body-fitted', 'neck-sweetheart', 'collar-none', 'open-none', 'sl-puff', 'cuff-hem', 'sk-slit'],
    extra: { chestEase: 70, waistEase: 50, hipEase: 80 },
    accessories: 'Matching head tie or extra wrapper',
  },
  {
    id: 'boubou-women',
    name: 'Boubou gown',
    who: 'women',
    region: 'Senegal, Mali, Nigeria (bubu)',
    note: 'A wide flowing gown to the ankle with a V-neck, embroidered neck and bell sleeves.',
    parts: ['body-drop', 'len-ankle', 'neck-v', 'collar-none', 'sl-bell', 'hem-straight', 'hem-closed', 'panel-neck'],
    extra: { chestEase: 700, armholeDepth: 320, hemFlare: 80 },
    accessories: 'Head tie; often a matching wrapper underneath',
  },
  {
    id: 'mermaid-gown',
    name: 'Mermaid gown (aso-ebi)',
    who: 'women',
    region: 'Nigeria and Ghana, for celebrations',
    note: 'A fitted bodice with a sweetheart neck and cap sleeves on a mermaid skirt, zipped at the back.',
    parts: ['body-fitted', 'neck-sweetheart', 'collar-none', 'open-none', 'sl-cap', 'cuff-hem', 'sk-mermaid', 'hw-gele-large'],
    extra: { chestEase: 60, waistEase: 40, hipEase: 60 },
    accessories: 'Large gele (drafted with it)',
  },
  {
    id: 'flounce-gown',
    name: 'Flounce gown (aso-ebi)',
    who: 'women',
    region: 'Nigeria and Ghana, for celebrations',
    note: 'A fitted bodice with a square neck and short sleeves on a close mermaid skirt finished with a deep, full flounce at the hem; a gele in the same cloth.',
    parts: ['body-fitted', 'neck-square', 'collar-none', 'open-none', 'sl-cap', 'cuff-hem', 'sk-mermaid', 'ru-flounce', 'hw-gele-large'],
    extra: { chestEase: 60, waistEase: 40, hipEase: 60, skirtLength: 850, skirtFlare: 150 },
    accessories: 'Large gele (drafted with it)',
  },
  {
    id: 'kaba-peplum',
    name: 'Kaba with peplum',
    who: 'women',
    region: 'Ghana and Togo',
    note: 'A fitted kaba top with a sweetheart neck, puff sleeves with ruffled ends and a flared peplum, worn over a wrapper in the same cloth, with a gele.',
    parts: ['body-fitted', 'neck-sweetheart', 'collar-none', 'open-none', 'sl-puff', 'cuff-hem', 'sk-wrapper', 'pep-flared', 'ru-sleeve', 'hw-gele'],
    extra: { chestEase: 70, waistEase: 50, hipEase: 80 },
    accessories: 'Gele (drafted with it)',
  },
  {
    id: 'kaftan-dress',
    name: 'Kaftan dress',
    who: 'women',
    region: 'Across West Africa',
    note: 'An ankle-length loose kaftan with a keyhole neck, three-quarter sleeves, flared hem with slits and a hem band.',
    parts: ['body-drop', 'len-ankle', 'neck-keyhole', 'collar-none', 'sl-34', 'cuff-hem', 'hem-straight', 'hem-slits', 'panel-hem'],
    extra: { chestEase: 260, hemFlare: 120 },
  },
  {
    id: 'ankara-dress',
    name: 'Ankara gathered dress',
    who: 'women',
    region: 'Across West Africa',
    note: 'A fitted bodice with a square neck and puff sleeves on a gathered skirt, zipped at the back.',
    parts: ['body-fitted', 'neck-square', 'collar-none', 'open-none', 'sl-puff', 'cuff-hem', 'sk-gathered'],
    extra: { chestEase: 80, waistEase: 50 },
  },
];

export const partById = (id: string) => GARMENT_PARTS.find((x) => x.id === id);

/** The style and lengths an outfit sets: its parts in order, then its own values. */
export function outfitParams(o: Outfit): GarmentParams {
  const out: GarmentParams = {};
  for (const id of o.parts) Object.assign(out, partById(id)?.sets ?? {});
  return { ...out, ...(o.extra ?? {}) };
}

const STYLE_KEYS = ['body', 'neckline', 'collar', 'placket', 'sleeve', 'cuff', 'skirt', 'yoke', 'panel', 'pockets', 'peplum', 'ruffle', 'headwear'];

/** An outfit put onto a garment: every part reset to the outfit's, the seam allowances kept. */
export function outfitDesign(current: GarmentParams, o: Outfit): GarmentParams {
  const keep = ['seamAllowance', 'hemAllowance', 'neckAllowance'];
  const out: GarmentParams = { ...DEFAULT_PARTS };
  for (const k of STYLE_KEYS) out[k] = 0;
  for (const k of keep) if (Number.isFinite(current[k])) out[k] = current[k];
  return { ...out, ...outfitParams(o) };
}

/**
 * The part of one kind the design uses: of the parts whose style matches,
 * the one whose lengths match most (a boat and a round neck are both round
 * necks; the boat is wide and shallow). Kinds with no style (length, hem)
 * need every value to match.
 */
export function partInUse(design: GarmentParams, category: PartCategory): GarmentPart | undefined {
  let best: GarmentPart | undefined;
  let bestScore = -1;
  for (const x of GARMENT_PARTS) {
    if (x.category !== category) continue;
    const keys = Object.keys(x.sets);
    const style = keys.filter((k) => STYLE_KEYS.includes(k));
    // a part about one kind (a sleeve) may also switch off another (a keyhole turns off the placket); only its own kind counts
    const own = style.filter((k) => ({ body: 'body', neckline: 'neckline', collar: 'collar', placket: 'opening', sleeve: 'sleeve', cuff: 'cuff', skirt: 'skirt', yoke: 'yoke', panel: 'panel', pockets: 'pocket', peplum: 'peplum', ruffle: 'ruffle', headwear: 'headwear' } as Record<string, string>)[k] === category);
    if (!own.every((k) => Math.round(design[k] ?? NaN) === Math.round(x.sets[k]))) continue;
    const nums = keys.filter((k) => !STYLE_KEYS.includes(k));
    const hits = nums.filter((k) => Math.abs((design[k] ?? NaN) - x.sets[k]) < 0.5).length;
    if (!own.length && hits < nums.length) continue;
    const score = own.length * 100 + hits - (nums.length - hits) * 0.01;
    if (score > bestScore) (best = x), (bestScore = score);
  }
  return best;
}

/** True when this is the part of its kind the design uses. */
export function usesPart(design: GarmentParams, x: GarmentPart): boolean {
  return partInUse(design, x.category)?.id === x.id;
}

/** The design with a part snapped on. */
export function withPart(design: GarmentParams, x: GarmentPart): GarmentParams {
  const out = { ...design, ...x.sets };
  // a keyhole is its own opening; a placket replaces it
  if (x.category === 'opening' && x.sets.placket === 1 && out.neckline === 4) out.neckline = 0;
  // a peplum goes on a top: it takes the place of a skirt sewn on at the waist (a wrapper stays)
  if (x.category === 'peplum' && out.peplum > 0 && out.skirt >= 1 && out.skirt <= 3) out.skirt = 0;
  // a skirt sewn on at the waist replaces a peplum (a peplum top is worn over a separate skirt or wrapper)
  if (x.category === 'skirt' && out.skirt >= 1 && out.skirt <= 3) out.peplum = 0;
  // a cuff band replaces sleeve ruffles
  if (x.category === 'cuff' && out.cuff === 1 && out.ruffle >= 2) out.ruffle -= 2;
  return out;
}
