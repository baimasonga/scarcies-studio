// Each pattern piece painted with its fabric, motifs and trims: for the cutting
// mat (this garment) and for the 3D mirror (every garment worn, under its prefix).
import { useEffect, useState } from 'react';
import { Project, draftProject, wornGarments } from '../../core/project';
import type { Pattern } from '../../core/pattern';
import { BakedPiece, bakePiece, loadAssetImages } from '../../render/texture';

export function useBakedPieces(project: Project, pattern: Pattern, worn: ReturnType<typeof wornGarments>, active: number) {
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [baked, setBaked] = useState<Map<string, BakedPiece>>(new Map());
  const [bakedUrls, setBakedUrls] = useState<Map<string, string>>(new Map());
  const [bakedAll, setBakedAll] = useState<Map<string, BakedPiece>>(new Map());

  useEffect(() => {
    let live = true;
    loadAssetImages(project.assets).then((m) => live && setImages(m));
    return () => {
      live = false;
    };
  }, [project.assets]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const b = new Map<string, BakedPiece>();
      const urls = new Map<string, string>();
      for (const piece of pattern.pieces) {
        const bp = bakePiece(piece, project, images, 1);
        b.set(piece.id, bp);
        urls.set(piece.id, bp.canvas.toDataURL('image/jpeg', 0.85));
      }
      setBaked(b);
      setBakedUrls(urls);
      // the 3D view wears every garment: bake the others' pieces too, under their prefixes
      const all = new Map<string, BakedPiece>();
      for (const w of worn) {
        if (w.index === active) {
          for (const [k, bp] of b) all.set(w.prefix + k, bp);
          continue;
        }
        for (const piece of draftProject(w.view).pieces) all.set(w.prefix + piece.id, bakePiece(piece, w.view, images, 1));
      }
      setBakedAll(all);
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern, project.fabric, project.pieceFabrics, project.motifs, project.trims, project.textureLayers, project.layerOrder, images, worn, active]);

  return { baked, bakedUrls, bakedAll };
}
