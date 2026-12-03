import { describe, it, expect } from 'vitest';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, addPart, removePart, wornGarments, partView, draftProject, serializeProject, parseProject } from '../src/core/project';

const tpl = (id: string) => BUNDLED_TEMPLATES.find((t) => t.id === id)!;

describe('ensemble: add and remove garments', () => {
  it('adds trousers under a kaftan, innermost, from the sokoto block in the same fabric', () => {
    const p0 = newProjectFromTemplate(tpl(BUNDLED_TEMPLATES[0].id), []);
    expect(p0.parts ?? []).toHaveLength(0);
    const { project, index } = addPart(p0, 'sokoto');
    expect(index).toBe(1);
    expect(project.parts!.map((x) => x.id)).toEqual(['sokoto']);
    expect(project.parts![0].fabric.assetId).toBe(p0.fabric.assetId);
    expect(wornGarments(project).map((w) => w.name)).toEqual(['Sokoto', wornGarments(p0)[0].name]);
    expect(draftProject(partView(project, index)).garment).toBe('sokoto');
  });

  it('a top goes just under the main garment; a second of the same kind gets its own id and name', () => {
    let p = newProjectFromTemplate(tpl('agbada-ensemble'), []);
    expect(p.parts!.map((x) => x.id)).toEqual(['sokoto', 'buba']);
    const r = addPart(p, 'kaftan');
    p = r.project;
    expect(r.index).toBe(3);
    expect(p.parts!.map((x) => x.id)).toEqual(['sokoto', 'buba', 'kaftan']);
    expect(p.parts![2].name).toBe('Buba 2');
  });

  it('a shirt goes under a buba already worn (its narrow sleeves inside the wide ones)', () => {
    const r = addPart(newProjectFromTemplate(tpl('agbada-ensemble'), []), 'shirt');
    expect(r.project.parts!.map((x) => x.id)).toEqual(['sokoto', 'shirt', 'buba']);
    expect(r.index).toBe(2);
    expect(draftProject(partView(r.project, r.index)).garment).toBe('shirt');
    // with no top worn yet, it goes just under the main garment
    const k = addPart(addPart(newProjectFromTemplate(tpl(BUNDLED_TEMPLATES[0].id), []), 'sokoto').project, 'shirt').project;
    expect(k.parts!.map((x) => x.id)).toEqual(['sokoto', 'shirt']);
  });

  it('removes a garment; with none left the project is a single garment again, and it saves and loads', () => {
    let p = addPart(newProjectFromTemplate(tpl(BUNDLED_TEMPLATES[0].id), []), 'sokoto').project;
    p = removePart(p, 'sokoto');
    expect(p.parts).toBeUndefined();
    const q = addPart(newProjectFromTemplate(tpl('agbada-ensemble'), []), 'shirt').project;
    const back = parseProject(serializeProject(removePart(q, 'buba')));
    expect(back.project.parts!.map((x) => x.id)).toEqual(['sokoto', 'shirt']);
  });
});
