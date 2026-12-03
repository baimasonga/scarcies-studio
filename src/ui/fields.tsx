import { useEffect, useRef, useState } from 'react';
import { Unit, toDisplay, fromDisplay } from '../core/measurements';
import { TermText } from './Learn';

interface NumFieldProps {
  label: string;
  mm: number;
  unit: Unit;
  onChange(mm: number): void;
  min?: number;
  max?: number;
  step?: number;
  help?: string;
  testId?: string;
  /** a unit word for values that are not lengths (e.g. "deg"); the value is used as is */
  raw?: string;
  /** allow a + sign and show signed values (alteration deltas) */
  signed?: boolean;
  /** may be left empty (0 = not taken); an empty box shows the estimate the app uses instead, if any */
  optional?: boolean;
  estimate?: number;
}

export function NumField({ label, mm, unit, onChange, min, max, step, help, testId, raw, signed, optional, estimate }: NumFieldProps) {
  const digits = raw ? 0 : unit === 'cm' ? 1 : 2;
  const empty = optional && !(mm > 0);
  const display = raw ? mm : toDisplay(mm, unit);
  const show = (x: number) => (empty ? '' : (signed && x > 0 ? '+' : '') + x.toFixed(digits));
  const [text, setText] = useState(show(display));
  // only a value the user typed is committed; a field reused for another item never writes its old text
  const edited = useRef(false);
  useEffect(() => {
    edited.current = false;
    setText(show(display));
  }, [mm, unit, label]);
  const commit = (s: string) => {
    if (!edited.current) return;
    edited.current = false;
    if (optional && s.trim() === '') {
      if (mm > 0) onChange(0);
      return;
    }
    const val = Number(s.replace('+', ''));
    if (!Number.isFinite(val)) return;
    let out = raw ? val : fromDisplay(val, unit);
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    out = Math.round(out * 10) / 10;
    if (out !== mm) onChange(out);
    else setText(show(display));
  };
  return (
    <label className="field">
      <span className="field-label">
        <span>
          <TermText text={label} />
        </span>
        {help && (
          <span className="help" title={help} aria-label={help}>
            ?
          </span>
        )}
      </span>
      <span className="field-input">
        <input
          type={signed ? 'text' : 'number'}
          inputMode="decimal"
          value={text}
          placeholder={empty ? (estimate && estimate > 0 ? `≈ ${toDisplay(estimate, unit).toFixed(digits)}` : '—') : undefined}
          title={empty ? (estimate && estimate > 0 ? 'Not taken: the app estimates this. Type the measurement to use it.' : 'Not taken. Type the measurement to use it.') : undefined}
          step={raw ? step ?? 1 : unit === 'cm' ? 0.5 : 0.25}
          data-testid={testId}
          onChange={(e) => ((edited.current = true), setText(e.target.value))}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            commit((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur(); // back to the mat, so tool keys work again
          }}
        />
        <em>{raw ?? unit}</em>
      </span>
    </label>
  );
}

/** Signed length for alteration summaries: "+5.0 cm", "-1.25 in". */
export function fmtSigned(mm: number, unit: Unit) {
  const d = toDisplay(mm, unit);
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(unit === 'cm' ? 1 : 2)} ${unit}`;
}
