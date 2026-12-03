// Tailoring words, explained for someone learning the trade. The Learn
// panel's glossary lists them, lessons link to them, and field labels across
// the app underline the term so a student can hover it for the meaning.

export interface Term {
  id: string;
  term: string;
  /** other names, and the forms found in field labels ("armhole" for armscye) */
  aka?: string[];
  /** one sentence, shown on hover */
  short: string;
  /** the fuller explanation in the glossary */
  long: string;
  /** a hint about where to see it in the app */
  inApp?: string;
  related?: string[];
  topic: 'body' | 'pattern' | 'fit' | 'sewing' | 'cloth' | 'garment';
}

export const TOPIC_NAMES: Record<Term['topic'], string> = {
  body: 'Measuring the body',
  pattern: 'Pattern drafting',
  fit: 'Fit',
  sewing: 'Sewing and construction',
  cloth: 'Cloth',
  garment: 'Garment parts',
};

export const GLOSSARY: Term[] = [
  // ---------- body ----------
  {
    id: 'measurement',
    term: 'Body measurement',
    aka: ['measurements'],
    short: 'A size taken on the body with a tape: chest, waist, hip, neck and so on.',
    long: 'Body measurements are taken on the person, close to the body, with the tape level and not pulled tight. They are never changed to make a garment bigger or smaller: that is what ease and design lines are for. Keeping the two apart means the same client can wear many designs drafted from the same measurements.',
    inApp: 'The Measure stage (Ctrl+1) lists every measurement with how to take it.',
    related: ['ease', 'block'],
    topic: 'body',
  },
  {
    id: 'hps',
    term: 'High point of shoulder (HPS)',
    aka: ['HPS', 'neck point', 'shoulder neck point'],
    short: 'Where the shoulder seam meets the neckline: the top of a garment, from which lengths are measured.',
    long: 'The high point of shoulder is the point at the side of the neck where the shoulder seam starts. Garment lengths for kaftans, shirts and gowns are usually given from the HPS down to the hem, because it is a fixed point that does not move with the neckline.',
    inApp: 'Garment length on the block is measured from the HPS.',
    related: ['shoulder-point'],
    topic: 'body',
  },
  {
    id: 'shoulder-point',
    term: 'Shoulder point',
    aka: ['shoulder tip', 'shoulder bone'],
    short: 'The bony tip of the shoulder, where the arm starts: the end of the shoulder seam on a fitted garment.',
    long: 'The shoulder point is the outer tip of the shoulder bone. Shoulder width is measured across the back from one shoulder point to the other, and sleeve length from the shoulder point over a bent elbow to the wrist.',
    related: ['hps', 'drop-shoulder'],
    topic: 'body',
  },
  {
    id: 'bust-point',
    term: 'Bust point (apex)',
    aka: ['apex', 'bust apex'],
    short: 'The fullest point of the bust. Bust darts point towards it and stop short of it.',
    long: 'The bust point, or apex, is the most prominent point of the bust. Darts that shape a bodice over the bust are aimed at it, but end about 2 to 3 cm before it, so the shaping is smooth and there is no sharp point of cloth on the fullest part. Tailors take two measurements for it: shoulder to bust point (from the high point of shoulder down to the apex) and bust point to bust point (straight across).',
    inApp: 'Type "Shoulder to bust point" under Bust (women) on the Measure stage, and darts you add on a front point at the bust by themselves.',
    related: ['dart', 'measurement-book'],
    topic: 'body',
  },
  {
    id: 'natural-waist',
    term: 'Natural waist',
    aka: ['waistline'],
    short: 'The narrowest part of the body between the ribs and the hips, usually just above the navel.',
    long: 'The natural waist is found by bending to the side: the crease that forms is the waist. Waist measurements are taken there, level all round, without pulling in. A garment waistline can sit higher or lower as a design choice, but the measurement is always taken at the natural waist.',
    topic: 'body',
  },
  {
    id: 'measurement-book',
    term: 'Measurement book',
    aka: ['tailor\'s book', 'measurement card'],
    short: 'The notebook where a tailor writes each client\'s measurements, usually 15 to 25 of them.',
    long: 'Beyond chest, waist and hip, a tailor writes down lengths (shoulder to waist, waist to hip, crotch depth, knee and trouser length) and rounds (round sleeve, wrist, armhole, thigh, stomach), and for women the bust point, nipple to nipple and under bust. A tie round the natural waist before you start gives every length the same starting line. Take the main measurements first, then the rest in order from top to bottom.',
    inApp: 'The Measure stage keeps the main measurements on top and the rest under Body lengths, Rounds and Bust (women). A box left empty is estimated from the height, chest or hip, shown in grey.',
    related: ['measurement', 'natural-waist', 'round-sleeve', 'crotch-depth'],
    topic: 'body',
  },
  {
    id: 'shoulder-to-waist',
    term: 'Shoulder to waist',
    aka: ['back length', 'nape to waist', 'half length'],
    short: 'From the high point of shoulder down to the natural waist: where the waist line falls on a top.',
    long: 'Shoulder to waist places the waist line on a bodice, blouse or shirt. Two clients with the same height can differ by several centimetres here, which is why a fitted buba drafted only from height can have its waist too high or too low. Measure down the back from the high point of shoulder to a tape tied round the natural waist.',
    related: ['hps', 'natural-waist'],
    topic: 'body',
  },
  {
    id: 'round-sleeve',
    term: 'Round sleeve',
    aka: ['bicep', 'upper arm', 'arm round'],
    short: 'Round the fullest part of the upper arm: a sleeve must be bigger than this to move in.',
    long: 'Round sleeve is taken round the fullest part of the upper arm with the arm relaxed. A sleeve needs at least 3 cm more than this at the underarm so the arm can bend and lift; a loose kaftan or buba sleeve has much more. When the sleeve is too narrow, make the armhole deeper or add sleeve ease.',
    inApp: 'With Round sleeve taken, the Measure stage checks every sleeve under "Pattern against the body".',
    related: ['armscye', 'ease'],
    topic: 'body',
  },
  {
    id: 'crotch-depth',
    term: 'Crotch depth (rise)',
    aka: ['rise', 'body rise', 'seat depth'],
    short: 'From the waist down to the seat of a chair, sitting straight: how deep trousers are in the body.',
    long: 'Crotch depth, also called the rise, is measured with the client sitting straight on a hard chair, down the side from the waist tape to the chair seat. It sets where the legs of trousers or sokoto divide. Crotch ease is added on the pattern so the trousers do not pull when the wearer sits or squats.',
    inApp: 'The sokoto block takes its crotch depth from this measurement plus the crotch ease.',
    related: ['ease'],
    topic: 'body',
  },
  // ---------- pattern ----------
  {
    id: 'block',
    term: 'Block',
    aka: ['blocks', 'sloper', 'basic block', 'foundation pattern'],
    short: 'A basic pattern drafted from measurements, with no style lines, that every design starts from.',
    long: 'A block (called a sloper in America) is the plain foundation of a garment: a kaftan block, a bodice block, a trouser block. It fits the body with only the ease needed to move. Designers trace the block and change it (lengthen, add flare, move a seam, add a dart) to make a style, so the fit is already right before the design starts.',
    inApp: 'The block is the base layer at the bottom of the Layers panel. Your changes sit on alteration layers above it.',
    related: ['alteration', 'ease', 'draft'],
    topic: 'pattern',
  },
  {
    id: 'draft',
    term: 'Drafting',
    aka: ['draft', 'drafted', 'pattern drafting'],
    short: 'Drawing a pattern from measurements with rulers and set calculations.',
    long: 'Drafting is drawing a pattern on paper from a person\'s measurements, step by step: a rectangle for the body, a line for the chest, the neck curve, the armhole. Scarcies Studio drafts the block for you from the measurements every time they change, the way a tailor would redraft it on paper.',
    related: ['block', 'pattern-piece'],
    topic: 'pattern',
  },
  {
    id: 'pattern-piece',
    term: 'Pattern piece',
    aka: ['piece', 'pieces', 'panel'],
    short: 'One shape of the pattern, cut from cloth: a front, a back, a sleeve.',
    long: 'A garment is sewn from pattern pieces. Each piece is labelled with its name, how many to cut (Cut 2 for a pair of sleeves), and the grainline. Pieces marked "cut on fold" are drawn as a half and laid on folded cloth.',
    inApp: 'Pieces are listed in the Layers panel and drawn on the cutting mat.',
    related: ['grainline', 'fold', 'seam-allowance'],
    topic: 'pattern',
  },
  {
    id: 'alteration',
    term: 'Alteration',
    aka: ['alterations', 'alteration layer', 'adjustment'],
    short: 'A change made to a pattern: longer, wider, a lower neckline.',
    long: 'An alteration changes a pattern without starting again: lengthen the hem by 5 cm, add 2 cm at the side seam. In Scarcies Studio each alteration is kept on its own layer, like an adjustment layer in a photo editor, so you can hide it to compare, merge it into the block or delete it.',
    inApp: 'Reshape, Fit Warp and Seam Pen put changes on alteration layers in the Layers panel.',
    related: ['block'],
    topic: 'pattern',
  },
  {
    id: 'seam-allowance',
    term: 'Seam allowance',
    aka: ['allowance', 'allowances'],
    short: 'The extra cloth between the sewing line and the cut edge, usually 1 to 1.5 cm.',
    long: 'The seam allowance is the strip of cloth between the line you sew on and the edge you cut. Without it there is nothing to hold the stitches. 1.5 cm is common for side and shoulder seams, 1 cm for curves like necklines (they are trimmed and clipped anyway), and more where you may need to let a garment out later.',
    inApp: 'The solid line on each piece is the cutting line; the dashed line inside it is the sewing line.',
    related: ['sewing-line', 'cutting-line', 'hem-allowance'],
    topic: 'pattern',
  },
  {
    id: 'hem-allowance',
    term: 'Hem allowance',
    aka: ['hem depth'],
    short: 'The extra length below the finished hem that is folded up and stitched.',
    long: 'The hem allowance is turned up inside the garment to finish the bottom edge. A straight hem can take 3 to 5 cm; a curved or flared hem needs less (1 to 2 cm) because a deep turn-up on a curve will not lie flat.',
    related: ['seam-allowance', 'hem'],
    topic: 'pattern',
  },
  {
    id: 'sewing-line',
    term: 'Sewing line',
    aka: ['stitching line', 'seam line', 'seamline'],
    short: 'The line the stitches follow. The finished garment is the size of its sewing lines.',
    long: 'The sewing line is where the needle goes. When seam lengths are checked or a pattern is measured, it is the sewing lines that are compared, not the cut edges.',
    related: ['cutting-line', 'seam-allowance', 'true-up'],
    topic: 'pattern',
  },
  {
    id: 'cutting-line',
    term: 'Cutting line',
    aka: ['cut line', 'cut edge'],
    short: 'The outer line of a pattern piece, where the scissors go.',
    long: 'The cutting line is the sewing line plus the seam allowance. On the printed pattern it is the solid outer line.',
    related: ['sewing-line', 'seam-allowance'],
    topic: 'pattern',
  },
  {
    id: 'grainline',
    term: 'Grainline',
    aka: ['grain', 'straight grain', 'grain line'],
    short: 'The arrow on a pattern piece that must lie parallel to the selvedge when you cut.',
    long: 'Woven cloth has threads running along its length (the warp) and across (the weft). The grainline arrow on each piece is laid parallel to the selvedge, so the length of the garment follows the strong lengthwise threads and it hangs straight. A piece cut off grain twists and pulls after washing.',
    related: ['selvedge', 'bias', 'warp-weft'],
    topic: 'cloth',
  },
  {
    id: 'notch',
    term: 'Notch',
    aka: ['notches', 'balance mark', 'balance marks'],
    short: 'A small mark on the cut edge showing which points of two pieces meet when sewn.',
    long: 'Notches are short snips or marks on the edge of a piece. When two pieces are sewn, their notches are matched so the seam is not stretched or twisted, for example the sleeve head to the armhole. Back armholes often get a double notch so front and back are not confused.',
    related: ['true-up', 'armscye'],
    topic: 'pattern',
  },
  {
    id: 'true-up',
    term: 'Truing (true up)',
    aka: ['true up', 'truing', 'walking the seam'],
    short: 'Checking that two seams that sew together are the same length, and fixing them if not.',
    long: 'After a pattern is changed, the tailor walks the two edges of each seam against each other (front side seam against back side seam, sleeve head against armhole) and corrects any difference so they sew together without puckers. Seams are compared along their sewing lines.',
    inApp: 'The seam check in the status bar compares every seam. A line\'s inspector offers True up when lengths differ.',
    related: ['sewing-line', 'notch'],
    topic: 'pattern',
  },
  {
    id: 'fold',
    term: 'Cut on fold',
    aka: ['on fold', 'fold line', 'centre front fold'],
    short: 'A half pattern laid on folded cloth, so the piece is cut in one with no seam at the centre.',
    long: 'Symmetrical pieces such as a kaftan front are often drafted as a half. The straight centre edge is laid on the fold of the cloth, and when it is opened out the piece is whole, with no centre seam.',
    related: ['pattern-piece', 'grainline'],
    topic: 'pattern',
  },
  {
    id: 'grading',
    term: 'Grading',
    aka: ['grade', 'regrading'],
    short: 'Making a pattern larger or smaller for other sizes or another client, keeping its style.',
    long: 'Grading changes a pattern to another size. Because Scarcies Studio keeps your design changes separate from the measurements, typing a new client\'s measurements regrades the whole design for them.',
    related: ['block', 'measurement'],
    topic: 'pattern',
  },
  // ---------- fit ----------
  {
    id: 'ease',
    term: 'Ease',
    aka: ['wearing ease', 'design ease', 'chest ease'],
    short: 'Extra room added to a body measurement so the wearer can move, or for the style of the garment.',
    long: 'Ease is the difference between the body and the garment. Wearing ease (about 5 to 10 cm at the chest) lets the wearer breathe, sit and lift their arms. Design ease is more on top for the look: a flowing kaftan or agbada has 20 cm or much more, a fitted bodice only a few. Finished chest = body chest + chest ease.',
    inApp: 'Chest ease is on the block. The finished dimensions box shows the result.',
    related: ['measurement', 'block', 'finished-measurement'],
    topic: 'fit',
  },
  {
    id: 'finished-measurement',
    term: 'Finished measurement',
    aka: ['finished dimensions', 'finished chest', 'garment measurement'],
    short: 'A size of the sewn garment itself, not of the body: body plus ease.',
    long: 'Finished measurements are taken on the garment once it is made, along the sewing lines. Comparing the finished chest with the body chest tells you how much ease the garment has.',
    related: ['ease'],
    topic: 'fit',
  },
  {
    id: 'dart',
    term: 'Dart',
    aka: ['darts'],
    short: 'A stitched wedge that takes up cloth to shape a flat piece round the body.',
    long: 'A dart is a fold of cloth sewn to a point. It turns flat cloth into a three-dimensional shape: over the bust, into the waist, over the seat. Its width at the seam is the cloth it removes; its point stops short of the fullest part of the body. After adding a dart, the seam it sits in must be trued, because the dart takes up length.',
    inApp: 'The Dart tool (D) adds a dart on any line; the fitting mirror sews it shut.',
    related: ['bust-point', 'true-up'],
    topic: 'fit',
  },
  {
    id: 'flare',
    term: 'Flare',
    aka: ['hem flare', 'a-line'],
    short: 'Extra width added towards the hem so a garment swings out from the body.',
    long: 'Flare widens a piece from a point (often the hip or underarm) down to the hem. A little flare lets a long garment move when walking; a lot makes it swing. Each side of each piece gets the same flare so the side seams still match.',
    topic: 'fit',
  },
  {
    id: 'fitting',
    term: 'Fitting',
    aka: ['fittings', 'toile', 'muslin'],
    short: 'Trying a garment, or a test version (toile), on the client to check and correct the fit.',
    long: 'At a fitting the tailor pins the garment where it needs taking in or letting out, then transfers those changes to the pattern. Many tailors make a toile (a test garment in cheap calico) first. In Scarcies Studio a fitting is saved as a snapshot of measurements and alterations, so you can go back to it.',
    inApp: 'The History panel saves and restores client fittings.',
    related: ['alteration', 'ease'],
    topic: 'fit',
  },
  // ---------- garment parts ----------
  {
    id: 'armscye',
    term: 'Armscye (armhole)',
    aka: ['armhole', 'armhole depth', 'armscye depth'],
    short: 'The opening in the body of a garment where the sleeve is sewn in.',
    long: 'The armscye, or armhole, is the curved or straight edge where a sleeve joins the body. Its depth (shoulder down to underarm) decides how freely the arm moves: too shallow pinches, too deep lifts the whole garment when the arm is raised. The sleeve head must be the same length as the armhole, or a little more for ease, so they sew together smoothly.',
    related: ['sleeve-head', 'true-up', 'notch'],
    topic: 'garment',
  },
  {
    id: 'sleeve-head',
    term: 'Sleeve head (sleeve cap)',
    aka: ['sleeve cap', 'crown'],
    short: 'The top curve of a sleeve that is sewn into the armhole.',
    long: 'The sleeve head is the curved top of a set-in sleeve. A high head fits close to the arm for a tailored look; a low, flat head gives more movement. On a kaftan with dropped shoulders the sleeve top is almost straight.',
    related: ['armscye', 'drop-shoulder'],
    topic: 'garment',
  },
  {
    id: 'drop-shoulder',
    term: 'Drop shoulder',
    aka: ['dropped shoulder'],
    short: 'A shoulder seam that falls past the shoulder point onto the upper arm, typical of kaftans.',
    long: 'On a drop-shoulder garment the body is cut wide, so the armhole seam sits down on the upper arm instead of on the shoulder point. It is easy to fit and comfortable, which is why it is the classic kaftan and dashiki construction.',
    related: ['armscye', 'shoulder-point'],
    topic: 'garment',
  },
  {
    id: 'shoulder-slope',
    term: 'Shoulder slope',
    aka: ['shoulder drop'],
    short: 'How far the shoulder seam drops from the neck point to the armhole, following the body.',
    long: 'Shoulders slope down from the neck. A pattern copies this so the garment does not stand up at the armhole or pull at the neck. Square shoulders need less slope, sloping shoulders more.',
    related: ['hps'],
    topic: 'garment',
  },
  {
    id: 'neckline',
    term: 'Neckline',
    aka: ['neck opening', 'neck depth', 'neck width'],
    short: 'The edge of the garment round the neck: its width and how deep it drops at front and back.',
    long: 'A neckline is set by its width (across, from one neck point to the other) and its depth at centre front and centre back. The back is usually only 2 to 3 cm deep; the front is deeper. It is finished with a facing, a binding or a collar, and its allowance is kept small (about 1 cm) so the curve turns neatly.',
    related: ['facing', 'collar'],
    topic: 'garment',
  },
  {
    id: 'facing',
    term: 'Facing',
    aka: ['facings', 'neck facing'],
    short: 'A shaped piece sewn to an edge and turned inside to finish it neatly.',
    long: 'A facing copies the shape of an edge (a neckline, an armhole, a slit) and is sewn to it right sides together, then turned to the inside. It hides the raw edge and gives the edge body. Embroidered kaftan necklines are often finished with a facing.',
    related: ['neckline'],
    topic: 'sewing',
  },
  {
    id: 'collar',
    term: 'Collar',
    aka: ['collar stand', 'mandarin collar', 'stand collar'],
    short: 'A band or shaped piece sewn round the neckline.',
    long: 'A stand (mandarin) collar is a straight or slightly curved band that stands up round the neck; it is common on senator wear and shirts. Its length must equal the neckline it is sewn to.',
    related: ['neckline'],
    topic: 'garment',
  },
  {
    id: 'placket',
    term: 'Placket',
    aka: ['plackets', 'front placket', 'half placket'],
    short: 'A finished opening with an overlap, where a garment fastens with buttons.',
    long: 'A placket is a strip that finishes an opening (at the front neck of a shirt or kaftan, or at a cuff) and gives an overlap for buttons and buttonholes.',
    topic: 'garment',
  },
  {
    id: 'yoke',
    term: 'Yoke',
    aka: ['yokes', 'applied yoke'],
    short: 'A fitted piece across the shoulders or hips that the rest of the garment hangs from.',
    long: 'A yoke is a separate shaped piece at the shoulders (on shirts and smocks) or at the hips (on skirts). It can be structural or applied on top as decoration, often embroidered on West African garments.',
    topic: 'garment',
  },
  {
    id: 'cuff',
    term: 'Cuff',
    aka: ['cuffs', 'cuff band', 'cuff circumference'],
    short: 'The finished end of a sleeve, either a separate band or the sleeve hem.',
    long: 'The cuff is the bottom of the sleeve. Its circumference must pass over the hand (unless it opens) and is usually the wrist plus 6 to 10 cm on a loose sleeve.',
    topic: 'garment',
  },
  {
    id: 'slit',
    term: 'Slit',
    aka: ['side slit', 'vent', 'slits'],
    short: 'An opening left in a seam above the hem, so a long garment can move.',
    long: 'A side slit leaves the bottom of the side seam open. It lets a long kaftan or shirt move when walking and sitting. Its edges are finished with the seam allowance turned and stitched, or with a facing.',
    topic: 'garment',
  },
  {
    id: 'hem',
    term: 'Hem',
    aka: ['hemline'],
    short: 'The finished bottom edge of a garment or sleeve.',
    long: 'The hem is the bottom edge, turned up and stitched. The hemline should be level when the garment is worn, which is checked at a fitting.',
    related: ['hem-allowance'],
    topic: 'garment',
  },
  {
    id: 'gathers',
    term: 'Gathers',
    aka: ['gathered', 'gathering', 'ruffle', 'flounce'],
    short: 'Fullness drawn up with running stitches so a longer edge fits a shorter one.',
    long: 'To gather, two rows of long stitches are sewn and pulled so the cloth bunches evenly. A gathered skirt, puff sleeve or ruffle is cut 1.5 to 3 times longer than the edge it is sewn to.',
    topic: 'sewing',
  },
  // ---------- cloth ----------
  {
    id: 'selvedge',
    term: 'Selvedge',
    aka: ['selvage'],
    short: 'The firm, finished edges along each side of a length of woven cloth.',
    long: 'The selvedge is woven more tightly than the rest of the cloth so it does not fray. It runs along the length, parallel to the straight grain. Wax prints often have the maker\'s name printed along it.',
    related: ['grainline', 'warp-weft'],
    topic: 'cloth',
  },
  {
    id: 'bias',
    term: 'Bias',
    aka: ['true bias', 'on the bias', 'bias cut'],
    short: 'The diagonal of woven cloth, at 45 degrees to the grain, where it stretches most.',
    long: 'Cloth cut on the bias stretches and drapes softly. Bias strips bind curved edges such as necklines and armholes because they bend round the curve without puckering.',
    related: ['grainline'],
    topic: 'cloth',
  },
  {
    id: 'warp-weft',
    term: 'Warp and weft',
    aka: ['warp', 'weft', 'lengthwise grain', 'crosswise grain'],
    short: 'The lengthwise (warp) and crosswise (weft) threads of woven cloth.',
    long: 'Warp threads run the length of the cloth and are the strongest; weft threads go across. Strip-woven cloths such as kente and aso-oke are woven as narrow bands and sewn together edge to edge, so their warp runs along each strip.',
    related: ['grainline', 'selvedge'],
    topic: 'cloth',
  },
  {
    id: 'repeat',
    term: 'Pattern repeat',
    aka: ['repeat', 'repeat width', 'print repeat'],
    short: 'The width (and height) of one full motif of a print before it starts again.',
    long: 'A print repeats across the cloth. Knowing the repeat lets you place a motif in the centre of the front, match a print across a seam, and work out how much extra cloth to buy for matching.',
    inApp: 'Set the repeat width on the Fabric layer to the real size measured on your cloth.',
    topic: 'cloth',
  },
  {
    id: 'drape',
    term: 'Drape',
    aka: ['hand', 'handle'],
    short: 'How a cloth hangs and falls: stiff and standing away, or soft and flowing.',
    long: 'Drape depends on the fibre, weight and weave. Ankara cotton is crisp and holds a shape; chiffon and voile lace flow; brocade and aso-oke are stiff. Choose a style that suits the drape of the cloth.',
    inApp: 'The fitting mirror drapes each fabric with its own drape preset.',
    topic: 'cloth',
  },
  {
    id: 'interfacing',
    term: 'Interfacing',
    aka: ['fusing', 'interlining'],
    short: 'A stiffening layer fused or sewn behind collars, cuffs, plackets and facings.',
    long: 'Interfacing gives body and holds the shape of small parts that must stay crisp, such as a collar stand or a button placket. It comes in weights to match the cloth.',
    related: ['collar', 'placket', 'facing'],
    topic: 'sewing',
  },
];

