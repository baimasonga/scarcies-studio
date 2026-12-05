// The Properties panel: what is selected, and its settings.
import type { Selection } from '../Canvas';
import type { InspectorCtx } from './context';
import { clientInspector } from './ClientInspector';
import { blockInspector } from './BlockInspector';
import { fabricInspector } from './FabricInspector';
import { pieceInspector, alterationInspector, motifInspector, trimInspector } from './LayerInspectors';
import { textureInspector } from './TextureInspector';
import { nodeInspector, edgeInspector, dartInspector } from './ShapeInspectors';
import { drawnInspector } from './DrawnInspector';
import { isDrawnId } from '../../core/drawn';

export type { InspectorCtx } from './context';

export function renderInspector(ctx: InspectorCtx, s: Selection) {
  if (s.kind === 'client') return clientInspector(ctx);
  if (s.kind === 'block') return blockInspector(ctx);
  if (s.kind === 'fabric') return fabricInspector(ctx);
  if (s.kind === 'piece' && isDrawnId(s.id) && ctx.project.drawn?.pieces.some((x) => x.id === s.id))
    return (
      <>
        {drawnInspector(ctx, s.id)}
        {pieceInspector(ctx, s, true)}
      </>
    );
  if (s.kind === 'piece') return pieceInspector(ctx, s);
  if (s.kind === 'alteration') return alterationInspector(ctx, s);
  if (s.kind === 'motif') return motifInspector(ctx, s);
  if (s.kind === 'node') return nodeInspector(ctx, s.piece, s.key);
  if (s.kind === 'edge') return edgeInspector(ctx, s.piece, s.edge);
  if (s.kind === 'dart') return dartInspector(ctx, s.piece, s.id);
  if (s.kind === 'texture') return textureInspector(ctx, s);
  return trimInspector(ctx, s);
}
