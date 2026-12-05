// Cloth solver: extended position-based dynamics (XPBD) with small substeps.
//
// Engineering note (brief: "treat the cloth solver as a separate decision"):
// this is a prototype solver written for one garment so that seam constraints,
// bending, body collisions and mesh updates can be evaluated before choosing a
// production solver. Implemented: stretch and bend distance constraints,
// virtual sewing (seam pairs pulled to zero length), gravity, damping,
// collisions with the analytic avatar, friction, and cloth self-collision
// (selfCollision.ts: vertex against triangle with a spatial hash, so folds and
// panels do not pass through each other). Not implemented: anisotropic
// (warp/weft) stiffness, real material calibration.

import { ClothMesh } from './clothMesh';
import { BodyModel, collide, ensureSdf, stationAt } from './body';
import { Pattern, sewingLoop } from '../core/pattern';
import { Vec2 } from '../core/geometry';
import { SelfCollider } from './selfCollision';

export interface FabricPhysics {
  id: string;
  name: string;
  /** areal density, kg/m^2 */
  density: number;
  /** compliance of stretch constraints (lower = stiffer) */
  stretchCompliance: number;
  /** compliance of bending constraints (higher = drapier) */
  bendCompliance: number;
  /** velocity damping per second, 0..1 */
  damping: number;
  friction: number;
  /** what this preset approximates, shown to the user */
  note: string;
}

export const FABRIC_PRESETS: FabricPhysics[] = [
  { id: 'ankara', name: 'Ankara wax cotton', density: 0.13, stretchCompliance: 1e-7, bendCompliance: 4e-4, damping: 0.6, friction: 0.5, note: 'Medium-weight plain-weave cotton, fairly crisp.' },
  { id: 'bazin', name: 'Bazin riche (damask)', density: 0.2, stretchCompliance: 1e-7, bendCompliance: 6e-5, damping: 0.7, friction: 0.5, note: 'Heavy polished damask, stiff, holds its shape.' },
  { id: 'linen', name: 'Linen', density: 0.16, stretchCompliance: 1e-7, bendCompliance: 1.5e-4, damping: 0.6, friction: 0.6, note: 'Medium linen, between Ankara and Bazin in stiffness.' },
  { id: 'chiffon', name: 'Chiffon', density: 0.05, stretchCompliance: 3e-7, bendCompliance: 3e-2, damping: 1.2, friction: 0.4, note: 'Light sheer fabric, very drapey.' },
  // Presets for the fabric library (src/library/materials.ts). Hand-tuned like the ones above; not calibrated against fabric tests.
  { id: 'soft-cotton', name: 'Soft cotton (adire, gara, kitenge)', density: 0.11, stretchCompliance: 1.2e-7, bendCompliance: 9e-4, damping: 0.7, friction: 0.5, note: 'Light hand-dyed or printed cotton, softer than wax print.' },
  { id: 'shweshwe', name: 'Shweshwe (starched cotton)', density: 0.14, stretchCompliance: 1e-7, bendCompliance: 2.2e-4, damping: 0.6, friction: 0.55, note: 'Crisp, starched printed cotton; softens after washing.' },
  { id: 'handwoven-strip', name: 'Handwoven strip cloth (kente, aso-oke)', density: 0.26, stretchCompliance: 8e-8, bendCompliance: 4.5e-5, damping: 0.75, friction: 0.6, note: 'Thick handwoven strips, stiff, stands away from the body.' },
  { id: 'mudcloth', name: 'Heavy handwoven cotton (bogolan, country cloth)', density: 0.3, stretchCompliance: 8e-8, bendCompliance: 9e-5, damping: 0.75, friction: 0.7, note: 'Coarse heavy cotton, firm with soft folds.' },
  { id: 'brocade', name: 'Brocade / jacquard', density: 0.22, stretchCompliance: 1e-7, bendCompliance: 7e-5, damping: 0.7, friction: 0.45, note: 'Dense jacquard with metallic floats; crisp.' },
  { id: 'guipure', name: 'Cord (guipure) lace', density: 0.2, stretchCompliance: 2e-7, bendCompliance: 3.5e-4, damping: 0.8, friction: 0.5, note: 'Heavy openwork lace; drapes under its own weight.' },
  { id: 'voile-lace', name: 'Voile (Swiss) lace', density: 0.08, stretchCompliance: 2e-7, bendCompliance: 6e-3, damping: 1, friction: 0.4, note: 'Fine cotton voile with embroidery; light and soft.' },
  { id: 'velvet', name: 'Velvet', density: 0.3, stretchCompliance: 1.5e-7, bendCompliance: 6e-4, damping: 0.9, friction: 0.75, note: 'Heavy pile fabric with deep, soft folds.' },
  { id: 'gauze', name: 'Handwoven gauze (habesha cotton)', density: 0.07, stretchCompliance: 3e-7, bendCompliance: 1.2e-2, damping: 1.1, friction: 0.5, note: 'Light open-weave cotton, floats and drapes.' },
  { id: 'raffia', name: 'Raffia cloth', density: 0.25, stretchCompliance: 6e-8, bendCompliance: 3e-5, damping: 0.8, friction: 0.7, note: 'Woven palm fibre; very stiff.' },
];