const byId = new Map(GLOSSARY.map((t) => [t.id, t]));
export const termById = (id: string) => byId.get(id);

/** Every word that names a term, longest first, so "seam allowance" wins over "seam". */
const NAMES: { word: string; id: string }[] = GLOSSARY.flatMap((t) =>
  [t.term.replace(/\s*\(.*\)\s*$/, ''), ...(t.aka ?? [])].map((w) => ({ word: w.toLowerCase(), id: t.id })),
).sort((a, b) => b.word.length - a.word.length);

/**
 * The first glossary term named in `text`, as a whole word, with where it is.
 * Used to underline the term in a field label ("Chest ease (added to body chest)").
 */
export function findTerm(text: string): { id: string; start: number; end: number } | null {
  const lower = text.toLowerCase();
  let best: { id: string; start: number; end: number } | null = null;
  for (const { word, id } of NAMES) {
    let from = 0;
    while (from <= lower.length) {
      const i = lower.indexOf(word, from);
      if (i < 0) break;
      const before = i === 0 ? ' ' : lower[i - 1];
      const after = lower[i + word.length] ?? ' ';
      if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) {
        if (!best || i < best.start || (i === best.start && word.length > best.end - best.start)) best = { id, start: i, end: i + word.length };
        break;
      }
      from = i + 1;
    }
  }
  return best;
}

/** Glossary search: by term, other names, and then the explanation. */
export function searchGlossary(q: string): Term[] {
  const s = q.trim().toLowerCase();
  if (!s) return GLOSSARY;
  const score = (t: Term) => {
    const names = [t.term, ...(t.aka ?? [])].map((x) => x.toLowerCase());
    if (names.some((n) => n === s)) return 4;
    if (names.some((n) => n.startsWith(s))) return 3;
    if (names.some((n) => n.includes(s))) return 2;
    if ((t.short + ' ' + t.long).toLowerCase().includes(s)) return 1;
    return 0;
  };
  return GLOSSARY.map((t) => [t, score(t)] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
}
