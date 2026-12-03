# Milestone 1 handoff: kaftan end-to-end

Date: 2026-12-01. Brief: "Scarcies Studio, Claude Code implementation brief", section "First implementation assignment".

## Milestone status

| Milestone | Status |
|---|---|
| Kaftan block drafted in mm from measurements, ease and allowances | Done, unit tested |
| Linked pieces with sewing lines, cutting lines, grainlines, notches, cut quantities, mirror rule, paired seams, seam diagnostics | Done, unit tested |
| Measurements in cm/in with how-to-measure help | Done |
| Fabric photo import, calibrated repeat width, direction, rotation, offset | Done; checked in the browser build |
| Motif placement on a piece (drag), neckline trim; same placement in flat view, 3D and illustration | Done; e2e checked |
| Avatar adjusted to measurements (generated, bundled) | Done; approximations listed in the app and below |
| Cloth simulation: sewing, gravity, body collisions, settling, fabric presets, worker thread | Done as a prototype solver; see "Solver" |
| Orbit, zoom, front/side/back/reset views | Done |
| Portable versioned project file with embedded assets | Done, unit + e2e tested |
| Restore last saved version after a failed or interrupted save | Done in the desktop build (Rust, unit tested on Linux). **Not yet run on Windows.** |
| Cutting pattern: tiled A4 PDF (overlap, registration marks, page map, 100 mm square), plotter PDF, SVG | Done; numerically checked |
| Dressed avatar illustration PNG/JPEG/PDF | Done |
| Technical sheet PDF/SVG/PNG | Done (first version) |
| Print preview with units, scale, page count | Done (Print desk) |
| Windows installer | Built: the GitHub Actions `windows-latest` job produces NSIS and MSI installers (WebView2 offline installer bundled) as the `scarcies-studio-windows` artifact. **Not yet installed or launched on a Windows PC.** |
| Windows acceptance run with networking disabled | **Pending**: needs a Windows machine |
| Physical print check (measure the square, tile alignment on paper) | **Pending**: needs a printer and a person |
| Sewn sample fit comparison | **Pending**: needs a tailor |

## Fashion canvas (stacked on milestone 1)

Design: "Scarcies Studio: fashion canvas UI/UX design" (Claude Doc in the project). Implemented:

| Item | Status |
|---|---|
| Cutting-mat workspace: tool rail, options bar, mat with 1 cm / 1 in grid, tape rulers, pan/zoom/fit/1:1, inspector, fitting mirror, layers, history, status bar with seam check and sim status | Done; e2e checked |
| Alteration layers (block + visible alterations), hide/show, merge into block, delete, typed changes | Done; unit + e2e tested |
| Reshape handles: hem, side seam (chest ease), hem corner (flare), neck point (neck width), neckline depth, sleeve end, cuff | Done; unit tested, hem checked e2e |
| Fit Warp (chest / hem / cuff zones) | Done; unit + e2e tested |
| Seam Pen: side slit top, neckline depth | Done; unit + e2e tested. Darts are not drafted yet, so the pen cannot add them |
| Tape measure: straight line and seam length | Done; unit tested (manual check in the browser) |
| Fabric Fill (per-piece fabric, contrast sleeves) in the 2D view, 3D and tech sheet notes | Done; e2e tested |
| Motif Stamp | Done (manual check in the browser) |
| History: undo/redo, click to jump, a drag is one step; named client fittings saved in the file | Done; unit + e2e tested |
| Project format v2 (alterations, piece fabrics, fittings, hidden motifs); v1 files open with empty layers | Done; unit tested |

### Design library (added 2026-12-02)

