// Choose the fitting mannequin: body type, skin tone and hair. The body's
// size always comes from the client's measurements; the body type sets its
// shape (where the bust, seat and belly sit).
import { AvatarLookSettings, FIGURES, HAIR_COLOURS, HAIR_STYLES, SKIN_TONES, resolveFigure, resolveLook } from '../sim/mannequin';

interface Props {
  avatar: AvatarLookSettings;
  garment: string;
  onChange: (patch: Partial<AvatarLookSettings>, label: string) => void;
  /** set the client's measurements to the body type's own (for practice, without a client) */
  onUseSizes?: (figureId: string) => void;
}

export function MannequinPanel({ avatar, garment, onChange, onUseSizes }: Props) {
  const fig = resolveFigure(avatar, garment);
  const look = resolveLook(avatar, fig);
  const choice = avatar.figure ?? 'auto';
  const simple = fig === 'simple';
  return (
    <div className="mannequin-panel" data-testid="mannequin-panel">
      <h3>Mannequin</h3>
      <p className="sub">Sized from the measurements above. The body type sets the shape: where the bust, seat and belly sit.</p>
      <label className="field">
        <span className="field-label">Body type</span>
        <select value={choice} onChange={(e) => onChange({ figure: e.target.value }, `Mannequin: ${e.target.selectedOptions[0]?.text ?? e.target.value}`)} data-testid="mq-figure">
          <option value="auto">Automatic (by garment)</option>
          <optgroup label="Women">
            {FIGURES.filter((f) => f.sex === 'female').map((f) => (
              <option key={f.id} value={f.id}>
                Woman, {f.label.toLowerCase()}
              </option>
            ))}
          </optgroup>
          <optgroup label="Men">
            {FIGURES.filter((f) => f.sex === 'male').map((f) => (
              <option key={f.id} value={f.id}>
                Man, {f.label.toLowerCase()}
              </option>
            ))}
          </optgroup>
          <option value="simple">Simple shape (rounded sections)</option>
        </select>
      </label>
      {!simple && (
        <>
          <div className="field">
            <span className="field-label">Skin tone</span>
            <div className="tone-row" role="radiogroup" aria-label="Skin tone">
              {SKIN_TONES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={look.skin === t.hex}
                  aria-label={t.label}
                  title={t.label}
                  className={'tone' + (look.skin === t.hex ? ' on' : '')}
                  style={{ background: t.hex }}
                  onClick={() => onChange({ skin: t.id }, `Skin tone: ${t.label}`)}
                  data-testid={`mq-skin-${t.id}`}
                />
              ))}
            </div>
          </div>
          <label className="field">
            <span className="field-label">Hair</span>
            <select value={look.hair} onChange={(e) => onChange({ hair: e.target.value }, `Hair: ${e.target.selectedOptions[0]?.text}`)} data-testid="mq-hair">
              {HAIR_STYLES.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">Hair colour</span>
            <div className="tone-row" role="radiogroup" aria-label="Hair colour">
              {HAIR_COLOURS.map((c) => (
                <button
                  key={c.id}
                  role="radio"
                  aria-checked={look.hairColour === c.hex}
                  aria-label={c.label}
                  title={c.label}
                  className={'tone' + (look.hairColour === c.hex ? ' on' : '')}
                  style={{ background: c.hex }}
                  onClick={() => onChange({ hairColour: c.id }, `Hair colour: ${c.label}`)}
                />
              ))}
            </div>
          </div>
          {onUseSizes && (
            <button className="wide" onClick={() => onUseSizes(fig)} title="Replace the measurements above with this body type's own sizes. Handy for practice without a client." data-testid="mq-use-sizes">
              Use this body type's sizes
            </button>
          )}
        </>
      )}
    </div>
  );
}
