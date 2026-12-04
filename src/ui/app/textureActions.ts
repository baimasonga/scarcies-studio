// Actions on the texture layer stacks (src/core/textureLayers.ts): add, change,
// reorder and delete layers, and set the look (opacity, blend, relief, shine)
// of any entry, motifs and trims included. Each is one undo step.
import type { MutableRefObject } from 'react';
import type { Asset, Project } from '../../core/project';
import { newId } from '../../core/layers';
import { BlendMode, Band, TextureLayer, TextureLayerKind, moveInStack, newTextureLayer, pieceStack, placeInStack, pruneOrder, TEXTURE_KINDS } from '../../core/textureLayers';
import { basePieceId } from '../../core/tools';
import type { Selection } from '../Canvas';
import { PIECE_NAMES } from './helpers';

export type EntryRef = { kind: 'motif' | 'trim' | 'layer'; id: string };
export interface LookFields {
  hidden?: boolean;
  opacity?: number;
  blend?: BlendMode;
  relief?: number;
  shine?: number;
}

export interface TextureActions {
  add(kind: TextureLayerKind, pieceId: string, opts?: { assetId?: string; band?: Band }): void;
  set(id: string, fn: (l: TextureLayer) => void, label: string, key?: string): void;
  /** opacity, blend, relief, shine or visibility of any entry */
  look(e: EntryRef, fields: LookFields, label: string, key?: string): void;
  move(pieceId: string, id: string, dir: 1 | -1): void;
  remove(id: string): void;
}

type Update = (fn: (p: Project) => Project, label?: string, key?: string) => void;

export function textureActions(update: Update, setSelection: (s: Selection) => void, projectRef: MutableRefObject<Project>, findAsset: (id: string) => Asset | undefined, defaultPrint: () => Asset | undefined): TextureActions {
  const pieceName = (id: string) => PIECE_NAMES[basePieceId(id)] ?? id;
  return {
    add(kind, pieceId, opts = {}) {
      const id = newId('tx');
      const base = basePieceId(pieceId);
      const asset = kind === 'print' ? (opts.assetId ? findAsset(opts.assetId) : defaultPrint()) : undefined;
      update((p) => {
        const l = newTextureLayer(kind, base, id, { assetId: asset?.id, repeatWidthMm: asset?.recipe?.repeatMm, band: opts.band });
        if (asset) {
          p.assets[asset.id] = asset;
          l.name = asset.name;
        }
        p.textureLayers = [...(p.textureLayers ?? []), l];
        // prints and dyes go just above the fabric, under the motifs; stitching goes on top
        if (kind !== 'stitch') placeInStack(p, base, id, 0);
        else placeInStack(p, base, id, pieceStack(p, base).length);
        return p;
      }, `${TEXTURE_KINDS.find((k) => k.id === kind)!.label} layer on the ${pieceName(base).toLowerCase()}`);
      setSelection({ kind: 'texture', id });
    },
    set(id, fn, label, key) {
      update(
        (p) => {
          const l = p.textureLayers?.find((x) => x.id === id);
          if (l) {
            fn(l);
            if (l.kind === 'print' && l.assetId && !p.assets[l.assetId]) {
              const a = findAsset(l.assetId);
              if (a) p.assets[a.id] = a;
            }
          }
          return p;
        },
        label,
        key,
      );
    },
    look(e, fields, label, key) {
      update(
        (p) => {
          const x = e.kind === 'motif' ? p.motifs.find((m) => m.id === e.id) : e.kind === 'trim' ? p.trims.find((t) => t.id === e.id) : p.textureLayers?.find((l) => l.id === e.id);
          if (!x) return p;
          for (const [k, v] of Object.entries(fields) as [keyof LookFields, unknown][]) {
            if (k === 'hidden' && 'visible' in x) (x as TextureLayer).visible = !v;
            else (x as unknown as Record<string, unknown>)[k] = v;
          }
          return p;
        },
        label,
        key,
      );
    },
    move(pieceId, id, dir) {
      update((p) => moveInStack(p, pieceId, id, dir), dir > 0 ? 'Layer moved up' : 'Layer moved down');
    },
    remove(id) {
      const l = projectRef.current.textureLayers?.find((x) => x.id === id);
      update((p) => {
        p.textureLayers = (p.textureLayers ?? []).filter((x) => x.id !== id);
        return pruneOrder(p);
      }, `Deleted the ${l?.name ?? 'texture'} layer`);
      setSelection(l ? { kind: 'piece', id: l.pieceId } : { kind: 'fabric' });
    },
  };
}