| Item | Status |
|---|---|
| Fabric library: 20 African and common fabrics with aka names, region, fibre, construction, weight, width, uses, care, notes, and a drape preset; "Fabric type" on the main fabric sets the drape and shows on the tech sheet | Done; unit + e2e tested |
| 10 new drape presets (soft cotton, shweshwe, handwoven strip, heavy handwoven, brocade, guipure lace, voile lace, velvet, gauze, raffia) | Hand-tuned like the original four; **not calibrated** against fabric tests |
| 33 print designs and 18 motifs drawn in code from a palette (seamless SVG tiles); 35 palettes | Done; every design checked as well-formed SVG in every palette (unit test) and reviewed visually in a contact sheet |
| Library browser: tabs, search (all words, accent-insensitive), region filter, preview in any palette, details, add your own (fabric photo, motif image, palette or palette from a photo), import/export `.scarcies-library` | Done; e2e checks search, add palette, local storage |
| Fabric Fill / Motif Stamp / main fabric from the library | Done; e2e tested |
| Embroidery library: 13 designs drawn in a stitched look (satin fills, chain stitch, couched cord, running stitch, French knots) for the neck, yoke, chest pocket, back, sleeves and hem; each lists its stitches and where it goes; "Place below the front neckline" and "Place on the pocket" place it in one click | Done; unit + e2e tested |
| Trim library: 17 braids, cords, laces, fringes, beading, woven and embroidered bands drawn as strips; "Choose trim" in Fabric › Trims, then tick any neckline, hem, slit, arm opening, sleeve end, cuff or collar edge | Done; unit + e2e tested |
| Tech sheet notions: trim length per trim (every piece cut counted) and length to buy (+5% and 10 cm, rounded up to 10 cm); embroidery size, position, stitches and thread colours | Done; unit tested. Buy lengths are an allowance rule, not checked against a workshop |
| Colourway tool (C): library designs are redrawn in the palette; photos and older artwork get a gradient map; Alt-click restores; colourway originals are kept in the project file | Done; unit + e2e tested |

Limits: the user library lives in the webview's local storage (Chromium limits it to a few MB, so photos are shrunk to 1200 px; an error says so if it is full). It is not yet checked inside the installed Windows app. Trims and embroidery are drawn by the app only (no user photos of trims yet). Fringe and lace are drawn inside the edge, since the 3D cloth ends at the edge. Embroidery is a picture on the cloth: no stitch count, and it does not stiffen the cloth in 3D.

Not done yet: darts, comparing two fittings side by side, and keyboard nudging of handles. The Windows, print and fit pending items below still apply.

## Freehand drafting

Asked for after the canvas review: adjust any length and any curve freely, like Photoshop or Illustrator, with a tailor's mindset.

| Item | Status |
|---|---|
| Points on every seam line (corners, neckline middle, added points), moved by drag, by typed position or by arrow-key nudge | Done; unit + e2e tested |
| Bézier curve handles (smooth points keep handles in line; Alt-drag breaks them), sharp/smooth toggle | Done; unit tested, curve pull e2e tested |
| Seam Pen: add a point on any line and pull a curve, delete added points | Done; unit + e2e tested |
| Exact length (straight or curved line, chosen end fixed), exact angle (straight lines), parallel move | Done; unit + e2e tested |
| Mirror left/right; link front/back seam points; sleeve head trued to the armhole | Done; unit + e2e tested (all 10 seams still match after edits) |
| Edits stored as offsets on a Freehand layer, so regrading from measurements keeps them; project format v3 | Done; unit tested |
| Finished dimensions re-measured from the edited geometry; self-crossing outline flagged | Done; unit tested |

Limits: the cloth mesh and exports use the edited outline as is; a very tight curve with few points may need more points for a smooth cut line. Darts and pleats (which fold the cloth) are not modelled yet.

## What was tested, and where

Test environments:

1. Linux container (Ubuntu, x86_64), Node 22, Rust 1.97, headless Chromium (Playwright 1.63) with SwiftShader software WebGL, production web bundle served by `vite preview`.
2. GitHub Actions `windows-latest` runner: the same unit, Rust and end-to-end suites pass (21/21 e2e in headless Chromium on Windows), and `tauri build` produces the installers. This is a CI machine with no GPU, testing the web bundle in Chromium, not the installed desktop app in WebView2.

The desktop app itself (Tauri window, native open/save dialogs, atomic save through the Rust command) has not been launched on any machine yet.

