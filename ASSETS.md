# Bundled assets and their origins

Everything the app needs at runtime is bundled. Nothing is fetched from the network.

| Asset | File | Origin | Terms |
|---|---|---|---|
| Sunburst wax print (fabric) | `src/assets/fabrics/sunburst-wax.svg` | Drawn in code for this project by `scripts/make-assets.py` | Project-owned, redistributable with the app |
| Indigo resist (fabric) | `src/assets/fabrics/indigo-resist.svg` | Same | Same |
| Strip-woven stripe (fabric) | `src/assets/fabrics/strip-stripe.svg` | Same | Same |
| Embroidered medallion (motif) | `src/assets/motifs/medallion.svg` | Same | Same |
| Gold braid (trim) | `src/assets/motifs/gold-braid.svg` | Same | Same |
| Design library prints (33), motifs (18) and palettes (35) | `src/library/prints.ts`, `motifs.ts`, `palettes.ts` | Original designs drawn in code for this project in the general style of African textile traditions (wax print, strip weave, resist dye, mud cloth, discharge print, raffia, damask, brocade, lace). None reproduces a manufacturer's named print (for example Vlisco, ABC, GTP or Da Viva designs) or a registered cloth design. Names such as "kente style" describe the tradition, not a copy | Project-owned, redistributable with the app |
| Fitting avatar (simple shape) | generated in `src/sim/body.ts` | Procedural geometry from measurements, no model file | Project-owned |
| Realistic fitting mannequins (9 body types) | `src/assets/mannequins/mannequins.json`, built by `scripts/mannequins/build.py` | MakeHuman base mesh, morph targets (African ethnic targets) and default rig weights, from the data folder of the MPFB 2 Blender add-on. Smoothed to a shop-mannequin finish; sized and posed in the app | CC0 1.0 (public domain), redistributable. MPFB's GPL code is not used |
| Mannequin hair styles, eyes, underwear, skin and hair colours | `scripts/mannequins/hair.py`, `build.py`, `src/render/avatarMesh.ts` | Generated in code for this project | Project-owned |
| Kaftan block | `src/core/kaftan.ts` | Drafted for this project from standard drop-shoulder kaftan construction | Project-owned |
| App icon | `src-tauri/app-icon.png` and `src-tauri/icons/` | Drawn in code for this project | Project-owned |
| Fonts | none bundled | UI uses the operating system font (Segoe UI on Windows). PDFs use the standard Helvetica fonts that every PDF viewer provides | n/a |

Imported fabric photos are stored inside the user's project file and are the user's responsibility. The same goes for photos, motif images and palettes users add to their own library (kept in the app's local storage on their computer, or in a `.scarcies-library` file they export).

## Third-party runtime libraries (bundled at build time)

| Library | Licence |
|---|---|
| React, React DOM | MIT |
| three.js (including OrbitControls) | MIT |
| delaunator | ISC |
| Tauri 2, tauri-plugin-dialog | MIT / Apache-2.0 |
| Microsoft Edge WebView2 runtime (installer bundled by the Windows build) | Microsoft redistributable terms |