export const presetById = (id: string) => FABRIC_PRESETS.find((f) => f.id === id) ?? FABRIC_PRESETS[0];

/** Pieces laid out on the curved sheet in front of (or behind) the body, in the bodice's frame. */
const SHEET = new Set(['front', 'back', 'skirtFront', 'skirtBack', 'peplumFront', 'peplumBack', 'ruffleFront', 'ruffleBack']);

/**
 * How far out from the arm the sleeves of the garments already placed reach,
 * per arm, in 20 mm steps along it from the shoulder joint (see sleeveReach).
 */
export interface SleeveReach {
  R: Float32Array;
  L: Float32Array;
}
const REACH_STEP = 20;
const REACH_N = 60;

export function emptyReach(): SleeveReach {
  return { R: new Float32Array(REACH_N), L: new Float32Array(REACH_N) };
}

/** distance along the arm from its joint, and distance from the arm's axis */
function armCoords(body: BodyModel, x: number, y: number, z: number): { right: boolean; along: number; r: number } {
  const L = body.landmarks;
  const right = x > 0;
  const J = right ? L.armJointR : L.armJointL;
  const d = right ? L.armDirR : L.armDirL;
  const px = x - J[0], py = y - J[1], pz = z - J[2];
  const along = px * d[0] + py * d[1] + pz * d[2];
  return { right, along, r: Math.hypot(px - along * d[0], py - along * d[1], pz - along * d[2]) };
}

const isSleevePiece = (id: string) => /^(sleeve|cuff|sleeveRuffle)#/.test(id);

/**
 * Add the sleeves of a placed garment to the reach of the layers beneath. A
 * sleeve worn over another must start outside it all along the arm, or the two
 * start threaded through each other and tangle as they are sewn (a narrow
 * shirt sleeve over a wide buba sleeve did).
 */
export function addSleeveReach(reach: SleeveReach, mesh: ClothMesh, pos: Float32Array, body: BodyModel) {
  for (const pr of mesh.pieces) {
    if (!isSleevePiece(pr.id.split(':').pop()!)) continue;
    for (let k = pr.start; k < pr.start + pr.count; k++) {
      const c = armCoords(body, pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]);
      const b = Math.floor(c.along / REACH_STEP);
      if (b < 0 || b >= REACH_N) continue;
      const arr = c.right ? reach.R : reach.L;
      // a sleeve's neighbourhood: the cells either side too, so the next layer clears its slope
      for (let j = Math.max(0, b - 1); j <= Math.min(REACH_N - 1, b + 1); j++) arr[j] = Math.max(arr[j], c.r);
    }
  }
}

