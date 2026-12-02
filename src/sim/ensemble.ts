// Every garment of a project worn at once: each is drafted and placed on its
// own (inner garments first, each layer starting a little further out), then
// the meshes are joined so cloth contact works between garments.

import { Pattern } from '../core/pattern';
import { BodyModel } from './body';
import { ClothMesh, buildClothMesh, mergeMeshes } from './clothMesh';
import { initialPlacement } from './solver';

export interface WornLayer {
  prefix: string;
  pattern: Pattern;
}

export function dressLayers(layers: WornLayer[], body: BodyModel, spacing = 30): { mesh: ClothMesh; initial: Float32Array } {
  const built = layers.map((l, layer) => {
    const mesh = buildClothMesh(l.pattern, spacing);
    return { prefix: l.prefix, mesh, initial: initialPlacement(l.pattern, mesh, body, layer) };
  });
  if (built.length === 1 && !built[0].prefix) return { mesh: built[0].mesh, initial: built[0].initial };
  const mesh = mergeMeshes(built);
  const initial = new Float32Array(mesh.vertexCount * 3);
  let off = 0;
  for (const b of built) {
    initial.set(b.initial, off);
    off += b.initial.length;
  }
  return { mesh, initial };
}
