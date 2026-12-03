# Scarcies Studio

An offline desktop dressmaking studio for African garments, for seamstresses and tailors. Design a garment from a block, fit it on a measurement-driven 3D avatar with simulated cloth, and print actual-size patterns. No account, no internet, no cloud.

**Status: prototype, milestone 1 (kaftan).** See [docs/HANDOFF.md](docs/HANDOFF.md) for exactly what is implemented, what was tested where, and what is still pending. Windows acceptance testing, physical print checks and sewn-sample fitting have **not** been done yet.

## The fashion canvas

The studio works like a photo editor, with dressmaking tools in place of photo tools:

| Tool (key) | Like this photo tool | In the workroom | What it does |
|---|---|---|---|
| Reshape (V) | Move / direct select | Pattern master and pencil | Drag round handles (hem, side seam, hem corner, neck point, neckline, sleeve end, cuff) to change the pattern; drag a motif's dashed circle to move it |
| Direct Select (A) | Direct Selection | Pattern master, truing a line | Drag any point on any seam line; drag curve handles; drag a line to move it parallel (Shift: freely). Click a line to type its exact length, angle or a parallel move; click a point to type its position. Arrow keys nudge 1 mm (Shift: 10 mm) |
| Pan (H, or hold Space) | Hand | Sliding the paper | Slide the cutting mat; scroll to zoom; Fit and 1:1 buttons |
| Tape measure (M) | Ruler | Tape measure | Drag for a straight measurement; click a seam line to read its sewing length |
| Fabric Fill (F) | Paint bucket | Laying fabric on a piece | Click a piece to cut it from another fabric (contrast sleeves); Alt-click returns it to the main fabric |
| Colourway (C) | Gradient map / replace colour | Ordering the same print in another colourway | Pick a palette, click a piece to recolour the fabric it is cut from; Alt-click goes back to the original colours |
| Motif Stamp (S) | Stamp | Embroidery placement | Click on a piece to place a motif |
| Seam Pen (P) | Pen | Tailor's chalk and French curve | Click a line to add a point, drag to pull out a curve; click an added point to delete it; Alt-click a point to switch between sharp corner and smooth curve |
| Dart (D) | Pen, adding a wedge | Folding and pinning a dart | Click any line to add a dart there, square to the line; drag the diamond at its point to lengthen or tilt it; type its exact place, width, length and tilt in the inspector. With Mirror on the other half gets one too |
| Fit Warp (W) | Liquify | Pinning in or letting out | Drag sideways inside a piece: upper body changes chest ease, lower body the hem flare, sleeve the cuff |