/** Where each flat piece starts in 3D before sewing, from the avatar landmarks. */
export function initialPlacement(pattern: Pattern, mesh: ClothMesh, body: BodyModel, layer = 0, under: SleeveReach | null = null): Float32Array {
  /** a sleeve's radius at this distance along the arm: clear of any sleeve beneath */
  const clear = (right: boolean, along: number, rho: number) => {
    if (!under) return rho;
    const b = Math.floor(along / REACH_STEP);
    const r = b >= 0 && b < REACH_N ? (right ? under.R : under.L)[b] : 0;
    return r > 0 ? Math.max(rho, r + 15) : rho;
  };
  const out = new Float32Array(mesh.vertexCount * 3);
  const L = body.landmarks;
  // an outer garment also starts higher, so its shoulder seams close above the one beneath
  const Y0 = L.hpsY + 15 + 15 * layer;
  // a garment over a wrapper starts further out, clear of the wrapper's layers
  // each garment worn over another starts a little further out (layer 0 is innermost)
  const zF = L.maxHalfDepth + 70 + ((pattern.dimensions.wrapperWidth ?? 0) > 0 ? 45 : 0) + 45 * layer;
  const Rw = 700;
  const AH = pattern.dimensions.armholeDepth;
  // where the sleeve head meets the body: the panel edge for a drop shoulder,
  // the shoulder point for a set-in sleeve
  const panelHalf = pattern.dimensions.sleeveAttachHalf ?? pattern.dimensions.panelWidth / 2;
  // half the sleeve's width at the top (a kaftan sleeve spans the armhole depth)
  const topHalf = pattern.dimensions.sleeveHalfWidth ?? AH;
  const sleeveLen = pattern.dimensions.sleevePieceLength;
  const cuffHalf = pattern.dimensions.cuff / 2;
  const cuffBand = pattern.dimensions.cuffBand ?? 0;
  const collarH = pattern.dimensions.collarHeight ?? 0;
  const collarHalf = (pattern.dimensions.collarLength ?? 0) / 2;
  // Front and back start on a smooth curved sheet: a bell curve with the same
  // curvature at the centre as a circle of radius Rw, levelling off 30 mm from
  // the body's centre plane. Pattern x is laid out as arc length along that
  // curve, so the cloth starts at its rest size: a stretched or kinked start
  // snaps back in the first frames and crumples wide panels into folds that
  // then pass through each other.
  const sigma2 = (zF - 30) * Rw;
  const zAt = (X: number) => 30 + (zF - 30) * Math.exp(-(X * X) / (2 * sigma2));
  const arcX: number[] = [0];
  const STEP = 2;
  for (let X = STEP, acc = 0; acc < 4000; X += STEP) {
    acc += Math.hypot(STEP, zAt(X) - zAt(X - STEP));
    arcX.push(acc);
  }
  /** X on the curve at arc length |s| from the centre line */
  const unroll = (s: number) => {
    const a = Math.abs(s);
    let lo = 0;
    let hi = arcX.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arcX[mid] < a) lo = mid;
      else hi = mid;
    }
    const f = (a - arcX[lo]) / (arcX[hi] - arcX[lo] || 1);
    return Math.sign(s) * (lo + f) * STEP;
  };
  // A wrapper starts as a loose spiral round the hips, top edge just above the
  // waist, each turn 14 mm outside the one below it so the layers never start
  // inside each other. Its top edge is then held there (mesh.pinned).
  const wrapW = pattern.dimensions.wrapperWidth ?? 0;
  let wrapR0 = 0;
  for (const st of body.torso) if (st.y >= L.hipY - 60 && st.y <= L.waistY + 40) wrapR0 = Math.max(wrapR0, st.l + st.r);
  wrapR0 += 30;
  const wrapGap = 14;
  const wrap = (s: number, y: number): [number, number, number] => {
    let th = s / wrapR0;
    for (let i = 0; i < 3; i++) th = s / (wrapR0 + (wrapGap * th) / (4 * Math.PI));
    const R = wrapR0 + (wrapGap * th) / (2 * Math.PI);
    const phi = th - 2.2; // starts at the front left, wraps round the back and across the front
    return [R * Math.sin(phi), L.waistY + 20 - y, R * Math.cos(phi)];
  };
  const trousers = trouserPlacement(pattern, body);
  const drawn = drawnPlacement(pattern, body, Y0, unroll, zAt, clear, layer);
  for (const pr of mesh.pieces) {
    const pl = pattern.placements?.[pr.id];
    for (let k = pr.start; k < pr.start + pr.count; k++) {
      const x = mesh.rest2D[2 * k];
      const y = mesh.rest2D[2 * k + 1];
      let X: number, Y: number, Z: number;
      if (pl) {
        [X, Y, Z] = drawn(pr.id, pl, x, y);
      } else if (SHEET.has(pr.id)) {
        // a skirt, peplum or hem ruffle sewn on below is drafted in the bodice's frame, so it hangs on below it
        const s = pr.id.endsWith('ack') ? -1 : 1;
        X = unroll(x);
        Y = Y0 - y;
        Z = s * zAt(X);
      } else if (pr.id === 'wrapper') {
        [X, Y, Z] = wrap(x + wrapW / 2, y);
      } else if (pr.id.startsWith('legFront#') || pr.id.startsWith('legBack#')) {
        [X, Y, Z] = trousers(pr.id, x, y);
      } else if (pr.id === 'collar') {
        // a ring round the neck at its rest length, centre front (right end) at the front
        const th = (2 * Math.PI * (collarHalf - x)) / (2 * collarHalf);
        const R = collarHalf / Math.PI + 10;
        if (pattern.dimensions.collarRoll) {
          // a shawl collar starts turned over: a short stand up from the neck seam, then the
          // fall laid down and out over the shoulders and chest
          const d = collarH - y;
          const stand = Math.min(d, 18);
          const fall = Math.max(0, d - 18);
          const r = R + 6 + fall * 0.55;
          X = r * Math.sin(th);
          Y = Y0 + stand - fall * 0.8;
          Z = r * Math.cos(th) + 10;
        } else {
          X = R * Math.sin(th);
          Y = Y0 + collarH - y;
          Z = R * Math.cos(th) + 10;
        }
      } else if (pr.id.startsWith('sleeveRuffle#')) {
        // a wide ring round the arm just beyond the sleeve end, gathered onto it as it is sewn
        const right = pr.id.endsWith('#R');
        const J = right ? L.armJointR : L.armJointL;
        const d = right ? L.armDirR : L.armDirL;
        const upv = [(right ? 1 : -1) * -d[1], Math.abs(d[0]), 0];
        const t0 = (unroll(panelHalf) - Math.abs(J[0])) / Math.abs(d[0]);
        const along = t0 + sleeveLen + 10 + y;
        const round = pattern.dimensions.sleeveRuffle ?? 600;
        const rho = clear(right, along, round / (2 * Math.PI) + 15 * layer);
        const phi = (2 * Math.PI * x) / round;
        X = J[0] + d[0] * along + rho * Math.cos(phi) * upv[0];
        Y = J[1] + d[1] * along + rho * Math.cos(phi) * upv[1];
        Z = J[2] - rho * Math.sin(phi);
      } else if (pr.id.startsWith('cuff#')) {
        // a closed ring round the arm, just beyond the sleeve end
        const right = pr.id.endsWith('#R');
        const J = right ? L.armJointR : L.armJointL;
        const d = right ? L.armDirR : L.armDirL;
        const upv = [(right ? 1 : -1) * -d[1], Math.abs(d[0]), 0];
        const t0 = (unroll(panelHalf) - Math.abs(J[0])) / Math.abs(d[0]);
        const along = t0 + sleeveLen + y;
        const rho = clear(right, along, cuffBand / (2 * Math.PI));
        const phi = (2 * Math.PI * x) / cuffBand;
        X = J[0] + d[0] * along + rho * Math.cos(phi) * upv[0];
        Y = J[1] + d[1] * along + rho * Math.cos(phi) * upv[1];
        Z = J[2] - rho * Math.sin(phi);
      } else {
        const right = pr.id.endsWith('#R');
        const J = right ? L.armJointR : L.armJointL;
        const d = right ? L.armDirR : L.armDirL;
        // perpendicular to the arm in the XY plane, pointing upward
        const sinA = -d[1];
        const upv = [(right ? 1 : -1) * sinA, Math.abs(d[0]), 0];
        const t0 = (unroll(panelHalf) - Math.abs(J[0])) / Math.abs(d[0]);
        const along = t0 + y;
        const hwv = topHalf + (cuffHalf - topHalf) * (y / sleeveLen);
        const rho = clear(right, along, Math.max(hwv / Math.PI, 20) + 15 * layer);
        const phi = (Math.PI * x) / Math.max(hwv, 1);
        const cx = J[0] + d[0] * along;
        const cy = J[1] + d[1] * along;
        const cz = J[2];
        X = cx + rho * Math.cos(phi) * upv[0];
        Y = cy + rho * Math.cos(phi) * upv[1];
        Z = cz - rho * Math.sin(phi);
      }
      out[3 * k] = X;
      out[3 * k + 1] = Y;
      out[3 * k + 2] = Z;
    }
  }
  return out;
}

