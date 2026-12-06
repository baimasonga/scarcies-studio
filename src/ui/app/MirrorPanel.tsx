// The fitting mirror: the 3D view of the garment on the client, with its view
// buttons. It floats over the mat, sits in the panel dock or has its own window.
import { lazy, Suspense } from 'react';
import type { ComponentPropsWithoutRef, PointerEvent, ReactNode, RefObject } from 'react';
import type { ClothView, FittingRoom as FittingRoomType, FittingRoomHandle } from '../FittingRoom';

// The 3D engine (three.js) and the mirror load as their own chunk, after the
// pattern tools are on screen: a phone on slow data sees the app sooner.
const FittingRoom = lazy(() => import('../FittingRoom').then((m) => ({ default: m.FittingRoom })));
import type { FittedMannequin } from '../../sim/mannequin';
import { POSES, poseById } from '../../sim/pose';

export type MirrorAt = 'float' | 'dock' | 'window';

/** the ways the mirror can show the cloth */
export const CLOTH_VIEWS: { id: ClothView; label: string; hint: string; keywords: string }[] = [
  { id: 'print', label: 'Fabric', hint: 'The fabric and print as cut', keywords: 'print fabric normal' },
  { id: 'check', label: 'Test check', hint: 'A 2.5 cm check laid on the grain, like a calico toile: shows stretch, lean and off-grain hang', keywords: 'checker grid toile calico grain' },
  { id: 'stretch', label: 'Stretch map', hint: 'Where the cloth is pulled longer than it was cut: blue relaxed, red pulling', keywords: 'strain tension tight heat map' },
  { id: 'ease', label: 'Ease map', hint: 'Room between the cloth and the body: red touching, blue loose', keywords: 'fit gap tight loose room heat map' },
];

export interface MirrorPanelProps {
  mirrorAt: MirrorAt;
  paused: boolean;
  fitting: RefObject<FittingRoomHandle>;
  /** what the 3D view shows */
  room: ComponentPropsWithoutRef<typeof FittingRoomType>;
  /** the realistic mannequin fitted to the client, or null for the simple shape */
  fit: FittedMannequin | null;
  armAngleDeg: number;
  /** the mannequin's pose (only a realistic mannequin can take one) */
  poseId: string;
  onPose(id: string): void;
  onTogglePause(): void;
  onView(v: 'front' | 'side' | 'back'): void;
  onSetMirror(m: MirrorAt): void;
  onHide(): void;
  onHeaderPointerDown(e: PointerEvent): void;
  clothView: ClothView;
  onClothView(v: ClothView): void;
  /** pressing on the cloth takes hold of it */
  pull: boolean;
  onPull(on: boolean): void;
  /** drape again from flat, undoing pulls */
  onResew(): void;
  /** the texture layer drawer, when open */
  textures: ReactNode;
  onTextures(open: boolean): void;
}

