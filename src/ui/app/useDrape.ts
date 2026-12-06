// The 3D fitting: every garment worn, drafted, dressed on the client's body
// (a realistic mannequin once its data has loaded) and ready for the cloth solver.
import { useEffect, useMemo, useState } from 'react';
import { Project, designParams, projectGarment, wornGarments } from '../../core/project';
import { GarmentParams } from '../../core/garment';
import { garmentDef } from '../../core/garments';
import { visibleShapes } from '../../core/layers';
import { ShapeEdits, applyShapes } from '../../core/shape';
import { DrawnPattern, withDrawn } from '../../core/drawn';
import { buildBody } from '../../sim/body';
import { fitFigure, loadMannequins, mannequinBody, MannequinData, resolveFigure, resolveLook } from '../../sim/mannequin';
import { dressLayers } from '../../sim/ensemble';
import { appliedPieces, headwearShapes } from '../../render/applied';
import { presetById } from '../../sim/solver';
import { useDebounced } from './helpers';

export function useDrape(fullProject: Project, worn: ReturnType<typeof wornGarments>, spacing = 30) {
  // the 3D re-drape waits for typing or dragging to pause; debounce on a value key, objects are recreated every render
  // every garment worn (an ensemble's undergarments too), innermost first
  const simKey = useDebounced(
    JSON.stringify({
      m: fullProject.client.measurements,
      a: fullProject.avatar.armAngleDeg,
      f: resolveFigure(fullProject.avatar, fullProject.template.garment),
      w: worn.map((x) => ({ prefix: x.prefix, t: projectGarment(x.view).id, g: designParams(x.view), s: visibleShapes(x.view.alterations), d: x.view.drawn })),
    }),
    350,
  );
  const simInputs = useMemo(() => JSON.parse(simKey) as { m: Project['client']['measurements']; a: number; f: string; w: { prefix: string; t: string; g: GarmentParams; s: ShapeEdits; d?: DrawnPattern }[] }, [simKey]);
  const simLayers = useMemo(() => simInputs.w.map((x) => ({ prefix: x.prefix, pattern: applyShapes(withDrawn(garmentDef(x.t).draft(simInputs.m, x.g), x.d), x.s) })), [simInputs]);
  // the realistic mannequins are a separate chunk: until it arrives the simple shape stands in
  const [mannequins, setMannequins] = useState<MannequinData | null>(null);
  useEffect(() => {
    let live = true;
    loadMannequins().then((d) => live && setMannequins(d), (e) => console.warn('mannequins', e));
    return () => {
      live = false;
    };
  }, []);
  const figured = useMemo(() => {
    const b = buildBody(simInputs.m, simInputs.a);
    const fig = mannequins?.figures.find((x) => x.id === simInputs.f);
    if (!mannequins || !fig) return { body: b, fit: null };
    const fit = fitFigure(mannequins, fig, b, simInputs.m);
    return { body: mannequinBody(b, fit, mannequins, simInputs.m), fit };
  }, [simInputs, mannequins]);
  const body = figured.body;
  const lookKey = JSON.stringify(resolveLook(fullProject.avatar, simInputs.f));
  const mannequinView = useMemo(
    () => (figured.fit && mannequins ? { fit: figured.fit, data: mannequins, look: JSON.parse(lookKey) } : null),
    [figured, mannequins, lookKey],
  );
  const dressed = useMemo(() => dressLayers(simLayers, body, spacing), [simLayers, body, spacing]);
  const mesh = dressed.mesh;
  const initial = dressed.initial;
  // pockets, yokes and placket strips sewn flat onto the draped cloth, and caps on the head
  const applied = useMemo(() => appliedPieces(simLayers, mesh), [simLayers, mesh]);
  const headwear = useMemo(() => headwearShapes(simLayers, body), [simLayers, body]);
  // the outer garment's fabric drapes the whole ensemble (one preset per drape)
  const fabricPhysics = useMemo(() => presetById(fullProject.fabric.presetId), [fullProject.fabric.presetId]);
  return { mannequins, figured, body, mannequinView, mesh, initial, applied, headwear, fabricPhysics };
}