/**
 * Pieces drawn freehand (core/drawn.ts) start where the tailor placed them:
 * on the curved sheet in front of or behind the body (the same frame as a
 * drafted bodice), wrapped round the body as a tube, or round an arm as a sleeve.
 * Each starts at its rest size, so nothing snaps in the first frames.
 */
function drawnPlacement(
  pattern: Pattern,
  body: BodyModel,
  Y0: number,
  unroll: (s: number) => number,
  zAt: (X: number) => number,
  clear: (right: boolean, along: number, rho: number) => number,
  layer: number,
) {
  const L = body.landmarks;
  const loops = new Map<string, { loop: Vec2[]; minX: number; maxX: number; minY: number; maxY: number }>();
  const shape = (id: string) => {
    let s = loops.get(id);
    if (!s) {
      const pc = pattern.pieces.find((p) => p.id === id);
      const loop = pc ? sewingLoop(pc) : [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const q of loop) (minX = Math.min(minX, q.x)), (maxX = Math.max(maxX, q.x)), (minY = Math.min(minY, q.y)), (maxY = Math.max(maxY, q.y));
      s = { loop, minX, maxX, minY, maxY };
      loops.set(id, s);
    }
    return s;
  };
  // half the body's width between two heights (body Y, up)
  const torsoHalf = (yTop: number, yBottom: number) => {
    let w = 0;
    for (const st of body.torso) if (st.y <= yTop + 40 && st.y >= yBottom - 40) w = Math.max(w, st.l + st.r);
    return w || Math.max(0, ...body.torso.map((st) => st.l + st.r));
  };
  return (id: string, pl: NonNullable<Pattern['placements']>[string], x: number, y: number): [number, number, number] => {
    const by = y + pl.dy;
    if (pl.zone === 'front' || pl.zone === 'back') {
      const X = unroll(x + pl.dx);
      return [X, Y0 - by, (pl.zone === 'back' ? -1 : 1) * zAt(X)];
    }
    const s = shape(id);
    if (pl.zone === 'around') {
      const W = Math.max(1, s.maxX - s.minX);
      const cx = (s.minX + s.maxX) / 2;
      const R = Math.max(W / (2 * Math.PI), torsoHalf(Y0 - (s.minY + pl.dy), Y0 - (s.maxY + pl.dy)) + 25 + 25 * layer);
      const phi = (x - cx) / R;
      return [R * Math.sin(phi), Y0 - by, R * Math.cos(phi)];
    }
    // a sleeve: each row of the piece is a ring round the arm, its middle on top
    const right = pl.zone === 'armR';
    const J = right ? L.armJointR : L.armJointL;
    const d = right ? L.armDirR : L.armDirL;
    const upv = [(right ? 1 : -1) * -d[1], Math.abs(d[0]), 0];
    const along = 10 + (y - s.minY) + Math.max(0, pl.dy + s.minY);
    const [lo, hi] = spanAt(s.loop, y);
    const hw = Math.max(1, (hi - lo) / 2);
    const rho = clear(right, along, Math.max(hw / Math.PI, 20) + 15 * layer);
    const phi = (Math.PI * (x - (lo + hi) / 2)) / hw;
    return [J[0] + d[0] * along + rho * Math.cos(phi) * upv[0], J[1] + d[1] * along + rho * Math.cos(phi) * upv[1], J[2] - rho * Math.sin(phi)];
  };
}

/** Left and right edge of a piece's outline at height y (piece coordinates). */
function spanAt(loop: Vec2[], y: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) continue;
    const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  if (lo > hi) {
    for (const q of loop) { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); }
  }
  return [lo, hi];
}