- `npm test`: 28 unit tests (10 added for layers, history and canvas tools). The original 18: drafting (length +50 mm gives exactly +50 mm on front and back; finished chest = body chest + ease; allowances outside the sewing line; seam mismatch diagnosis respects intended ease), exports (A4 MediaBox exact, 100 mm square drawn at 1:1 under a 72/25.4 transform, tile step = printable minus overlap so neighbours align exactly, registration marks fall inside both neighbouring tiles), project format (round trip, template untouched, damaged/newer files rejected, drift warning), cloth solver (seams close to < 3 mm, no body penetration, hem drops 35 to 65 mm for +50 mm length, presets differ).
- `npm run test:rust`: 4 tests: new file, previous version kept as `.bak`, simulated crash leaves the original intact, failed save leaves the original untouched.
- `npm run e2e`: 28 checks in the browser (7 added for Reshape, layer visibility, undo/redo, Fit Warp, Seam Pen, Fabric Fill and saving layers) with every non-local request blocked (0 external requests): settle; +50 mm length on pattern, 3D hem and export; tiled PDF and SVG downloads; PNG/JPEG/PDF exports; save, reload, reopen with identical dimensions and drape; +120 mm chest with ease unchanged, avatar and garment respond, saved snapshot consistent; motif moved 200 mm moves down in the front render; transparent PNG background; bazin vs chiffon drape differ; pattern edit latency while simulating (about 60 ms). Report: `test-output/e2e-report.json`.

Found on the Windows runner: with software WebGL, the continuous 3D redraw starved the cloth worker (0.5 to 6 s per simulated frame). Fixed by rendering only when something changes and capping simulation redraws at about 20 per second.

## Second garment: iro and buba

Template "Iro and buba" (`src/core/iroBuba.ts`): a fitted hip-length blouse (buba) with set-in sleeves over a wrapper (iro).

- **Blouse.** Front and back share one side seam, shaped through body + ease at the underarm (chest), waist and hip. Waist and hip depths below the high point of shoulder come from height, the same ratios the avatar uses (`bodyDepths`). The armhole is curved, deeper at the front. The sleeve head is solved so each half is its armhole plus half the sleeve-head ease (default 20 mm), and the underarm seams are equal. The fit comes from the side seams only: **no darts yet**.
- **Wrapper.** One rectangle (default 1800 x 1000 mm), hemmed all round, not sewn. `Pattern.anchors` marks its top edge. In 3D it starts as a loose spiral round the hips, and while the blouse is sewn its top edge is drawn in to a ring just outside the avatar's waist and held there, so the top gathers like a tied wrapper. Default waist and hip ease (120 and 160 mm) include the wrapper under the blouse.
- **Garment registry.** `src/core/garments.ts` lists the blocks (`GarmentDef`: parameters, defaults, draft, Reshape handles, Fit Warp zones). A project's `template.garment` names its block. Project format is now v4, and older files open as kaftans. Both garments use the same piece and edge names (front, back, sleeve; neckline, shoulder, armhole, side, hem; capFront, capBack, underarm, cuff), so freehand drafting, seam checks, mirroring and front/back linking work on the blouse unchanged. The wrapper adds `waistline`, `endR`, `endL`.
- **Tested.**
  - Unit tests check: seams match; body + ease at chest, waist and hip; sleeve head = armhole + ease; wrapper size; save and reopen; old files open as kaftans.
  - A headless drape settles with the wrapper top at the waist, the wrapper hanging its full length, seams closed and no body penetration.
  - Cloth passing through cloth fell from about 750 crossings without cloth contact to under 30 with it.
  - The browser e2e opens the template, checks the pieces and seam check, waits for the drape and checks the wrapper.
- **Not done.**
  - Bust and waist darts.
  - A real tie or knot; the top is held, not knotted.
  - Wrapper tucking.
  - A head tie (gele).
  - The technical sheet's flat drawing is still drawn from the front and back pieces only, so it shows the blouse without the wrapper.

## Third garment: long-sleeve shirt

Template "Long-sleeve shirt" (`src/core/shirt.ts`): the contemporary long-sleeve African shirt from the brief. It is hip length and nearly straight, with a mandarin (stand) collar, a buttoned half placket at the centre front, set-in long sleeves with pleated, buttoned cuffs, and side slits.

