import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, serializeProject, parseProject, designParams, partView } from '../src/core/project';
import { blockFromProject, projectFromBlock, serializeBlocks, mergeBlocks, EMPTY_BLOCKS } from '../src/core/blocks';
import { BUNDLED_ASSETS } from '../src/assets/catalog';
import { DEFAULT_MEASUREMENTS } from '../src/core/measurements';
import { autoSokotoLength } from '../src/core/sokoto';
import { sewingLoop } from '../src/core/pattern';

const tpl = (id: string) => BUNDLED_TEMPLATES.find((t) => t.id === id)!;
const outline = (p: ReturnType<typeof draftProject>) => p.pieces.map((pc) => [pc.id, sewingLoop(pc).map((q) => [Math.round(q.x * 100), Math.round(q.y * 100)])]);

describe('workshop blocks', () => {
  it('saves the design with its alterations and shape edits, and a new project from it drafts the same pattern on the same client', () => {
    const p = newProjectFromTemplate(tpl('kaftan-classic'), BUNDLED_ASSETS, 'Ama');
    p.client.measurements = { ...p.client.measurements, chest: 1080, height: 1690 };
    p.alterations = [
      { id: 'a', name: 'Shorter', visible: true, tool: 'manual', deltas: { length: -60 } },
      { id: 'b', name: 'Hidden idea', visible: false, tool: 'manual', deltas: { chestEase: 200 } },
      { id: 'c', name: 'Lower side', visible: true, tool: 'reshape', deltas: {}, shape: { front: { nodes: { 'sideR@0': { dx: 12, dy: 20 } }, inserted: [], deleted: [] } } },
    ];
    const b = blockFromProject(p, 'Ama kaftan', 'Prefers it shorter');
    expect(b.garmentType).toBe('kaftan');
    expect(b.garment.length).toBe(p.garment.length - 60);
    expect(b.garment.chestEase).toBe(p.garment.chestEase); // hidden layers are not part of the block
    expect(b.client?.name).toBe('Ama');
    expect(b.shape?.front.nodes['sideR@0']).toEqual({ dx: 12, dy: 20 });
    const q = projectFromBlock(b, BUNDLED_ASSETS);
    expect(q.template.id).toBe(`block:${b.id}`);
    expect(q.client.measurements).toEqual(p.client.measurements);
    expect(q.motifs).toEqual([]);
    expect(q.trims).toEqual([]);
    expect(outline(draftProject(q))).toEqual(outline(draftProject(p)));
    // the project from a block saves and reopens like any other
    const back = parseProject(serializeProject(q)).project;
    expect(outline(draftProject(back))).toEqual(outline(draftProject(q)));
  });

  it('a house block keeps automatic values automatic, so it drafts to each new body', () => {
    const p = newProjectFromTemplate(tpl('sokoto'), BUNDLED_ASSETS, 'Kofi');
    p.alterations = [{ id: 'a', name: 'Fuller', visible: true, tool: 'manual', deltas: { hipEase: 80 } }];
    const b = blockFromProject(p, 'House sokoto', '', false);
    expect(b.client).toBeUndefined();
    expect(b.garment.length).toBe(0); // 0 = to the ankle, whoever wears it
    expect(b.garment.hipEase).toBe(p.garment.hipEase + 80);
    const q = projectFromBlock(b, BUNDLED_ASSETS);
    expect(q.client.measurements).toEqual(DEFAULT_MEASUREMENTS);
    q.client.measurements.height = 1900;
    expect(draftProject(q).dimensions.length).toBeCloseTo(autoSokotoLength(q.client.measurements), 6);
    expect(designParams(q).hipEase).toBe(b.garment.hipEase);
  });

  it('can be saved from one garment of an ensemble', () => {
    const p = newProjectFromTemplate(tpl('agbada-ensemble'), BUNDLED_ASSETS, 'Tunde');
    const b = blockFromProject(partView(p, 2), 'Tunde buba');
    expect(b.garmentType).toBe('kaftan');
    expect(draftProject(projectFromBlock(b, BUNDLED_ASSETS)).dimensions).toEqual(draftProject(partView(p, 2)).dimensions);
  });

  it('export and import: blocks already there and broken entries are skipped', () => {
    const p = newProjectFromTemplate(tpl('shirt-classic'), BUNDLED_ASSETS, 'Sia');
    const b = blockFromProject(p, 'Sia shirt');
    const text = serializeBlocks({ version: 1, blocks: [b] });
    const first = mergeBlocks(EMPTY_BLOCKS, text);
    expect(first.added).toBe(1);
    expect(first.library.blocks[0]).toEqual(b);
    expect(mergeBlocks(first.library, text).added).toBe(0);
    const junk = JSON.stringify({ format: 'scarcies-studio-blocks', blocks: [{ id: 'x', name: 'bad', garmentType: 'cape', garment: {} }, { id: 'y', name: 'nan', garmentType: 'shirt', garment: { length: 'long' } }] });
    expect(mergeBlocks(EMPTY_BLOCKS, junk).added).toBe(0);
    expect(() => mergeBlocks(EMPTY_BLOCKS, '{"format":"other"}')).toThrow(/not a Scarcies Studio blocks file/);
    expect(() => mergeBlocks(EMPTY_BLOCKS, 'nope')).toThrow(/not valid JSON/);
  });
});