export function MirrorPanel({ mirrorAt, paused, fitting, room, fit, armAngleDeg, poseId, onPose, onTogglePause, onView, onSetMirror, onHide, onHeaderPointerDown, clothView, onClothView, pull, onPull, onResew, textures, onTextures }: MirrorPanelProps) {
  const poseDef = poseById(poseId);
  return (
    <section className={`dock mirror at-${mirrorAt}`} aria-label="Fitting mirror" data-testid="mirror">
      <header onPointerDown={mirrorAt === 'float' ? onHeaderPointerDown : undefined}>
        <h2>Fitting mirror</h2>
        <span className="views">
          <button onClick={onTogglePause} title="Pause or resume the cloth simulation">
            {paused ? '▶' : '❚❚'}
          </button>
          {(['front', 'side', 'back'] as const).map((v) => (
            <button key={v} onClick={() => onView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
          <select
            className="pose-pick"
            value={poseId}
            onChange={(e) => onPose(e.target.value)}
            disabled={!fit}
            title={fit ? poseDef.hint : 'Poses need a realistic mannequin: pick a body type under Measure > Mannequin'}
            aria-label="Mannequin pose"
            data-testid="mirror-pose"
          >
            {POSES.map((ps) => (
              <option key={ps.id} value={ps.id}>
                {ps.label}
              </option>
            ))}
          </select>
          <span className="mh-sep" />
          {mirrorAt !== 'window' && (
            <button className="mh-icon" onClick={() => onSetMirror(mirrorAt === 'float' ? 'dock' : 'float')} title={mirrorAt === 'float' ? 'Dock in the panel column' : 'Float over the cutting mat'} aria-label={mirrorAt === 'float' ? 'Dock the mirror' : 'Float the mirror'} data-testid="mirror-dock">
              {mirrorAt === 'float' ? '⇥' : '⧉'}
            </button>
          )}
          <button className="mh-icon" onClick={() => onSetMirror(mirrorAt === 'window' ? 'float' : 'window')} title={mirrorAt === 'window' ? 'Bring the mirror back into the app' : 'Open the mirror in its own window (put it on a second screen)'} aria-label={mirrorAt === 'window' ? 'Bring the mirror back' : 'Pop the mirror out to its own window'} data-testid="mirror-popout">
            {mirrorAt === 'window' ? '⤓' : '⤢'}
          </button>
          {mirrorAt === 'float' && (
            <button className="mh-icon" onClick={onHide} title="Hide the mirror (View > Fitting mirror brings it back)" aria-label="Hide the mirror">
              ×
            </button>
          )}
        </span>
      </header>
      <div className="mirror-tools" role="toolbar" aria-label="Cloth tools">
        <button className={pull ? 'on' : ''} aria-pressed={pull} onClick={() => onPull(!pull)} title="Pull the cloth: press on the garment and drag to move the fabric, let go and it settles. Pressing off the garment still turns the view." data-testid="mirror-pull">
          ✋ Pull cloth
        </button>
        <button onClick={onResew} title="Drape again from flat (undoes any pulling)" data-testid="mirror-resew">
          ↺ Drape again
        </button>
        <button className={textures ? 'on' : ''} aria-pressed={!!textures} onClick={() => onTextures(!textures)} title="Texture layers: prints, dyes, topstitching, motifs and trims on each piece. Click a piece on the garment to edit its layers." data-testid="mirror-tex">
          ▤ Layers
        </button>
        <label>
          Show
          <select value={clothView} onChange={(e) => onClothView(e.target.value as ClothView)} title={CLOTH_VIEWS.find((c) => c.id === clothView)?.hint} aria-label="Show the cloth as" data-testid="mirror-cloth-view">
            {CLOTH_VIEWS.map((c) => (
              <option key={c.id} value={c.id} title={c.hint}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mirror-stage">
        <Suspense fallback={<div className="mirror-loading">Loading the fitting mirror…</div>}>
          <FittingRoom ref={fitting} {...room} />
        </Suspense>
        {textures}
      </div>
      <details className="approx">
        <summary>What the avatar and cloth approximate</summary>
        {fit ? (
          <p>
            Mannequin: a {fit.figure.sex === 'female' ? 'woman' : 'man'}, {fit.figure.label.toLowerCase()} body type, from MakeHuman's open (CC0) human model with its African features. It is sized to the measurements: height, and a tape round the hip, waist and chest reads the entered girths; shoulder width, neck, arm length and head are matched too. The body type sets the shape (bust, seat, belly, posture); heights in between follow the body type's proportions. The cloth rests on this surface. Not modelled: asymmetry, soft tissue squashing under tight cloth. Garments are sewn on with the arms held out at {armAngleDeg}° so sleeves can settle; the figure then moves into the chosen pose ({poseDef.label.toLowerCase()}) and the cloth goes with it, turning at the shoulders, elbows, wrists, hips, knees and ankles (the spine and head stay upright).
          </p>
        ) : (
          <p>
            Avatar is generated from height, chest, waist, hip, neck, shoulder width and arm length. Torso sections are rounded rectangles with the entered girths; depth is estimated. Body heights are fixed proportions of height. Not modelled: bust shape, posture, belly, seat, asymmetry. Arms are held out at {armAngleDeg}° so sleeves can settle.
          </p>
        )}
        <p>Cloth: position-based solver with stretch, bending, sewing, gravity, body collisions, friction and cloth-to-cloth contact (point against surface, so very tight creases can still pinch through). An ensemble drapes all its garments together in the outer garment's fabric preset.</p>
      </details>
    </section>
  );
}