/**
 * Trouser legs start already round the body at their rest size: above the
 * crotch each piece is a quarter of an oval round the hips (front piece from
 * the centre front to the side, back piece from the centre back), below it
 * half a tube round its leg (inseam on the inner side, outseam on the outer),
 * blended across the crotch. The inner side of each tube is kept clear of the
 * middle so the two legs never start inside each other.
 */
function trouserPlacement(pattern: Pattern, body: BodyModel) {
  const L = body.landmarks;
  const R = pattern.dimensions.rise ?? 0;
  const loops = new Map<string, Vec2[]>();
  for (const pc of pattern.pieces) if (pc.id.startsWith('leg')) loops.set(pc.id.split('#')[0], sewingLoop(pc));
  const width = (base: string, y: number) => {
    const lp = loops.get(base);
    if (!lp) return [0, 0] as [number, number];
    return spanAt(lp, y);
  };
  const axis = (side: 1 | -1, Y: number): [number, number, number] => {
    const s = side > 0 ? 'R' : 'L';
    const thigh = body.limbs.find((c) => c.name === `thigh${s}`)!;
    const shin = body.limbs.find((c) => c.name === `shin${s}`)!;
    if (Y >= thigh.a[1]) return [thigh.a[0], thigh.a[2], thigh.ra];
    const seg = Y >= thigh.b[1] ? thigh : shin;
    const f = Math.min(1, Math.max(0, (seg.a[1] - Y) / (seg.a[1] - seg.b[1] || 1)));
    return [seg.a[0] + (seg.b[0] - seg.a[0]) * f, seg.a[2] + (seg.b[2] - seg.a[2]) * f, seg.ra + (seg.rb - seg.ra) * f];
  };
  const quarter = (a: number, b: number) => (Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))) / 4;
  return (id: string, x: number, y: number): [number, number, number] => {
    const base = id.split('#')[0];
    const side: 1 | -1 = id.endsWith('#R') ? 1 : -1;
    const zs = base === 'legFront' ? 1 : -1;
    const [xl, xr] = width(base, y);
    const t = Math.min(1, Math.max(0, (x - xl) / (xr - xl || 1)));
    const Y = L.waistY - y;
    // hips: a quarter oval from the centre line (t = 0) to the side (t = 1)
    const st = stationAt(body, Math.max(Y, body.torso[0].y)) ?? body.torso[0];
    const a = st.l + st.r + 25;
    const w = xr - xl;
    let lo = 20, hi = 3 * w;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (quarter(a, mid) < w) lo = mid;
      else hi = mid;
    }
    const b = Math.max((lo + hi) / 2, st.r + 25);
    const psi = (Math.PI / 2) * (1 - t);
    const hip: [number, number, number] = [side * a * Math.cos(psi), Y, zs * b * Math.sin(psi)];
    // leg: half a tube, inseam on the inner side (t = 0), outseam outside (t = 1)
    const [cx, cz, rLeg] = axis(side, Y);
    const [fl, fr] = width('legFront', y);
    const [bl, br] = width('legBack', y);
    const r = Math.max((fr - fl + br - bl) / (2 * Math.PI), rLeg + 15);
    const phi = Math.PI * t;
    let X = cx - side * r * Math.cos(phi);
    if (side * X < 8) X = side * 8;
    const leg: [number, number, number] = [X, Y, cz + zs * r * Math.sin(phi)];
    const k = Math.min(1, Math.max(0, (y - (R - 100)) / 140));
    const sk = k * k * (3 - 2 * k);
    return [hip[0] + (leg[0] - hip[0]) * sk, Y, hip[2] + (leg[2] - hip[2]) * sk];
  };
}

export interface SimStats {
  time: number;
  phase: 'sewing' | 'settling' | 'settled';
  maxSeamGap: number;
  maxPenetration: number;
  meanStretch: number;
  kineticPerVertex: number;
  /** the mannequin is moving into a new pose (the cloth goes with it) */
  posing?: boolean;
}

export class ClothSolver {
  readonly n: number;
  x: Float32Array;
  prev: Float32Array;
  vel: Float32Array;
  invMass: Float32Array;
  restEdge: Float32Array;
  restBend: Float32Array;
  /** long bending pairs: vertices two edges apart along a nearly straight line */
  bend2: Uint32Array;
  restBend2: Float32Array;
  seamRest0: Float32Array;
  time = 0;
  sewDuration = 1.0;
  /** when the cloth last started settling (after sewing, or after the figure changed pose) */
  settleFrom = 1.0;
  gravityRamp = 0.4;
  substeps = 16;
  thickness = 4;
  /** cloth-to-cloth contact; null switches self-collision off */
  self: SelfCollider | null;
  /** vertices pushed by the body in the last substep */
  onBody: Uint8Array;
  /** anchored vertices move from where they start to where they are tied, during sewing */
  pinStart: Float32Array | null = null;
  pinTarget: Float32Array | null = null;
  /** cloth held by the user's hand (drag the fabric in the mirror): a patch pulled towards `target` */
  grab: { centre: number; verts: Uint32Array; w: Float32Array; target: Float32Array } | null = null;
  private nrm = [0, 0, 0];

