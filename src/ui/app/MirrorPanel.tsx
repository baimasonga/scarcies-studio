// The fitting mirror: the 3D view of the garment on the client, with its view
// buttons. It floats over the mat, sits in the panel dock or has its own window.
import type { ComponentPropsWithoutRef, PointerEvent, RefObject } from 'react';
import { FittingRoom, FittingRoomHandle } from '../FittingRoom';
import type { FittedMannequin } from '../../sim/mannequin';
import { POSES, poseById } from '../../sim/pose';

export type MirrorAt = 'float' | 'dock' | 'window';

export interface MirrorPanelProps {
  mirrorAt: MirrorAt;
  paused: boolean;
  fitting: RefObject<FittingRoomHandle>;
  /** what the 3D view shows */
  room: ComponentPropsWithoutRef<typeof FittingRoom>;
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
}

export function MirrorPanel({ mirrorAt, paused, fitting, room, fit, armAngleDeg, poseId, onPose, onTogglePause, onView, onSetMirror, onHide, onHeaderPointerDown }: MirrorPanelProps) {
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
      <FittingRoom ref={fitting} {...room} />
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
