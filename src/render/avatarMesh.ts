import * as THREE from 'three';
import { BodyModel, stationAt, Capsule } from '../sim/body';

const SKIN = new THREE.MeshStandardMaterial({ color: 0x8a6a55, roughness: 0.75, metalness: 0, side: THREE.DoubleSide });

function stadiumRing(l: number, r: number, n = 18) {
  // right half-circle centred at +l, then left half-circle at -l, closed
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    pts.push([l + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI;
    pts.push([-l + r * Math.cos(a), r * Math.sin(a)]);
  }
  pts.push(pts[0]);
  return pts;
}

function torsoGeometry(body: BodyModel): THREE.BufferGeometry {
  const rows: { y: number; l: number; r: number }[] = [];
  const t = body.torso;
  for (let y = t[0].y; y < body.top.y; y += 15) {
    const s = stationAt(body, y)!;
    rows.push({ y, l: s.l, r: s.r });
  }
  const top = body.top;
  for (let i = 0; i <= 10; i++) {
    const h = (i / 10) * top.r;
    rows.push({ y: top.y + h, l: top.l, r: Math.sqrt(Math.max(0, top.r * top.r - h * h)) });
  }
  const ringN = stadiumRing(1, 1).length;
  const pos: number[] = [];
  for (const row of rows) for (const [x, z] of stadiumRing(row.l, row.r)) pos.push(x, row.y, z);
  const idx: number[] = [];
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < ringN - 1; i++) {
      const a = j * ringN + i;
      const b = a + ringN;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  // bottom cap
  const c = pos.length / 3;
  pos.push(0, rows[0].y, 0);
  for (let i = 0; i < ringN - 1; i++) idx.push(c, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function limbMesh(c: Capsule): THREE.Group {
  const g = new THREE.Group();
  const a = new THREE.Vector3(...c.a);
  const b = new THREE.Vector3(...c.b);
  const len = a.distanceTo(b);
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(c.rb, c.ra, len, 24, 1, true), SKIN);
  cyl.position.copy(a.clone().add(b).multiplyScalar(0.5));
  cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.add(cyl);
  for (const [p, r] of [[a, c.ra], [b, c.rb]] as const) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), SKIN);
    s.position.copy(p);
    g.add(s);
  }
  return g;
}

export function buildAvatarObject(body: BodyModel): THREE.Group {
  const root = new THREE.Group();
  root.name = 'avatar';
  root.add(new THREE.Mesh(torsoGeometry(body), SKIN));
  for (const c of body.limbs) root.add(limbMesh(c));
  const head = new THREE.Mesh(new THREE.SphereGeometry(body.head.r, 32, 24), SKIN);
  head.position.set(...body.head.c);
  head.scale.set(0.85, 1.1, 0.95);
  root.add(head);
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return root;
}

export function disposeObject(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) m.geometry.dispose();
  });
}
