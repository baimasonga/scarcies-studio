// Shown on the cutting mat when the garment has no pieces yet: ways to start one.
export interface EmptyMatProps {
  /** a garment from parts with nothing on it yet */
  blankCanvas: boolean;
  clientName: string;
  snapParts(ids: string[], label: string): void;
  onOpenParts(tab: 'build' | 'outfits'): void;
}

export function EmptyMat({ blankCanvas, clientName, snapParts, onOpenParts }: EmptyMatProps) {
  return (
    <div className="empty-mat" data-testid="empty-mat">
      <h2>{blankCanvas ? 'Blank canvas' : 'Nothing to cut yet'}</h2>
      <p>Start your design with one part. Each is drafted from {clientName}'s measurements; add a neckline, sleeves, a collar or a skirt next, then shape any line freehand.</p>
      <div className="empty-starts">
        <button onClick={() => snapParts(['body-drop', 'len-hip', 'sl-short', 'hem-closed'], 'Start: loose top')} data-testid="start-top">
          <b>Loose top</b>
          <small>drop shoulder, like a buba</small>
        </button>
        <button onClick={() => snapParts(['body-fitted', 'len-hip', 'sl-none', 'hem-closed'], 'Start: fitted bodice')} data-testid="start-bodice">
          <b>Fitted bodice</b>
          <small>shaped to chest, waist, hip</small>
        </button>
        <button onClick={() => snapParts(['body-fitted', 'sl-none', 'sk-aline'], 'Start: dress')} data-testid="start-dress">
          <b>Dress</b>
          <small>bodice with a skirt sewn on</small>
        </button>
        <button onClick={() => snapParts(['body-none', 'sk-aline'], 'Start: skirt')} data-testid="start-skirt">
          <b>Skirt</b>
          <small>on its own, elastic waist</small>
        </button>
      </div>
      <div className="row">
        <button className="primary" onClick={() => onOpenParts('build')}>
          Open the parts library
        </button>
        <button onClick={() => onOpenParts('outfits')}>Start from an outfit</button>
      </div>
    </div>
  );
}
