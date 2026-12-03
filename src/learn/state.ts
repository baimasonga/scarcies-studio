// The summary of a project and the workspace that lesson and exercise checks read.

import type { Project } from '../core/project';
import { designParams, projectGarment } from '../core/project';
import { visibleShapes } from '../core/layers';
import type { ToolId } from '../core/tools';
import type { LearnEvent, LearnState, StageName } from './lessons';

export interface Workspace {
  stage: StageName;
  tool: ToolId;
  selection: string;
  seams: number;
  seamProblems: number;
  events: Partial<Record<LearnEvent, number>>;
}

/** `project` is the garment being worked on (in an ensemble, its part view). */
export function learnState(project: Project, ws: Workspace): LearnState {
  const shapes = visibleShapes(project.alterations);
  let darts = 0;
  const points: Record<string, unknown> = {};
  for (const [piece, s] of Object.entries(shapes)) {
    darts += s.darts?.length ?? 0;
    if (Object.keys(s.nodes ?? {}).length || s.inserted?.length || s.deleted?.length) points[piece] = { n: s.nodes, i: s.inserted, d: s.deleted };
  }
  return {
    garment: projectGarment(project).id,
    unit: project.client.unit,
    measurements: { ...project.client.measurements },
    design: { ...designParams(project) },
    alterations: project.alterations.length,
    hiddenAlterations: project.alterations.filter((a) => !a.visible).length,
    shapeSig: JSON.stringify(points),
    darts,
    pieceFabrics: Object.keys(project.pieceFabrics ?? {}).length,
    motifs: project.motifs.length,
    fittings: project.fittings.length,
    seams: ws.seams,
    seamProblems: ws.seamProblems,
    stage: ws.stage,
    tool: ws.tool,
    selection: ws.selection,
    events: { ...ws.events },
  };
}
