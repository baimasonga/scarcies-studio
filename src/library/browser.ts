// Library helpers that need the webview (canvas, images, local storage).

import type { Asset } from '../core/project';
import { colorKey, libraryColourway, EMPTY_USER_LIBRARY, USER_LIBRARY_FORMAT } from './index';
import { gradientMap, extractPalette } from './recolour';
import { Palette, UserLibrary } from './types';
import { BlockLibrary, BLOCKS_FORMAT, serializeBlocks } from '../core/blocks';
import { appStore } from '../storage/store';

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read the image'));
    img.src = src;
  });
}

async function toCanvas(src: string, maxPx: number) {
  const img = await loadImg(src);
  const w0 = img.naturalWidth || img.width || 400;
  const h0 = img.naturalHeight || img.height || 400;
  const s = Math.min(1, maxPx / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * s));
  canvas.height = Math.max(1, Math.round(h0 * s));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

/**
 * Colourway of any fabric or motif asset. Library designs are redrawn in the
 * palette; anything else (photos, imported images) gets a gradient map of its
 * original image, so colourways never stack on top of each other.
 */
export async function recolourAsset(asset: Asset, palette: Palette, findAsset: (id: string) => Asset | undefined, user: UserLibrary = EMPTY_USER_LIBRARY): Promise<Asset> {
  const redrawn = libraryColourway(asset, palette, user);
  if (redrawn) return redrawn;
  const source = (asset.recipe?.sourceAssetId && findAsset(asset.recipe.sourceAssetId)) || asset;
  const { canvas, ctx } = await toCanvas(source.dataUrl, 1600);
  const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
  gradientMap(im.data, palette.colors);
  ctx.putImageData(im, 0, 0);
  const baseName = source.name.replace(/ · .*$/, '');
  return {
    id: `cw:${source.id}@${palette.id}~${colorKey(palette.colors)}`,
    name: `${baseName} · ${palette.name}`,
    kind: source.kind,
    mime: 'image/png',
    dataUrl: canvas.toDataURL('image/png'),
    widthPx: canvas.width,
    heightPx: canvas.height,
    origin: `Colourway of "${source.name}" (${source.origin})`,
    license: source.license,
    recipe: { library: 'recolour', sourceAssetId: source.id, paletteId: palette.id, paletteName: palette.name, colors: [...palette.colors], materialId: asset.recipe?.materialId },
  };
}

/** The original of a colourway, if it is still at hand. */
export function originalOf(asset: Asset, findAsset: (id: string) => Asset | undefined): Asset | undefined {
  return asset.recipe?.sourceAssetId ? findAsset(asset.recipe.sourceAssetId) : undefined;
}

export async function paletteFromImage(dataUrl: string, k = 5): Promise<string[]> {
  const { canvas, ctx } = await toCanvas(dataUrl, 200);
  return extractPalette(ctx.getImageData(0, 0, canvas.width, canvas.height).data, k);
}

/** Shrinks a photo for the user library (keeps it well under storage limits). */
export async function shrinkImage(dataUrl: string, maxPx = 1200): Promise<{ dataUrl: string; width: number; height: number }> {
  const { canvas } = await toCanvas(dataUrl, maxPx);
  const isPng = dataUrl.startsWith('data:image/png') || dataUrl.startsWith('data:image/svg');
  return { dataUrl: isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height };
}

/** Turns a photo a quarter turn (clockwise), so an upright strip runs left to right. */
export async function turnImage(dataUrl: string): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight;
  canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, 0, 0);
  const isPng = dataUrl.startsWith('data:image/png');
  return { dataUrl: isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88), width: canvas.width, height: canvas.height };
}

// ---------- user library storage ----------
// Kept in the webview's local storage on this computer (WebView2 keeps it in
// the app's data folder). Export/import a library file to move or back it up.

const KEY = 'scarcies-studio.user-library.v1';

export function loadUserLibrary(): UserLibrary {
  try {
    const raw = JSON.parse(appStore().get(KEY) ?? 'null');
    if (raw && raw.format === USER_LIBRARY_FORMAT)
      return { version: 1, palettes: raw.palettes ?? [], prints: raw.prints ?? [], motifs: raw.motifs ?? [], trims: raw.trims ?? [] };
  } catch {
    /* unreadable: start empty */
  }
  return { ...EMPTY_USER_LIBRARY };
}

/** Returns an error message if the library could not be stored. */
export function storeUserLibrary(lib: UserLibrary): string | null {
  try {
    appStore().set(KEY, JSON.stringify({ format: USER_LIBRARY_FORMAT, ...lib }));
    return null;
  } catch (e) {
    return `Your library could not be saved on this computer (${(e as Error).name}). Remove some large photos, or export the library to a file.`;
  }
}

// ---------- workshop blocks storage ----------

const BLOCKS_KEY = 'scarcies-studio.blocks.v1';

export function loadBlocks(): BlockLibrary {
  try {
    const raw = JSON.parse(appStore().get(BLOCKS_KEY) ?? 'null');
    if (raw && raw.format === BLOCKS_FORMAT && Array.isArray(raw.blocks)) return { version: 1, blocks: raw.blocks };
  } catch {
    /* unreadable: start empty */
  }
  return { version: 1, blocks: [] };
}

/** Returns an error message if the blocks could not be stored. */
export function storeBlocks(lib: BlockLibrary): string | null {
  try {
    appStore().set(BLOCKS_KEY, serializeBlocks(lib));
    return null;
  } catch (e) {
    return `Your workshop blocks could not be saved on this computer (${(e as Error).name}). Export them to a file.`;
  }
}
