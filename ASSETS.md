# Bundled assets and their origins

Everything the app needs at runtime is bundled. Nothing is fetched from the network.

| Asset | File | Origin | Terms |
|---|---|---|---|
| Sunburst wax print (fabric) | `src/assets/fabrics/sunburst-wax.svg` | Drawn in code for this project by `scripts/make-assets.py` | Project-owned, redistributable with the app |
| Indigo resist (fabric) | `src/assets/fabrics/indigo-resist.svg` | Same | Same |
| Strip-woven stripe (fabric) | `src/assets/fabrics/strip-stripe.svg` | Same | Same |
| Embroidered medallion (motif) | `src/assets/motifs/medallion.svg` | Same | Same |
| Gold braid (trim) | `src/assets/motifs/gold-braid.svg` | Same | Same |
| Fitting avatar | generated in `src/sim/body.ts` | Procedural geometry from measurements, no model file | Project-owned |
| Kaftan block | `src/core/kaftan.ts` | Drafted for this project from standard drop-shoulder kaftan construction | Project-owned |
| App icon | `src-tauri/app-icon.png` and `src-tauri/icons/` | Drawn in code for this project | Project-owned |
| Fonts | none bundled | UI uses the operating system font (Segoe UI on Windows). PDFs use the standard Helvetica fonts that every PDF viewer provides | n/a |

Imported fabric photos are stored inside the user's project file and are the user's responsibility.

## Third-party runtime libraries (bundled at build time)

| Library | Licence |
|---|---|
| React, React DOM | MIT |
| three.js (including OrbitControls) | MIT |
| delaunator | ISC |
| Tauri 2, tauri-plugin-dialog | MIT / Apache-2.0 |
| Microsoft Edge WebView2 runtime (installer bundled by the Windows build) | Microsoft redistributable terms |
