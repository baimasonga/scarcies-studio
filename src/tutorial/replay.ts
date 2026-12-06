// A recorded drape: the cloth's positions at moments of a simulation, played back
// in a tutorial with no physics on the viewer's device (cheap phones, weak data).
// Positions are whole millimetres, stored as 16-bit numbers: the first frame as is,
// every later frame as the change from the one before (small numbers, which the
// server's compression shrinks well).

import type { BodyModel } from '../sim/body';

export interface ReplayFrame {
  /** seconds; below 0 the pieces are still flat or being placed, 0 is when sewing starts */
  t: number;
  phase: 'flat' | 'placed' | 'sewing' | 'settling' | 'settled';
}

export interface Replay {
  format: 'scarcies-replay';
  version: 1;
  garment: string;
  title: string;
  vertexCount: number;
  /** 3 vertex indices per triangle */
  triangles: number[];
  /** flat pattern coordinates per vertex (mm), for the fabric print */
  uv: number[];
  pieces: { id: string; start: number; count: number }[];
  body: BodyModel;
  frames: ReplayFrame[];
  /** base64 of Int16 values: frame 0 absolute, then per-frame differences, vertexCount * 3 per frame */
  data: string;
  /** how the recorded drape ended */
  result: { maxSeamGap: number; maxPenetration: number; meanStretch: number };
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Packs frames of positions (mm) into the replay's data string. */
export function encodeFrames(frames: Float32Array[]): string {
  if (!frames.length) return '';
  const n = frames[0].length;
  const out = new Int16Array(n * frames.length);
  const prev = new Int32Array(n);
  frames.forEach((f, k) => {
    for (let i = 0; i < n; i++) {
      const v = Math.round(f[i]);
      const d = k === 0 ? v : v - prev[i];
      if (d > 32767 || d < -32768) throw new Error('replay frame moves too far for 16 bits');
      out[k * n + i] = d;
      prev[i] = v;
    }
  });
  return toBase64(new Uint8Array(out.buffer));
}

/** Unpacks the data string into one Float32Array of positions per frame. */
export function decodeFrames(r: Pick<Replay, 'data' | 'vertexCount' | 'frames'>): Float32Array[] {
  const bytes = fromBase64(r.data);
  const vals = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const n = r.vertexCount * 3;
  if (vals.length !== n * r.frames.length) throw new Error('replay data does not match its frames');
  const out: Float32Array[] = [];
  const acc = new Int32Array(n);
  for (let k = 0; k < r.frames.length; k++) {
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = acc[i] = k === 0 ? vals[i] : acc[i] + vals[k * n + i];
    out.push(f);
  }
  return out;
}

/** Positions at time t, blended between the two nearest frames. Writes into `into`. */
export function positionsAt(frames: ReplayFrame[], data: Float32Array[], t: number, into: Float32Array): Float32Array {
  if (t <= frames[0].t) return (into.set(data[0]), into);
  const last = frames.length - 1;
  if (t >= frames[last].t) return (into.set(data[last]), into);
  let k = 0;
  while (k < last - 1 && frames[k + 1].t <= t) k++;
  const a = data[k];
  const b = data[k + 1];
  const w = (t - frames[k].t) / (frames[k + 1].t - frames[k].t || 1);
  for (let i = 0; i < into.length; i++) into[i] = a[i] + (b[i] - a[i]) * w;
  return into;
}

export const replayStart = (r: Pick<Replay, 'frames'>) => r.frames[0].t;
export const replayEnd = (r: Pick<Replay, 'frames'>) => r.frames[r.frames.length - 1].t;
