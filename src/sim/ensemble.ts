// Every garment of a project worn at once: each is drafted and placed on its
// own (inner garments first, each layer starting a little further out), then
// the meshes are joined so cloth contact works between garments.

import { Pattern } from '../core/pattern';
import { BodyModel } from './body';
import { ClothMesh, buildClothMesh, mergeMeshes } from './clothMesh';
import { addSleeveReach, emptyReach, initialPlacement } from './solver';

export interface WornLayer {
  prefix: string;
  pattern: Pattern;
}

export function dressLayers(layers: WornLayer[], body: BodyModel, spacing = 30): { mesh: ClothMesh; initial: Float32Array } {
  // each garment's sleeves start outside the sleeves of every garment beneath
  const reach = emptyReach();
  const built = layers.map((l, layer) => {
    const mesh = buildClothMesh(l.pattern, spacing);
    const initial = initialPlacement(l.pattern, mesh, body, layer, layer ? reach : null);
    addSleeveReach(reach, mesh, initial, body);
    return { prefix: l.prefix, mesh, initial };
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