- **Body.** Drafted like the buba (one side seam through body + ease at chest, waist and hip), with shirt eases (120, 200, 120 mm) and side slits (100 mm). The neck opening comes from the neck measurement (half width neck/6 + 10 mm, front depth neck/6 + 15 mm) unless set by hand. The front neckline is two edges, `necklineL` and `necklineR`, split at the centre front where the placket opens.
- **Collar stand.** Its sewing edge is three edges (`neckFrontR`, `neckBack`, `neckFrontL`) as long as the right front, back and left front necklines, so it fits the neckline by construction. Its ends rise by `collarCurve` (10 mm) so it hugs the neck. Cut 2 (outer and inner).
- **Sleeves and cuffs.** The sleeve head is solved to the armhole plus ease, as for the buba. Sleeve length defaults to arm length + 30 mm to the cuff edge. The sleeve end is the cuff round plus the pleats (default 240 + 40 mm). The cuff's sewing line is the finished round, and the 20 mm button overlap is cut beyond one end. Cut 4 cuff pieces.
- **Placket.** A slash at the centre front (`PatternPiece.marks`, drawn dashed on the mat and in print) and two placket strips with button marks. The strips have `flatOnly: true`: they are printed and cut but left out of the 3D drape.
- **3D.** The collar starts as a ring round the neck and is sewn to the neckline. Each cuff starts as a ring beyond the sleeve end, is sewn to it, and its two ends are sewn shut (buttoned).
- **Shared changes.**
  - Small pieces (cuffs, collar, placket) are stacked in a column on the mat.
  - The cut list adds up each piece's own cut quantity, so a pair of cuffs cut 2 each prints "Cut 4".
  - The technical sheet has construction notes for each garment. The kaftan's notes are unchanged, the iro and buba and the shirt have their own, and the kaftan-only hem flare no longer gives blank dimension lines for the other garments.
- **Tested.**
  - Unit tests check: seams match; cut list; body + ease; collar = neckline round; sleeve head = armhole + ease; sleeve end = cuff + pleats; finished sleeve length; slash and button marks in print; tech sheet notes; save and reopen.
  - A headless drape settles with seams closed (gap 1.6 mm), no body penetration, under 20 cloth crossings, the collar round the neck and the cuffs at the wrists.
  - The browser e2e opens the template, checks pieces, seams, marks and the drape, and changes the cuff round.
- **Not done.**
  - A collar with a fall (a two-piece shirt collar), a yoke, pockets, and a full button front.
  - Darts or back pleats.
  - The placket and sleeve placket are not drawn on the 3D shirt.
  - On the avatar the shirt rides about 6 cm high at the hem, as the buba does: its shoulders and upright cylinder neck hold the neckline above the high point of shoulder. This is the avatar, not the draft. Check the length on a real fitting.

## Fourth garment: agbada (outer robe)

Template "Agbada" (`src/core/agbada.ts`): the wide outer robe of the agbada ensemble. The undergarments (buba top and sokoto trousers) and wearing them together come next.

- **Draft.** Front and back are each one broad panel. The width defaults to shoulder width + 2 x 0.85 x arm length (about wrist to wrist), 1514 mm for the sample client. The length is 1350 mm. The top edge is one long shoulder seam from the neck out to the outer corner, dropping 60 mm. Down each outer edge the top part is left open for the arm (`openingR` and `openingL`, default 0.9 x arm length, at least 450 mm), and the rest is sewn to the hem. There are no sleeves: the panel folded over the arm is the sleeve.
- **Chest pocket.** A separate piece with a dashed placement outline on the front (`marks` kind `placement`), on the wearer's left chest. It is `flatOnly`, so it is printed but not draped.
- **Embroidery.** The template has the medallion motif at the front neck and gold braid round the neckline. These come from the existing motif and trim tools, and the full embroidery library is still to do.
- **Automatic parameters.** Width and arm opening are 0 (automatic) by default. All garments now declare their automatic values (`GarmentDef.autoValues`), so a Reshape drag or alteration on such a parameter starts from the value the draft uses, not from 0. This also fixes the shirt's sleeve length and every block's armhole depth.
- **3D.** The front and back start on the usual curved sheets. Sewing the long shoulder seams lays the cloth over the shoulders and down the arms. In bazin the robe stands away from the body in broad folds, with seams closed and no cloth through cloth.
- **Tested.** Unit tests check the seams, cut list, automatic width and arm opening, pocket placement in print, save and reopen, the tech sheet notes, and a headless drape. The browser e2e checks the template and drape.
- **Not done.**
  - The undergarments and wearing them together (next).
  - Embroidery and trim libraries, and a folded or pleated sleeve edge.
  - The front neck slit some agbada have.
  - The technical sheet's flat drawing shows the panels only, with no arm drape.

