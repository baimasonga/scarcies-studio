// Bundled assets. All artwork here was drawn in code for this project
// (see ASSETS.md); nothing is downloaded at runtime.
import sunburst from './fabrics/sunburst-wax.svg?raw';
import indigo from './fabrics/indigo-resist.svg?raw';
import stripe from './fabrics/strip-stripe.svg?raw';
import medallion from './motifs/medallion.svg?raw';
import braid from './motifs/gold-braid.svg?raw';
import type { Asset } from '../core/project';

const svgUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;
const dims = (svg: string) => {
  const w = Number(/width="(\d+)"/.exec(svg)?.[1] ?? 100);
  const h = Number(/height="(\d+)"/.exec(svg)?.[1] ?? 100);
  return { widthPx: w, heightPx: h };
};
const mk = (id: string, name: string, kind: Asset['kind'], svg: string): Asset => ({
  id,
  name,
  kind,
  mime: 'image/svg+xml',
  dataUrl: svgUrl(svg),
  ...dims(svg),
  origin: 'Scarcies Studio bundled artwork, drawn in code (scripts/make-assets.py)',
  license: 'Project-owned; free to redistribute with the app',
});

export const BUNDLED_ASSETS: Asset[] = [
  mk('fabric:sunburst-wax', 'Sunburst wax print', 'fabric', sunburst),
  mk('fabric:indigo-resist', 'Indigo resist', 'fabric', indigo),
  mk('fabric:strip-stripe', 'Strip-woven stripe', 'fabric', stripe),
  mk('motif:medallion', 'Embroidered medallion', 'motif', medallion),
  mk('trim:gold-braid', 'Gold braid', 'trim', braid),
];
