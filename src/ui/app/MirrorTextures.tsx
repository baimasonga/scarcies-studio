// The texture layer drawer of the fitting mirror: pick a piece (or click it on
// the garment) and edit its layers while watching the drape, as in a 3D
// product editor's layer list beside the model.
import type { Selection } from '../Canvas';
import type { InspectorCtx } from '../inspector/context';
import { renderInspector } from '../inspector';
import { textureStack } from '../inspector/TextureInspector';

interface Props {
  ctx: InspectorCtx;
  selection: Selection;
  pieceId: string;
  /** pieces of the garment being designed: base id and name */
  pieces: [string, string][];
  onPiece(id: string): void;
  onClose(): void;
}

export function MirrorTextures({ ctx, selection, pieceId, pieces, onPiece, onClose }: Props) {
  const layerSel = selection.kind === 'texture' || selection.kind === 'motif' || selection.kind === 'trim';
  return (
    <aside className="mirror-tex" aria-label="Texture layers" data-testid="mirror-textures" onPointerDown={(e) => e.stopPropagation()}>
      <header>
        <select value={pieceId} onChange={(e) => onPiece(e.target.value)} aria-label="Piece" data-testid="mirror-tex-piece" title="The piece whose layers you edit. Or click a piece on the garment.">
          {pieces.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {layerSel && (
          <button className="mh-icon" onClick={() => onPiece(pieceId)} title="Back to the piece's layers" aria-label="Back to the layers" data-testid="mirror-tex-back">
            ‹
          </button>
        )}
        <button className="mh-icon" onClick={onClose} aria-label="Close the texture layers" title="Close">
          ×
        </button>
      </header>
      <div className="mirror-tex-body">{layerSel ? renderInspector(ctx, selection) : textureStack(ctx, pieceId)}</div>
    </aside>
  );
}
