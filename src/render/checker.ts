// A test check for the fitting mirror, like the check a pattern maker drapes
// in calico: equal squares laid on the cut pieces at real size along the
// grain. Where the cloth stretches the squares grow, where it shears they
// lean, and where it hangs off grain the lines tilt.

/** one tile of the texture covers this many mm of cloth, both ways */
export const CHECK_TILE_MM = 100;
/** squares per tile, each way (2.5 cm squares) */
const CELLS = 4;

let cached: HTMLCanvasElement | null = null;

export function checkerCanvas(): HTMLCanvasElement {
  if (cached) return cached;
  const px = 512;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const cell = px / CELLS;
  for (let i = 0; i < CELLS; i++)
    for (let j = 0; j < CELLS; j++) {
      // colours run diagonally so lean and twist are easy to follow across the cloth
      const hue = ((i + j) * 360) / (2 * CELLS);
      g.fillStyle = `hsl(${hue} 70% ${(i + j) % 2 ? 62 : 72}%)`;
      g.fillRect(i * cell, j * cell, cell, cell);
      // a dot in each square shows its centre
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc((i + 0.5) * cell, (j + 0.5) * cell, cell * 0.09, 0, Math.PI * 2);
      g.fill();
    }
  g.strokeStyle = 'rgba(30,30,40,0.55)';
  g.lineWidth = 3;
  for (let k = 1; k < CELLS; k++) {
    g.beginPath();
    g.moveTo(k * cell, 0);
    g.lineTo(k * cell, px);
    g.moveTo(0, k * cell);
    g.lineTo(px, k * cell);
    g.stroke();
  }
  // bold lines every 10 cm (the tile's edges; each edge draws half the line)
  g.strokeStyle = 'rgba(20,20,30,0.9)';
  g.lineWidth = 10;
  g.strokeRect(0, 0, px, px);
  cached = c;
  return c;
}
