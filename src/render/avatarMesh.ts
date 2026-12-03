import * as THREE from 'three';
import { BodyModel, stationAt, Capsule } from '../sim/body';
import { hairShell } from '../sim/mannequin';
import type { FittedMannequin, MannequinData } from '../sim/mannequin';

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
    if (!m.isMesh) return;
    m.geometry.dispose();
    if (m.material !== SKIN) (m.material as THREE.Material).dispose();
  });
}

// ------------------------------------------------------------ realistic mannequin

export interface MannequinLook {
  skin: string;
  hair: string;
  hairColour: string;
}

/** Plain off-white fitting-room underwear */
const UNDERWEAR = new THREE.Color('#e6e0d6');

function skinMaterial(look: MannequinLook, paint: number): THREE.MeshStandardMaterial {
  const skin = new THREE.Color(look.skin);
  const hair = new THREE.Color(look.hairColour);
  // lips a little deeper and warmer than the skin
  const lip = skin.clone().multiplyScalar(0.7).lerp(new THREE.Color(0.24, 0.07, 0.06), 0.18);
  const mat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.58, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHair = { value: hair };
    sh.uniforms.uLip = { value: lip };
    sh.uniforms.uCloth = { value: UNDERWEAR };
    sh.uniforms.uPaint = { value: paint };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fields;\nvarying vec4 vFields;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFields = fields;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFields;\nuniform vec3 uHair;\nuniform vec3 uLip;\nuniform vec3 uCloth;\nuniform float uPaint;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 c = diffuseColor.rgb;
        c = mix(c, uLip, vFields.z * 0.85);
        c = mix(c, uHair, vFields.y * 0.88);
        c = mix(c, uHair, clamp(vFields.x * uPaint, 0.0, 1.0) * 0.93);
        // the underwear's edge is a distance (mm) interpolated across each triangle: a crisp, smooth line
        c = mix(c, uCloth, smoothstep(-0.8, 0.8, vFields.w));
        diffuseColor.rgb = c;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // hair and cotton are matt, skin has a soft sheen
        roughnessFactor = mix(roughnessFactor, 0.95, max(max(vFields.y, clamp(vFields.x * uPaint, 0.0, 1.0)), smoothstep(-0.8, 0.8, vFields.w)));`,
      );
  };
  mat.customProgramCacheKey = () => 'mannequin-skin';
  return mat;
}

/**
 * The painted hairline is a mask per vertex, so its edge follows the mesh's
 * triangles: a hard, zigzag line round the face that read as a helmet. A few
 * rounds of averaging over neighbouring vertices fade it out over several
 * millimetres, as a real hairline thins; the hair inside stays fully painted.
 */
function softenHairline(fields: Float32Array, tris: ArrayLike<number>, n: number) {
  const nb: number[][] = Array.from({ length: n }, () => []);
  for (let k = 0; k < tris.length; k += 3)
    for (let e = 0; e < 3; e++) {
      const a = tris[k + e], b = tris[k + ((e + 1) % 3)];
      nb[a].push(b);
      nb[b].push(a);
    }
  let m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = fields[4 * i];
  const orig = m.slice();
  for (let it = 0; it < 3; it++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 2 * m[i];
      for (const j of nb[i]) s += m[j] / nb[i].length * 2;
      next[i] = s / 4;
    }
    m = next;
  }
  // full inside the hair (where it was painted and its neighbours were too), fading at the edge
  for (let i = 0; i < n; i++) fields[4 * i] = orig[i] > 0 ? Math.min(orig[i], m[i] * 1.35) : m[i] * 0.8;
}

function eyeball(r: number): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, 24, 16);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const white = new THREE.Color('#e9e3da'), iris = new THREE.Color('#2b1a12'), pupil = new THREE.Color('#050404');
  for (let i = 0; i < pos.count; i++) {
    const a = Math.acos(Math.max(-1, Math.min(1, pos.getZ(i) / r)));
    const c = a < 0.2 ? pupil : a < 0.5 ? iris : white;
    col.set([c.r, c.g, c.b], 3 * i);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 }));
}

/**
 * A realistic mannequin, fitted to the client (src/sim/mannequin.ts). The skin
 * is drawn 2.5 mm inside the collision surface so cloth resting on it (whose
 * triangles cut a little inside round curves) does not show skin through it.
 * Hair is hidden under headwear (a cap sits on it), leaving the scalp painted.
 */
export function buildMannequinObject(fit: FittedMannequin, data: MannequinData, look: MannequinLook, opts: { hideHair?: boolean } = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = 'avatar';
  const style = data.hair.styles.find((s) => s.id === look.hair) ?? data.hair.styles[1];
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(fit.positions);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(data.triangles), 1));
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < pos.length; i++) pos[i] -= 2.5 * (nrm.array as Float32Array)[i];
  g.computeVertexNormals();
  const n = data.vertexCount;
  const fields = new Float32Array(n * 4);
  const uw = fit.figure.underwear;
  for (let i = 0; i < n; i++) {
    fields[4 * i] = data.masks[3 * i] / 255;
    fields[4 * i + 1] = data.masks[3 * i + 1] / 255;
    fields[4 * i + 2] = data.masks[3 * i + 2] / 255;
    fields[4 * i + 3] = (uw[i] - 128) / 4;
  }
  softenHairline(fields, data.triangles, n);
  g.setAttribute('fields', new THREE.BufferAttribute(fields, 4));
  const shell = opts.hideHair ? null : hairShell(data, fit, style);
  // a painted scalp under a cap or a shell; low cut and shaved paint as they are
  const paint = opts.hideHair ? 0.8 : shell ? 1 : style.paint;
  const skin = new THREE.Mesh(g, skinMaterial(look, paint));
  skin.name = 'skin';
  root.add(skin);
  for (const e of fit.eyes) {
    const m = eyeball(e.r * 0.78);
    m.position.set(...e.c);
    m.userData.baseY = e.c[1];
    root.add(m);
  }
  if (shell) {
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(shell.positions, 3));
    hg.setIndex(new THREE.BufferAttribute(shell.triangles, 1));
    hg.computeVertexNormals();
    const base = new THREE.Color(look.hairColour);
    const col = new Float32Array(shell.shade.length * 4);
    shell.shade.forEach((v, i) => {
      const f = 0.45 + 0.75 * v;
      col.set([base.r * f, base.g * f, base.b * f, shell.alpha[i]], 4 * i);
    });
    hg.setAttribute('color', new THREE.BufferAttribute(col, 4));
    // short hair's edge fades out (alpha), so the hairline is soft, not the hard line where the shell meets the skin
    root.add(new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: shell.soft, alphaTest: shell.soft ? 0.02 : 0, roughness: 0.92 })));
  }
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return root;
}

/**
 * Puts a realistic mannequin into a pose: the skin follows the posed surface
 * (drawn 2.5 mm inside it, as built) and the head's eyes and hair drop with the
 * figure. The head itself never turns, so they only move up or down.
 */
export function poseAvatar(root: THREE.Object3D, posed: { positions: Float32Array; lift: number }) {
  const skin = root.getObjectByName('skin') as THREE.Mesh | undefined;
  if (!skin) return;
  const g = skin.geometry;
  const attr = g.getAttribute('position') as THREE.BufferAttribute;
  const pos = attr.array as Float32Array;
  if (pos.length !== posed.positions.length) return;
  pos.set(posed.positions);
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal').array as Float32Array;
  for (let i = 0; i < pos.length; i++) pos[i] -= 2.5 * nrm[i];
  attr.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  for (const c of root.children) if (c !== skin) c.position.y = (c.userData.baseY ?? 0) + posed.lift;
}
