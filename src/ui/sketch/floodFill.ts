// Paint-bucket fill for the sketchbook: the area around a point that is the
// same colour as the point (within a tolerance), bounded by lines on any layer.
// Returns a mask, grown a little so the fill tucks under the lines.

export interface FillMask {
  mask: Uint8Array;
  width: number;
  height: number;
  /** bounds of the filled area, inclusive */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  count: number;
}

export function floodMask(rgba: Uint8ClampedArray, width: number, height: number, sx: number, sy: number, tolerance = 40, grow = 2): FillMask | null {
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
  const at = (x: number, y: number) => (y * width + x) * 4;
  const s = at(sx, sy);
  const r0 = rgba[s], g0 = rgba[s + 1], b0 = rgba[s + 2], a0 = rgba[s + 3];
  const same = (i: number) => {
    const a = rgba[i + 3];
    // compare premultiplied against white paper, so transparent counts as paper
    const pr = (rgba[i] * a + 255 * (255 - a)) / 255, pg = (rgba[i + 1] * a + 255 * (255 - a)) / 255, pb = (rgba[i + 2] * a + 255 * (255 - a)) / 255;
    const qr = (r0 * a0 + 255 * (255 - a0)) / 255, qg = (g0 * a0 + 255 * (255 - a0)) / 255, qb = (b0 * a0 + 255 * (255 - a0)) / 255;
    return Math.abs(pr - qr) + Math.abs(pg - qg) + Math.abs(pb - qb) <= tolerance * 3;
  };
  const mask = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  let x0 = sx, x1 = sx, y0 = sy, y1 = sy, count = 0;
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    while (x >= 0 && !mask[y * width + x] && same(at(x, y))) x--;
    x++;
    let up = false, down = false;
    while (x < width && !mask[y * width + x] && same(at(x, y))) {
      mask[y * width + x] = 1;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (y > 0) {
        const m = !mask[(y - 1) * width + x] && same(at(x, y - 1));
        if (m && !up) stack.push(x, y - 1);
        up = m;
      }
      if (y < height - 1) {
        const m = !mask[(y + 1) * width + x] && same(at(x, y + 1));
        if (m && !down) stack.push(x, y + 1);
        down = m;
      }
      x++;
    }
  }
  // grow the mask so the colour runs under anti-aliased line edges
  let cur = mask;
  for (let g = 0; g < grow; g++) {
    const next = cur.slice();
    for (let y = Math.max(0, y0 - 1); y <= Math.min(height - 1, y1 + 1); y++)
      for (let x = Math.max(0, x0 - 1); x <= Math.min(width - 1, x1 + 1); x++) {
        const i = y * width + x;
        if (cur[i]) continue;
        if ((x > 0 && cur[i - 1]) || (x < width - 1 && cur[i + 1]) || (y > 0 && cur[i - width]) || (y < height - 1 && cur[i + width])) next[i] = 1;
      }
    cur = next;
    x0 = Math.max(0, x0 - 1);
    y0 = Math.max(0, y0 - 1);
    x1 = Math.min(width - 1, x1 + 1);
    y1 = Math.min(height - 1, y1 + 1);
  }
  return { mask: cur, width, height, x0, y0, x1, y1, count };
}
