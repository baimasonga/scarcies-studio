import { describe, expect, it } from 'vitest';
import { decodeFrames, encodeFrames, positionsAt, Replay, replayEnd, replayStart } from '../src/tutorial/replay';
import { TUTORIALS } from '../src/tutorial/tutorials';
import { LESSONS } from '../src/learn/lessons';
import kaftan from '../src/tutorial/data/kaftan.replay.json';
import iroBuba from '../src/tutorial/data/iro-buba.replay.json';
import agbada from '../src/tutorial/data/agbada.replay.json';
import kaba from '../src/tutorial/data/kaba.replay.json';

const REPLAYS: Record<string, Replay> = { kaftan: kaftan as unknown as Replay, 'iro-buba': iroBuba as unknown as Replay, agbada: agbada as unknown as Replay, kaba: kaba as unknown as Replay };

describe('drape replays', () => {
  it('frames survive packing to whole millimetres', () => {
    const a = new Float32Array([0, 1000.4, -250.6, 12, 13, 14]);
    const b = new Float32Array([5, 990, -240, 12, 13, 2000]);
    const frames = decodeFrames({ data: encodeFrames([a, b]), vertexCount: 2, frames: [{ t: 0, phase: 'placed' }, { t: 1, phase: 'sewing' }] });
    expect(Array.from(frames[0])).toEqual([0, 1000, -251, 12, 13, 14]);
    expect(Array.from(frames[1])).toEqual([5, 990, -240, 12, 13, 2000]);
    const mid = positionsAt([{ t: 0, phase: 'placed' }, { t: 1, phase: 'sewing' }], frames, 0.5, new Float32Array(6));
    expect(mid[0]).toBeCloseTo(2.5);
    expect(mid[5]).toBeCloseTo(1007);
  });

  it.each(Object.keys(REPLAYS))('the recorded %s decodes, runs forward in time, ends settled with closed seams', (id) => {
    const r = REPLAYS[id];
    expect(r.garment).toBe(id);
    const frames = decodeFrames(r);
    expect(frames).toHaveLength(r.frames.length);
    expect(r.triangles.length % 3).toBe(0);
    expect(Math.max(...r.triangles)).toBeLessThan(r.vertexCount);
    expect(r.uv).toHaveLength(r.vertexCount * 2);
    for (let k = 1; k < r.frames.length; k++) expect(r.frames[k].t).toBeGreaterThanOrEqual(r.frames[k - 1].t);
    expect(r.frames[0].phase).toBe('flat');
    expect(r.frames[r.frames.length - 1].phase).toBe('settled');
    expect(r.result.maxSeamGap).toBeLessThan(3);
    expect(r.result.maxPenetration).toBeLessThan(2);
    // the last frame hangs on the body: nothing far below the floor or above the head
    // (the solver has no floor; the agbada's long corners just brush it)
    const last = frames[frames.length - 1];
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < last.length; i += 3) (minY = Math.min(minY, last[i])), (maxY = Math.max(maxY, last[i]));
    expect(minY).toBeGreaterThan(-25);
    expect(maxY).toBeLessThan(r.body.head.c[1]);
  });
});

describe('tutorials', () => {
  it('every step plays inside its recording and every "try it" lesson exists', () => {
    for (const t of TUTORIALS) {
      const r = REPLAYS[t.replay];
      expect(r, t.replay).toBeTruthy();
      for (const s of t.steps) {
        expect(s.from).toBeGreaterThanOrEqual(replayStart(r));
        expect(s.to).toBeLessThanOrEqual(replayEnd(r) + 0.05);
        expect(s.to).toBeGreaterThanOrEqual(s.from);
      }
      for (const x of t.tryIt) expect(LESSONS.some((l) => l.id === x.lesson), x.lesson).toBe(true);
    }
  });
});
