// Starting a practice exercise: a fresh project from a bundled template, on the
// exercise's client, with the exercise attached as the project's assignment.

import { BUNDLED_TEMPLATES, Project, newProjectFromTemplate, Asset } from '../core/project';
import { DEFAULT_MEASUREMENTS } from '../core/measurements';
import { newId } from '../core/layers';
import type { Assignment, Exercise } from './assignments';

export function exerciseProject(ex: Exercise, assets: Asset[], student?: Assignment['student']): Project {
  const t = BUNDLED_TEMPLATES.find((x) => x.id === ex.start.template) ?? BUNDLED_TEMPLATES[0];
  const p = newProjectFromTemplate(t, assets, ex.start.client.name);
  p.name = ex.title;
  p.client = { name: ex.start.client.name, unit: ex.start.client.unit, measurements: { ...DEFAULT_MEASUREMENTS, ...ex.start.client.measurements } };
  p.garment = { ...p.garment, ...(ex.start.garment as Record<string, number>) };
  if (ex.start.brokenSeam)
    // the top of the front right slit moved up 3 cm on its own, as with Alt-drag: the back no longer matches
    p.alterations.push({ id: newId('alt'), name: 'Moved side seam', visible: true, tool: 'freehand', deltas: {}, shape: { front: { nodes: { 'slitR@0': { dx: 0, dy: -30 } }, inserted: [], deleted: [] } } });
  const { start: _s, minutes: _m, ...assignment } = ex;
  p.assignment = { ...structuredClone(assignment), student: student ? { ...student } : undefined };
  return p;
}