## Fifth garment: sokoto (trousers)

Template "Sokoto (trousers)" (`src/core/sokoto.ts`): loose ankle-length drawstring trousers, the trousers of the agbada ensemble.

- **Draft.** Each leg has a front and a back piece (`legFront`, `legBack`, cut as mirrored pairs), joined at the outseam and inseam, and the legs join at the front and back crotch seams. The finished hip is hip + 260 mm. The front and back are a quarter of that each, -15 and +15 mm. The crotch extensions are 5% and 10% of the hip round. The rise is the avatar's waist-to-crotch (0.15 x height) + 60 mm. The length goes to just above the ankle (0 = automatic). The hem round defaults to 380 mm. The hem points are solved so front and back inseams match, and outseams too.
- **Waist.** A drawstring casing (`casing`, 40 mm) added above the waist line. In 3D the four waist edges are anchors drawn in to just outside the avatar's waist, as the wrapper is (`tieTargets`). Only the wrapper keeps its layer gap; other anchored edges go to a ring 10 mm outside the waist's stadium section.
- **3D placement** (`trouserPlacement` in `solver.ts`). Above the crotch each piece starts as a quarter of an oval round the hips. Below it, each piece is half a tube round its leg, inseam inside and outseam outside, blended across the crotch. The inner side of each tube is kept off the centre line, so the legs never start inside each other.
- **Avatar changes**, needed for trousers:
  - The legs stand 22 mm further apart (a relaxed stance), so a trouser leg fits between them.
  - The hips close in a rounded seat 60 mm deep below the lowest torso station. Before this the torso was open underneath, and a crotch wrapped round its rim jittered.
  - All the other drapes still pass their tests (the kaftan's bazin hem width moved from 384 to 419 mm).
- **Mesh fix.** `pieceOf` now indexes the draped pieces (`mesh.pieces`), not `pattern.pieces`. They differ once a piece is `flatOnly`.
- **Tested.**
  - Unit tests check: seams; matched inseams and outseams; hip, rise, length and hem from the body; save and reopen; the tech sheet (trouser flats, rise, sewing notes).
  - A headless drape checks: waist held at the waist, hems at the ankles on their own sides, seams closed, no penetration, no crossings, settled (kinetic under 20).
  - The browser e2e checks the template and the drape.

## Agbada ensemble: three garments worn together

Template "Agbada ensemble": the agbada robe worn over a buba (a kaftan: 800 mm long, chest ease 160, 560 mm sleeves, 120 mm side slits) over sokoto trousers.

- **Project format 5.** A project can carry `parts` (`EnsemblePart` in `src/core/project.ts`), innermost first. Each part has its own garment type, design parameters, alteration layers, fabric, per-piece fabrics, motifs and trims. The project's own garment is the outermost one. Older files open unchanged (no parts).
- **Editing.** Tabs above the cutting mat ("Agbada (outer)", "Buba", "Sokoto") switch which garment the whole studio edits. `partView` gives the editors a project that looks like a single garment, and `writePartView` writes changes back to that part only. Undo, history, save and the print desk all work on the garment that is open. Body measurements are shared.
- **3D.** `dressLayers` (`src/sim/ensemble.ts`) places each garment with its layer index: each layer starts 45 mm further out at the front and 15 mm higher at the shoulder, sleeves 15 mm wider. `mergeMeshes` joins the meshes into one cloth with piece ids prefixed by the part (`sokoto:legFront#R`, `buba:front`) and records each vertex's layer. In self-collision, when two layers touch, the inner one does not give way, so the robe rests on the buba instead of pushing it through the body.
- **Limits.** One fabric preset drives the whole drape (each garment keeps its own print). A few crossings remain where the robe meets the buba at the shoulders (headless test: under 60, typically 25 to 40). There is no add or remove of parts in the UI yet; the template sets them.
- **Mat labels.** Tall narrow pieces (height over 1.8 x width, such as trouser legs and the placket strip) now carry their label along the grain and their size on three lines, so neighbours no longer overlap.
- **Tested.** Unit tests: the parts are worn innermost first; editing the trousers changes only the trousers; save and reopen keeps the parts; the three-garment drape closes its seams, does not penetrate the body, and stays under 60 crossings. The browser e2e checks the tabs, switching to the trousers, and the 3D drape with prefixed pieces (51/51).

## Faster draping for ensembles

Draping four garments at once spent about three quarters of each frame on cloth-to-cloth contact. The changes below leave the drape the same (the headless ensemble runs give the same seam gaps frame for frame as before, for every fabric tried); they only skip work that cannot produce a contact:

- **Broad phase.** A vertex used to take every triangle round any nearby vertex as a contact candidate (about 1 million pairs with four garments). It now keeps a triangle only when the triangle's box comes within the contact reach of the vertex, grown by twice how far the vertex and the triangle's corners moved since the last collection. Cloth that is being sewn or swinging keeps a wide reach; cloth at rest a narrow one. About 210 thousand pairs remain. (A fixed reach without the movement term was tried first: it was faster but missed contacts while sewing, and seam gaps doubled on Ankara and Bazin.)
- **Narrow phase.** The side a vertex came from is only worked out for pairs within two thicknesses of the triangle's plane.
- **Body collisions** no longer allocate a function per vertex per substep, and skip limbs whose bounding box the point is outside.

Headless, 300 frames (Node, this container): agbada, buba, shirt and sokoto went from 660 to about 300 ms per frame (2.2 times faster).

Limit found while measuring: a shirt worn together with a buba tangles at the sleeves while sewing (a set-in sleeve inside a drop-shoulder sleeve: several hundred crossings, seam gaps 5 to 7 mm), before and after this change. That is a layering problem, not speed, so the browser check still drapes three garments.

## Workshop blocks

A workshop's own starting points (`src/core/blocks.ts`).

- **Saving.** Select the block layer, then "Save as workshop block…". A block keeps the design as drafted now: the block plus every visible alteration (hidden layers are left out) and any free-form shape edits. Values set to 0 (automatic from the body) stay automatic, so a house block drafts to each new body. "Keep the client's measurements" saves whose body it was fitted on; untick it for a house block on standard measurements. Fabric, prints, motifs and trims are not part of a block. In an ensemble, the garment on the open tab is saved.
- **Using.** Blocks appear under "Workshop blocks" in New from template, and in the block inspector with Start and Remove. A new project from a block uses the block's client measurements (or the standard ones), the plain fabric of that garment's first template, and brings shape edits in as one layer named after the block. The block itself never changes.
- **Storage.** Kept in the webview's local storage on this computer, like the user library. "Export blocks…" writes a `.scarcies-blocks` file and "Import blocks…" reads one, skipping blocks already there and entries that are not valid garments.
- **Tested.** Unit tests check: same pattern on the same client, hidden layers left out, automatic values kept automatic, a block from one garment of an ensemble, and export and import. The browser e2e saves a block from an altered agbada and starts a new project from it.
- **Limits.** A block saved with an older draft version is drafted with the current one, which may differ slightly. Blocks are not yet shared automatically between computers: use export and import.

## Cloth self-collision

Cloth passing through cloth had two causes, both fixed:

1. **Crumpled start.** Front and back were laid on a curved sheet without unrolling pattern x along it, so wide panels started up to 6% stretched with a kink; the stiff solver snapped them back in the first frames and they crumpled into folds that passed through each other and stayed that way. `initialPlacement` now lays pattern x out as arc length along a smooth curve (largest stretch under 0.1%). A wide flared kaftan (chest ease 500, flare 250, chiffon) went from about 1,000 crossings in the first second and 350 after settling to none during sewing.
2. **No cloth contact.** `src/sim/selfCollision.ts` adds vertex-against-triangle contact: a vertex hash finds vertices close in 3D but far apart in the sewn cloth (once per frame), and every substep a vertex within 5 mm of, or just through, a candidate triangle goes back to its own side. Sewn seams count as joined. Contacts are averaged, capped and inelastic, and a vertex held by the body does not give way to cloth (otherwise front and back pinched between the legs jitter).

Measured on the Linux container with `countCrossings` (mesh edges passing through a triangle they are not attached to), sampled every half second over 5.5 s: wide kaftan peak 104 without contact, 4 to 30 with it; long kaftan (1650 mm, flared) peak 55 and 11 left at rest without, peak 10 to 20 with it. Results vary run to run because folding is chaotic. Remaining crossings are tight creases within about 60 mm of cloth, below what a 30 mm mesh can fold cleanly. Cost: about 7 ms more per simulated frame in Node (about 19 to 27 ms), most of it the broad phase.

Fabric presets: with a clean start, Bazin and chiffon hung almost alike (hem width 418 vs 408 mm on the e2e garment). Part of the old difference came from the crumpled start. Two changes restore a real difference: bending now also uses pairs two edges apart along a straight line (single-edge distance bending barely resists a gentle curve), and changing the preset re-sews the garment from the flat start, since switching fabric on a garment at rest barely moves it. Same garment after the change: hem 368 vs 406 mm, sleeves droop 21 mm more in chiffon. Bending is still distance based, not a true dihedral or isometric bending model.

## Solver (engineering decision still open)

`src/sim/solver.ts` is an XPBD prototype: stretch and bend distance constraints on a ~30 mm triangle mesh generated from the pattern, virtual sewing (paired seam vertices pulled to zero), gravity, damping, analytic avatar collisions with friction, cloth self-collision, 16 substeps per frame in a Web Worker. Measured on the Linux container: about 18 to 25 ms per simulated frame, settles in roughly 8 s wall time.

Known limits: self-collision is vertex against triangle only (no edge against edge), so very tight creases at the mesh scale can still pinch through; isotropic material (no warp/weft/bias difference), presets are hand-tuned and not calibrated against real fabric tests, the drape difference between presets is visible but modest, and residual jitter is damped once settled. Before adding more garments, decide whether to keep developing this solver or adopt another (for example a native Rust solver in the Tauri backend).

## Avatar approximations

Height, chest, waist, hip, neck, shoulder width and arm length are used. Torso cross-sections are stadiums with the entered girths and estimated depth; landmark heights are fixed proportions of height; arms are held 22 degrees below horizontal. Not modelled: bust shape, posture, back curvature, belly, seat, asymmetry, hand and foot shape.

## Remaining work (suggested order)

1. Windows acceptance run (checklist below), then fix whatever it finds.
2. Print a tiled PDF at 100%, measure the square and check tile joins; record results here.
3. Kaftan details not drafted yet: front placket opening, cut-on-fold half pieces (would roughly halve the A4 page count), pockets.
4. Solver decision, edge-against-edge contact, anisotropic stiffness.
5. The brief's garment and library plan is done (kaftan, iro and buba, shirt, agbada, sokoto, the ensemble, embroidery and trim libraries, workshop blocks). Still to add: darts, adding or removing ensemble parts in the UI, a fabric preset per part in the drape, user trim photos. The kaftan, iro and buba, long-sleeve shirt, agbada robe, sokoto and the agbada ensemble are done (see above). Still to add: darts, adding or removing ensemble parts in the UI, a fabric preset per part in the drape.

## Windows acceptance checklist

1. Install from the NSIS installer produced by the workflow. Disconnect the network.
2. New from template "Classic kaftan". Change measurements, length, fabric, move the motif. Save, close the app, reopen the file.
3. Increase length by 5.0 cm: check "Finished length" increases by 5.0 cm, the 3D hem drops, and the exported SVG/PDF piece is 50 mm longer; repeat after reopening.
4. Change chest only: finished chest = chest + ease; 3D garment widens.
5. Export all three deliverables. Print the tiled PDF at 100%, measure the square (100 mm).
6. Kill the app during a save (or make the file read-only) and check that the previous version or the `.bak` opens.
