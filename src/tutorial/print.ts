// The fabric on the tutorial garment: a wax-print style repeat drawn in code
// (concentric rings and dots, an original design), so no picture has to download.
import * as THREE from 'three';

export function printTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1f3b73';
  g.fillRect(0, 0, 256, 256);
  const ring = (x: number, y: number) => {
    const cols = ['#f2b632', '#c8431d', '#f6ead2', '#2a7a5e', '#f2b632'];
    cols.forEach((col, i) => {
      g.beginPath();
      g.arc(x, y, 58 - i * 11, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    });
  };
  for (const [x, y] of [[64, 64], [192, 192], [192, -64], [-64, 192], [192, 64 + 256], [64 + 256, 192], [-64, -64], [320, 320], [320, -64], [-64, 320]]) ring(x, y);
  g.fillStyle = '#f6ead2';
  for (const [x, y] of [[192, 64], [64, 192], [0, 0], [256, 0], [0, 256], [256, 256]]) {
    g.beginPath();
    g.arc(x, y, 9, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
