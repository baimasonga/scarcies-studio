# Scarcies Studio

An offline desktop dressmaking studio for African garments, for seamstresses and tailors. Design a garment from a block, fit it on a measurement-driven 3D avatar with simulated cloth, and print actual-size patterns. No account, no internet, no cloud.

**Status: prototype, milestone 1 (kaftan).** See [docs/HANDOFF.md](docs/HANDOFF.md) for exactly what is implemented, what was tested where, and what is still pending. Windows acceptance testing, physical print checks and sewn-sample fitting have **not** been done yet.

## What works in this milestone

- **Design table**: kaftan block (front, back, two sleeves) drafted in millimetres from client measurements plus separate design ease and seam allowances. Editable length, sleeve, cuff, neckline, slits, flare, ease and allowances. Seam pairing and seam-length diagnostics.
- **Client measurements** in cm or inches with plain-language "how to measure" help.
- **Fabric**: bundled prints or an imported photo, calibrated by the real repeat width, with direction, rotation and offset. Motifs (draggable on the flat piece) and neckline trim.
- **Fitting room**: parametric avatar built from the measurements; the flat pieces are placed around it, sewn together and settled under gravity with body collisions in a background worker (XPBD solver). Orbit, zoom, front/side/back/reset views, four fabric drape presets.
- **Save / open**: one portable `.scarcies` file (versioned JSON) with every image embedded. Desktop saves are atomic and keep the previous save as `.bak`.
- **Print desk**: cutting pattern as tiled A4 PDF (cover with 100 mm calibration square, page map, 15 mm overlap, registration marks), single-sheet plotter PDF and SVG at 1:1; dressed-avatar illustration as PNG (transparent), JPEG and PDF; technical sheet as PDF, SVG and PNG.

## Run it

Requirements: Node.js 20+ (22 recommended). For the desktop app also Rust (stable) and, on Windows, the Microsoft C++ Build Tools.

```bash
npm install
npm run dev            # browser preview at http://localhost:1420 (file save = download)
npm test               # unit tests: drafting, exports, project format, cloth solver
npm run test:rust      # atomic save tests
npm run build && npm run e2e   # end-to-end checks in headless Chromium
```

### Windows desktop app

On a Windows 10/11 machine:

```powershell
npm install
npm run desktop:dev      # development window
npm run desktop:build    # installers in src-tauri\target\release\bundle\{nsis,msi}
```

The installer bundles the WebView2 runtime offline installer, so it installs without internet. The GitHub Actions workflow `.github/workflows/windows.yml` runs all tests on `windows-latest` and uploads the NSIS and MSI installers as a build artifact.

## First fitting (reproduce)

1. Start the app. The "Classic kaftan" template opens with a sample client.
2. Enter the client's measurements (left panel) in cm or inches. Hover `?` for how to measure.
3. Set garment length, sleeve length and chest ease under **Kaftan**. Watch the finished dimensions box.
4. Pick a print or **Import fabric photo…**, then set **Repeat width** to the real width of one repeat measured on the cloth.
5. Drag the medallion's dashed circle on the front piece to place it. The 3D garment updates.
6. Wait for "Settled" under the fitting room. Use Front / Side / Back to inspect.
7. **Save** to a `.scarcies` file.
8. **Print desk → Tiled A4 PDF**. Print at 100% / Actual size and measure the 100 mm square before cutting.

## Architecture

| Folder | What |
|---|---|
| `src/core` | Pure TypeScript, mm units: geometry, measurements, kaftan draft, pattern pieces/seams/diagnostics, project format |
| `src/sim` | Avatar body model, sewing mesh from the pattern, XPBD cloth solver, Web Worker |
| `src/render` | Fabric/motif/trim texture baking per piece, avatar meshes |
| `src/export` | Display list, PDF writer, tiled/plotter/SVG cutting pattern, technical sheet, illustration helpers |
| `src/ui` | React app: design table, fitting room (Three.js), print desk |
| `src-tauri` | Desktop shell (Tauri 2) and the `safe-save` crate |

The sewing mesh, the on-screen pattern and the cutting exports are all generated from the same `Pattern` object. The on-screen layout transform is separate from the physical 1:1 export scale.

Bundled artwork and its terms: [ASSETS.md](ASSETS.md). Alter Product was used only as a functional reference; no code, patterns or assets from it are used.
