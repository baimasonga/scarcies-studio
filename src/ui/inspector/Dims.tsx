import type { Pattern } from '../../core/pattern';

/** The finished sizes of the garment (only the ones it has: a skirt on its own has no chest). */
export function Dims({ pattern, f }: { pattern: Pattern; f: (mm: number) => string }) {
  const D = pattern.dimensions;
  // only the sizes this garment has (a skirt on its own has no chest)
  const rows: [string, number | undefined, string?][] = [
    ['Finished length', D.totalLength ?? D.length, 'dim-length'],
    ['Finished chest', D.finishedChest, 'dim-chest'],
    ['Neck opening', D.neckOpeningPerimeter],
    ['Side slit', D.sideSlit],
    ...(D.skirtLength ? ([['Skirt length', D.skirtLength], ['Skirt hem round', D.skirtHemWidth]] as [string, number][]) : []),
  ];
  const shown = rows.filter(([, val]) => Number.isFinite(val) && (val! > 0 || pattern.pieces.length > 0));
  if (!pattern.pieces.length) return <p className="sub">No pieces yet: finished sizes appear when you add a part.</p>;
  return (
    <div className="dims">
      {shown.map(([label, val, id]) => (
        <div key={label}>
          {label} <b data-testid={id}>{f(val!)}</b>
        </div>
      ))}
    </div>
  );
}