  constructor(
    readonly mesh: ClothMesh,
    init: Float32Array,
    public body: BodyModel,
    public fabric: FabricPhysics,
  ) {
    ensureSdf(body);
    this.n = mesh.vertexCount;
    this.x = new Float32Array(init);
    this.prev = new Float32Array(init);
    this.vel = new Float32Array(this.n * 3);
    // vertex masses from rest triangle areas
    const mass = new Float32Array(this.n);
    const r = mesh.rest2D;
    const t = mesh.triangles;
    for (let k = 0; k < t.length; k += 3) {
      const a = t[k], b = t[k + 1], c = t[k + 2];
      const area = Math.abs((r[2 * b] - r[2 * a]) * (r[2 * c + 1] - r[2 * a + 1]) - (r[2 * c] - r[2 * a]) * (r[2 * b + 1] - r[2 * a + 1])) / 2;
      const m = (area * 1e-6 * fabric.density) / 3; // kg
      mass[a] += m;
      mass[b] += m;
      mass[c] += m;
    }
    this.invMass = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) this.invMass[i] = mass[i] > 0 ? 1 / mass[i] : 0;
    // anchored edges (a wrapper's tied top) are held, not simulated
    for (const i of mesh.pinned ?? []) this.invMass[i] = 0;
    this.tieTargets();
    const restLen = (i: number, j: number) => Math.hypot(r[2 * i] - r[2 * j], r[2 * i + 1] - r[2 * j + 1]);
    const e = mesh.edges;
    this.restEdge = new Float32Array(e.length / 2);
    for (let k = 0; k < e.length; k += 2) this.restEdge[k / 2] = restLen(e[k], e[k + 1]);
    const bd = mesh.bends;
    this.restBend = new Float32Array(bd.length / 2);
    for (let k = 0; k < bd.length; k += 2) this.restBend[k / 2] = restLen(bd[k], bd[k + 1]);
    // Distance constraints across one edge barely resist a gentle curve (the
    // length change is second order in the angle), so stiff and soft fabrics
    // ended up hanging alike. Pairs two edges apart along a straight line give
    // bending a longer lever and let the fabric presets differ visibly.
    const nb: number[][] = Array.from({ length: this.n }, () => []);
    for (let k = 0; k < e.length; k += 2) {
      nb[e[k]].push(e[k + 1]);
      nb[e[k + 1]].push(e[k]);
    }
    const b2: number[] = [];
    for (let i = 0; i < this.n; i++)
      for (const j of nb[i])
        for (const k of nb[j]) {
          if (k <= i) continue;
          if (restLen(i, k) > 0.97 * (restLen(i, j) + restLen(j, k))) b2.push(i, k);
        }
    this.bend2 = new Uint32Array(b2);
    this.restBend2 = new Float32Array(b2.length / 2);
    for (let k = 0; k < b2.length; k += 2) this.restBend2[k / 2] = restLen(b2[k], b2[k + 1]);
    const s = mesh.seamPairs;
    this.seamRest0 = new Float32Array(s.length / 2);
    for (let k = 0; k < s.length; k += 2) this.seamRest0[k / 2] = this.dist(s[k], s[k + 1]);
    this.self = new SelfCollider(mesh, this.x, 5);
    this.onBody = new Uint8Array(this.n);
  }

  /**
   * A wrapper's top edge starts loose round the hips and is drawn in to the
   * waist while the garment is sewn, as if tied: each point keeps its direction
   * from the body's centre and moves to a ring just outside the waist (the
   * avatar's waist section), keeping the gap between wrapped layers. The cloth
   * at the top gathers, as a tied wrapper does.
   */
  private tieTargets() {
    const pins = this.mesh.pinned;
    if (!pins || !pins.length) return;
    const L = this.body.landmarks;
    const st = stationAt(this.body, L.waistY) ?? this.body.torso[0];
    const a = st.l + st.r + 8;
    const b = st.r + 8;
    const start = new Float32Array(pins.length * 3);
    const target = new Float32Array(pins.length * 3);
    let rMin = Infinity;
    for (const i of pins) rMin = Math.min(rMin, Math.hypot(this.x[3 * i], this.x[3 * i + 2]));
    pins.forEach((i, j) => {
      const X = this.x[3 * i], Z = this.x[3 * i + 2];
      start.set([X, this.x[3 * i + 1], Z], 3 * j);
      const phi = Math.atan2(X, Z);
      const rho = 1 / Math.hypot(Math.sin(phi) / a, Math.cos(phi) / b);
      // a wrapper keeps the gap between its wrapped layers; a drawstring waist goes to the ring
      const wrapped = /(^|:)wrapper$/.test(this.mesh.pieces[this.mesh.pieceOf[i]]?.id ?? '');
      let R = rho + (Math.hypot(X, Z) - rMin);
      if (!wrapped) {
        // just outside the waist's stadium section in this direction
        let lo = 0, hi = 1000;
        for (let it = 0; it < 40; it++) {
          const mid = (lo + hi) / 2;
          const px = mid * Math.sin(phi), pz = mid * Math.cos(phi);
          const qx = Math.max(-st.l, Math.min(st.l, px));
          if (Math.hypot(px - qx, pz) < st.r + 10) lo = mid;
          else hi = mid;
        }
        R = hi;
      }
      target.set([R * Math.sin(phi), L.waistY, R * Math.cos(phi)], 3 * j);
    });
    this.pinStart = start;
    this.pinTarget = target;
  }

  private dist(i: number, j: number) {
    const x = this.x;
    return Math.hypot(x[3 * i] - x[3 * j], x[3 * i + 1] - x[3 * j + 1], x[3 * i + 2] - x[3 * j + 2]);
  }

  setBody(body: BodyModel) {
    this.body = body;
  }

  /** the body moved (a new pose): settle again */
  restartSettle() {
    this.settleFrom = this.time;
  }

  setFabric(f: FabricPhysics) {
    const ratio = this.fabric.density / f.density;
    for (let i = 0; i < this.n; i++) this.invMass[i] *= ratio;
    this.fabric = f;
  }

  /**
   * Take hold of the cloth at vertex `v` (the user pressed on the fabric in the
   * mirror). The point under the hand follows `target`; the cloth around it,
   * within `radius` mm on the same piece, follows less the further away it is,
   * as a pinch of fabric between the fingers does.
   */
  startGrab(v: number, target: ArrayLike<number>, radius = 70) {
    if (v < 0 || v >= this.n || this.invMass[v] === 0 || this.time < this.sewDuration) return;
    const r = this.mesh.rest2D;
    const piece = this.mesh.pieceOf[v];
    const pr = this.mesh.pieces[piece];
    const verts: number[] = [];
    const w: number[] = [];
    for (let i = pr.start; i < pr.start + pr.count; i++) {
      if (this.invMass[i] === 0) continue;
      const d = Math.hypot(r[2 * i] - r[2 * v], r[2 * i + 1] - r[2 * v + 1]);
      if (d >= radius) continue;
      const k = 1 - d / radius;
      verts.push(i);
      w.push(k * k * (3 - 2 * k));
    }
    this.grab = { centre: v, verts: new Uint32Array(verts), w: new Float32Array(w), target: new Float32Array([target[0], target[1], target[2]]) };
    this.restartSettle();
  }

  moveGrab(target: ArrayLike<number>) {
    if (!this.grab) return;
    this.grab.target.set([target[0], target[1], target[2]]);
    this.restartSettle();
  }

  /** let go: the cloth settles from where it was left (friction on the body keeps much of the new drape) */
  release() {
    if (!this.grab) return;
    // let go gently: no fling from the last pull
    for (const i of this.grab.verts) for (let c = 0; c < 3; c++) (this.vel[3 * i + c] = 0), (this.prev[3 * i + c] = this.x[3 * i + c]);
    this.grab = null;
    this.restartSettle();
  }

  private solveGrab() {
    const g = this.grab;
    if (!g) return;
    const x = this.x;
    const c = g.centre;
    const dx = g.target[0] - x[3 * c], dy = g.target[1] - x[3 * c + 1], dz = g.target[2] - x[3 * c + 2];
    for (let k = 0; k < g.verts.length; k++) {
      const i = g.verts[k];
      const w = g.w[k];
      x[3 * i] += dx * w;
      x[3 * i + 1] += dy * w;
      x[3 * i + 2] += dz * w;
    }
  }

  get phase(): SimStats['phase'] {
    if (this.time < this.sewDuration) return 'sewing';
    return this.time < Math.max(this.sewDuration, this.settleFrom) + 4 ? 'settling' : 'settled';
  }

  private solveDistance(i: number, j: number, rest: number, alphaTilde: number) {
    const x = this.x;
    const wi = this.invMass[i];
    const wj = this.invMass[j];
    const w = wi + wj;
    if (w === 0) return;
    const dx = x[3 * i] - x[3 * j];
    const dy = x[3 * i + 1] - x[3 * j + 1];
    const dz = x[3 * i + 2] - x[3 * j + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-9) return;
    const C = d - rest;
    const dl = -C / (w + alphaTilde);
    const sx = (dx / d) * dl;
    const sy = (dy / d) * dl;
    const sz = (dz / d) * dl;
    x[3 * i] += sx * wi;
    x[3 * i + 1] += sy * wi;
    x[3 * i + 2] += sz * wi;
    x[3 * j] -= sx * wj;
    x[3 * j + 1] -= sy * wj;
    x[3 * j + 2] -= sz * wj;
  }

  /** Advance by frameDt seconds of simulated time. */
  step(frameDt = 1 / 60) {
    const h = frameDt / this.substeps;
    const n = this.n;
    const x = this.x;
    const prev = this.prev;
    const vel = this.vel;
    const f = this.fabric;
    const e = this.mesh.edges;
    const bd = this.mesh.bends;
    const sp = this.mesh.seamPairs;
    // compliance is in m/N; positions are mm, masses kg => scale to mm/N
    const aS = (f.stretchCompliance * 1000) / (h * h);
    const aB = (f.bendCompliance * 1000) / (h * h);
    // held cloth keeps the drape awake
    if (this.grab) this.settleFrom = this.time;
    for (let s = 0; s < this.substeps; s++) {
      const t = this.time;
      const sewing = t < this.sewDuration;
      const gScale = sewing ? 0 : Math.min(1, (t - this.sewDuration) / this.gravityRamp);
      const g = -9810 * gScale;
      // once settled, damp harder so residual solver jitter dies out
      const settled = t > Math.max(this.sewDuration, this.settleFrom) + 4;
      const damp = Math.max(0, 1 - (sewing ? 12 : settled ? Math.max(f.damping, 6) : f.damping) * h);
      if (this.pinStart && this.pinTarget) {
        const k = Math.min(1, t / (this.sewDuration * 0.8));
        const P = this.pinStart, T = this.pinTarget, pins = this.mesh.pinned!;
        for (let j = 0; j < pins.length; j++)
          for (let c = 0; c < 3; c++) x[3 * pins[j] + c] = P[3 * j + c] + (T[3 * j + c] - P[3 * j + c]) * k;
      }
      for (let i = 0; i < n; i++) {
        if (this.invMass[i] === 0) {
          // held vertices (an anchored edge) stay where they are
          vel[3 * i] = vel[3 * i + 1] = vel[3 * i + 2] = 0;
          prev[3 * i] = x[3 * i];
          prev[3 * i + 1] = x[3 * i + 1];
          prev[3 * i + 2] = x[3 * i + 2];
          continue;
        }
        vel[3 * i + 1] += g * h;
        vel[3 * i] *= damp;
        vel[3 * i + 1] *= damp;
        vel[3 * i + 2] *= damp;
        prev[3 * i] = x[3 * i];
        prev[3 * i + 1] = x[3 * i + 1];
        prev[3 * i + 2] = x[3 * i + 2];
        x[3 * i] += vel[3 * i] * h;
        x[3 * i + 1] += vel[3 * i + 1] * h;
        x[3 * i + 2] += vel[3 * i + 2] * h;
      }
      const sewF = sewing ? Math.max(0, 1 - t / (this.sewDuration * 0.8)) : 0;
      for (let k = 0; k < sp.length; k += 2) this.solveDistance(sp[k], sp[k + 1], this.seamRest0[k / 2] * sewF, 0);
      for (let k = 0; k < e.length; k += 2) this.solveDistance(e[k], e[k + 1], this.restEdge[k / 2], aS);
      for (let k = 0; k < bd.length; k += 2) this.solveDistance(bd[k], bd[k + 1], this.restBend[k / 2], aB);
      const b2 = this.bend2;
      for (let k = 0; k < b2.length; k += 2) this.solveDistance(b2[k], b2[k + 1], this.restBend2[k / 2], aB);
      // seams again so they stay closed against stretch corrections
      for (let k = 0; k < sp.length; k += 2) this.solveDistance(sp[k], sp[k + 1], this.seamRest0[k / 2] * sewF, 0);
      // the hand, before contacts: cloth pulled into the body stops at its surface
      if (this.grab) this.solveGrab();
      // cloth against cloth first; the body is solved last so it always wins
      // where the two disagree (front and back pressed together between the legs)
      if (this.self) this.self.solve(x, this.invMass, prev, this.onBody);
      // collisions + friction
      const mu = f.friction;
      const nr = this.nrm;
      for (let i = 0; i < n; i++) {
        const pen = collide(this.body, x, 3 * i, this.thickness, nr);
        this.onBody[i] = pen > 0 ? 1 : 0;
        if (pen > 0) {
          const dx = x[3 * i] - prev[3 * i];
          const dy = x[3 * i + 1] - prev[3 * i + 1];
          const dz = x[3 * i + 2] - prev[3 * i + 2];
          const dn = dx * nr[0] + dy * nr[1] + dz * nr[2];
          const tx = dx - dn * nr[0];
          const ty = dy - dn * nr[1];
          const tz = dz - dn * nr[2];
          x[3 * i] -= tx * mu;
          x[3 * i + 1] -= ty * mu;
          x[3 * i + 2] -= tz * mu;
        }
      }
      for (let i = 0; i < 3 * n; i++) vel[i] = (x[i] - prev[i]) / h;
      this.time += h;
    }
  }

  stats(): SimStats {
    const sp = this.mesh.seamPairs;
    let maxGap = 0;
    for (let k = 0; k < sp.length; k += 2) maxGap = Math.max(maxGap, this.dist(sp[k], sp[k + 1]));
    let maxPen = 0;
    const tmp = new Float32Array(3);
    for (let i = 0; i < this.n; i++) {
      tmp[0] = this.x[3 * i];
      tmp[1] = this.x[3 * i + 1];
      tmp[2] = this.x[3 * i + 2];
      maxPen = Math.max(maxPen, collide(this.body, tmp, 0, 0));
    }
    const e = this.mesh.edges;
    let stretch = 0;
    for (let k = 0; k < e.length; k += 2) stretch += this.dist(e[k], e[k + 1]) / this.restEdge[k / 2] - 1;
    let ke = 0;
    for (let i = 0; i < 3 * this.n; i++) ke += this.vel[i] * this.vel[i];
    return {
      time: this.time,
      phase: this.phase,
      maxSeamGap: maxGap,
      maxPenetration: maxPen,
      meanStretch: stretch / (e.length / 2),
      kineticPerVertex: Math.sqrt(ke / this.n),
    };
  }
}
