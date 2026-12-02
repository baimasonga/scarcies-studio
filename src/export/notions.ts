// Notions for the tech sheet: how much of each trim to buy, and the
// embroidery to commission (size, place, stitches and thread colours).

import { Pattern } from '../core/pattern';
import { Project } from '../core/project';
import { polylineLength } from '../core/geometry';
import { basePieceId, EDGE_NAMES } from '../core/tools';
import { embroideryById } from '../library';

export interface TrimNeed {
  assetId: string;
  name: string;
  widthMm: number;
  /** where it goes, e.g. "front neckline" */
  spots: string[];
  /** finished length along the edges, every piece cut counted */
  lengthMm: number;
  /** length plus 5% and 10 cm for joins and turning ends, rounded up to 10 cm */
  buyMm: number;
}

/** One line per trim (and width): the edges it goes on and the length to buy. */
export function trimNeeds(project: Project, pattern: Pattern): TrimNeed[] {
  const out = new Map<string, TrimNeed>();
  for (const t of project.trims) {
    // a trim on "sleeve" goes on both sleeves; on "front" on the one front
    const pieces = pattern.pieces.filter((p) => !p.flatOnly && (p.id === t.pieceId || basePieceId(p.id) === t.pieceId));
    let len = 0;
    for (const p of pieces) {
      const e = p.edges.find((x) => x.id === t.edgeId);
      if (e) len += polylineLength(e.points);
    }
    if (!len) continue;
    const key = `${t.assetId}|${t.widthMm}`;
    const need = out.get(key) ?? { assetId: t.assetId, name: project.assets[t.assetId]?.name ?? t.assetId, widthMm: t.widthMm, spots: [], lengthMm: 0, buyMm: 0 };
    const edge = (EDGE_NAMES[t.edgeId] ?? t.edgeId).replace(/ \(.*\)$/, '').toLowerCase();
    const spot = `${edge.startsWith(t.pieceId) ? edge : `${t.pieceId} ${edge}`}${pieces.length > 1 ? ` x${pieces.length}` : ''}`;
    if (!need.spots.includes(spot)) need.spots.push(spot);
    need.lengthMm += len;
    out.set(key, need);
  }
  for (const n of out.values()) n.buyMm = Math.ceil((n.lengthMm * 1.05 + 100) / 100) * 100;
  return [...out.values()];
}

export interface EmbroideryNote {
  name: string;
  pieceId: string;
  widthMm: number;
  heightMm: number;
  /** centre, piece coordinates: across from centre front or back, down from the shoulder */
  x: number;
  y: number;
  /** stitches, when it is a library embroidery design */
  stitch?: string;
  /** thread colours (hex), the cloth colour left out */
  threads: string[];
}

/** Every placed motif that is embroidery (library embroidery, or a motif from the Embroidery family). */
export function embroideryNotes(project: Project): EmbroideryNote[] {
  return project.motifs
    .filter((m) => !m.hidden)
    .map((m) => {
      const a = project.assets[m.assetId];
      const design = a?.recipe?.library === 'embroidery' ? embroideryById(a.recipe.designId) : undefined;
      return {
        name: a?.name ?? m.assetId,
        pieceId: m.pieceId,
        widthMm: m.widthMm,
        heightMm: a ? Math.round((m.widthMm * a.heightPx) / a.widthPx) : m.widthMm,
        x: Math.round(m.x),
        y: Math.round(m.y),
        stitch: design?.stitch,
        threads: design ? (a!.recipe!.colors ?? []).slice(1) : [],
      };
    })
    .filter((e) => e.stitch);
}