- **Layers**: the kaftan block is the base layer. Reshape, Fit Warp and Seam Pen add **alteration layers** (like adjustment layers): each holds signed changes such as "Length +5 cm". The pattern is block + visible alterations. Hide a layer to compare, merge it into the block, or delete it. Client measurements are separate and never changed by a design edit. A blue dotted outline shows the block under the alterations.
- **Freehand drafting**: every corner, the neckline middle and any added point can be moved and curved. Edits are stored as offsets from the drafted block on a Freehand layer, so a new measurement still regrades the pattern under them. **Mirror left and right** copies an edit to the other half; **Seams together** (the chain toggle) moves a point on any seam together with the matching point on the piece it sews to, for every garment, and trues the sleeve head to the armhole, so seams that sew together keep the same length. Switch to **One seam** to move each seam on its own, set a single seam to **On its own** in its inspector (Matching seam), or hold Alt while dragging to move just that one seam for one drag. Each line shows what it sews to and offers **True up** when lengths differ. A sewing line that crosses itself is flagged.
- **Darts**: a dart on any line of any garment (bust darts in a side seam, waist darts at the trouser waist). On the pattern the sewing line runs in to the dart point and back out, the cutting line bridges it, and the printed pattern marks both legs with a drill hole 10 mm short of the point. In 3D the line is split at the dart and the two legs are sewn shut, so the cloth is shaped by it. A dart takes up its width from the seam: the seam check shows it and **True up** adds it back on the sewn length. Darts live on alteration layers like other freehand edits.
- **History**: every change is a named step (a drag is one step). Ctrl+Z / Ctrl+Y, or click a step to go back to it. **Client fittings** save a named snapshot (measurements, block, alterations) in the project file and restore it later.
- **Cutting mat**: green mat with a 1 cm grid (1 inch when the client uses inches), tape-measure rulers along the edges with a cursor mark, pieces at true proportions.
- **Garment parts** (Parts button): build a garment by snapping on West African garment parts: a body (drop shoulder, fitted bodice, wide robe), length, neckline (round, boat, scoop, V, square, sweetheart, keyhole), mandarin collar, kaftan front placket, sleeves (cap to long, bell, puff, bishop), cuff band, a skirt sewn on at the waist (slit, A-line, gathered, mermaid) or a tied wrapper, hem shape and slits, applied yoke, embroidery panels and pockets. Every card shows the part drawn on your garment. **Outfits** puts together a senator, dashiki, kaftan, buba and sokoto, grand boubou, fugu smock, ronko, iro and buba, kaba and slit, boubou gown, mermaid gown, kaftan dress or gathered dress in one click. **Blank canvas** (New from template) starts from an empty mat. Every combination is drafted from the client's measurements with matching seams; see [docs/GARMENT_PARTS.md](docs/GARMENT_PARTS.md) for the research and the parts.
- **Workshop blocks**: save any design (block, visible alterations and shape edits, with or without the client's measurements) as your own block, start new projects from it under New from template, and export or import blocks to move them between computers.
- **Inspector**: properties of the selected layer: measurements, block, fabric, piece, alteration, motif or trim.
- **Fitting mirror**: the 3D avatar and simulated garment beside the mat; it re-drapes when you pause dragging.
- **Design library** (Library button, or from the Fabric Fill, Motif Stamp and Colourway bars): 20 African fabrics (Ankara, kitenge, kente, aso-oke, adire, gara, country cloth, bogolan, shweshwe, bazin, brocade, cord and voile lace, George, Faso dan fani, Kuba raffia, toghu, habesha cotton, linen, chiffon) with fibre, weight, width, uses, care and a drape preset for the fitting mirror; 33 print designs; 18 embroidery and appliqué motifs; 13 stitched embroidery designs (neck, yoke, pocket, back, sleeve and hem, each with its stitches, placed below the neckline or on the pocket in one click); 17 trims (braids, cords, laces, fringes, beading, woven and embroidered bands); 35 colour palettes. Search by name, region, other names, colour or use; preview every print and motif in any palette. Add your own fabric photos, motif images, trim photos (a braid, lace or ribbon you bought, photographed flat; an upright photo is turned to run along the edge, sized by its real width) and palettes (including "pick colours from a photo"); they are kept on this computer and can be exported to a `.scarcies-library` file. Every print and motif is an original design drawn by the app in code, so any of them can be recoloured; nothing is copied from branded prints.

## For students and teachers

Scarcies Studio doubles as a teaching tool for fashion students and people learning tailoring. Open the **Learn** panel (the cap at the bottom of the panel strip, Help > Learn, or Ctrl+Shift+L):

- **Lessons**: 10 short lessons done in the app itself: taking measurements, the block and ease, changing lengths with Reshape, seam and hem allowances, truing seams, darts, fabric grain and prints, fitting on the avatar, cutting and printing, and designing from garment parts. Each step checks the student's real work and ticks itself off; **Show me** opens the right stage, tool or layer. A lesson that needs a kaftan offers a practice kaftan on the same client.
- **Glossary**: 42 tailoring terms (ease, block, grainline, selvedge, bias, armscye, notch, truing, dart, facing…) explained for a beginner, with where to see each one in the app. Terms in field labels across the app are underlined: hover for the meaning, click for the full entry.
- **Beginner and Pro modes**: Beginner keeps the main tools on the rail (More… shows Direct Select, Seam Pen, Fit Warp and Colourway) and explains each tool in workroom terms. Pro is the full app.
- **Practice**: 7 exercises with a brief (measuring in inches, working out ease, allowances for voile, long kaftan to short top, truing a broken side seam, bust darts on a buba, contrast sleeves). **Check my work** marks each check and says what to change.
- **Assignments**: a teacher sets any design as an assignment (the app suggests a check for each changed line, the finished chest, true seams, darts and contrast pieces) and saves a `.scarcies` file for the class, starting from the plain block or from the design as it is. Students open it, work to the brief, and **Hand in** saves their project under their name with the date.
- **Student worksheet** (File > Student worksheet PDF, or from the assignment): one A4 page with the student and class, the brief, each check and its result, measurements, design lines, alterations, a flat sketch, lessons done, and a box for the teacher's mark.

Lesson progress, the mode and the student's name are kept on this computer only.

## What works in this milestone

- **Garments**: kaftan; iro and buba (fitted blouse with set-in sleeves over a wrapper tied at the waist); a long-sleeve shirt (stand collar, buttoned half placket, pleated cuffs, side slits); the agbada robe (wide panels open at the arms, chest pocket); sokoto trousers (drawstring waist); and the **agbada ensemble**, robe over buba over sokoto, each garment edited on its own tab and draped together in the fitting mirror. Pick one from **New from template**. Build your own ensemble from any garment with **+ Wear with…** on the garment tabs (sokoto, buba, shirt, iro and buba, agbada; trousers go innermost, tops just under the main garment); take one off with the × on its tab (Undo brings it back).
- **Design table**: kaftan block (front, back, two sleeves) drafted in millimetres from client measurements plus separate design ease and seam allowances. Editable length, sleeve, cuff, neckline, slits, flare, ease and allowances. Seam pairing and seam-length diagnostics.
- **Client measurements** in cm or inches with plain-language "how to measure" help.
- **Fabric**: bundled prints or an imported photo, calibrated by the real repeat width, with direction, rotation and offset. Motifs (draggable on the flat piece) and trims from the library on any neckline, hem, slit, arm opening, sleeve end, cuff or collar edge. The tech sheet lists the trim length to buy and each embroidery's size, place, stitches and threads.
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
2. Enter the client's measurements in the inspector (layer **Measurements**) in cm or inches. Hover `?` for how to measure.
3. With **Reshape (V)**, drag the hem handle to set the length and the side-seam handle to set the chest ease, or type values on the **Kaftan block** layer. Watch the finished dimensions box.
4. Select the **Fabric** layer, pick a print or **Import fabric photo…**, then set **Repeat width** to the real width of one repeat measured on the cloth.
5. Drag the medallion's dashed circle on the front piece to place it. The 3D garment updates.
6. Wait for "Settled" in the status bar. Use Front / Side / Back on the fitting mirror to inspect.
7. **Save** to a `.scarcies` file.
8. **Print desk → Tiled A4 PDF**. Print at 100% / Actual size and measure the 100 mm square before cutting.

## Architecture

| Folder | What |
|---|---|
| `src/core` | Pure TypeScript, mm units: geometry, measurements, kaftan draft, pattern pieces/seams/diagnostics, project format, alteration layers and history (`layers.ts`), canvas tool geometry (`tools.ts`) |
| `src/sim` | Avatar body model, sewing mesh from the pattern, XPBD cloth solver, Web Worker |
| `src/render` | Fabric/motif/trim texture baking per piece, avatar meshes |
| `src/export` | Display list, PDF writer, tiled/plotter/SVG cutting pattern, technical sheet, illustration helpers |
| `src/library` | Design library: fabrics (`materials.ts`), palettes, print and motif generators that draw SVG tiles from a palette, search, colourways (`recolour.ts` gradient map and palette extraction), user library storage |
| `src/ui` | React app: cutting-mat canvas, tool rail, layers, history, inspector, fitting mirror (Three.js), print desk |
| `src-tauri` | Desktop shell (Tauri 2) and the `safe-save` crate |

The sewing mesh, the on-screen pattern and the cutting exports are all generated from the same `Pattern` object. The on-screen layout transform is separate from the physical 1:1 export scale.

Bundled artwork and its terms: [ASSETS.md](ASSETS.md). Alter Product was used only as a functional reference; no code, patterns or assets from it are used.
