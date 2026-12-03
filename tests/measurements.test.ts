import { describe, expect, it } from 'vitest';
import raw from '../src/assets/mannequins/mannequins.json';
import { DEFAULT_MEASUREMENTS, MEASUREMENT_INFO, Measurements, bodyValue, isTaken, validateMeasurements } from '../src/core/measurements';
import { BUNDLED_TEMPLATES, newProjectFromTemplate, draftProject, parseProject, serializeProject, projectFitChecks } from '../src/core/project';
import { bodyDepths } from '../src/core/garment';
import { GARMENTS, KAFTAN } from '../src/core/garments';
import { IRO_BUBA } from '../src/core/iroBuba';
import { SOKOTO } from '../src/core/sokoto';
import { bustApexes, dartGeometry, dartTowards } from '../src/core/darts';
import { fitChecks } from '../src/core/fitCheck';
import { buildBody } from '../src/sim/body';
import { decodeMannequins, fitFigure, fittedGirth } from '../src/sim/mannequin';
import { dist } from '../src/core/geometry';

const M = DEFAULT_MEASUREMENTS;
const tpl = (id: string) => BUNDLED_TEMPLATES.find((t) => t.id === id)!;

describe("a tailor's measurement book", () => {
  it('has the main eight plus lengths, rounds and bust: 21 in all, each with how to take it', () => {
    expect(MEASUREMENT_INFO).toHaveLength(21);
    expect(new Set(MEASUREMENT_INFO.map((i) => i.key)).size).toBe(21);
    for (const i of MEASUREMENT_INFO) {
      expect(i.how.length).toBeGreaterThan(20);
      expect(i.patternUse.length).toBeGreaterThan(5);
      if (i.estimate) {
        const e = i.estimate(M);
        expect(e, i.key).toBeGreaterThanOrEqual(i.min);
        expect(e, i.key).toBeLessThanOrEqual(i.max);
      }
    }
  });

  it('a measurement not taken is estimated, or not used; the defaults have none taken', () => {
    expect(isTaken(M, 'bicep')).toBe(false);
    expect(bodyValue(M, 'bicep')).toBeCloseTo(2 * Math.PI * 0.052 * M.chest, 6);
    expect(bodyValue(M, 'underBust')).toBe(0);
    expect(bodyValue({ ...M, bicep: 330 }, 'bicep')).toBe(330);
    expect(validateMeasurements(M)).toEqual([]);
  });

  it('flags a number out of range or one that cannot go with the others', () => {
    expect(validateMeasurements({ ...M, bicep: 50 }).join()).toMatch(/Round sleeve/);
    expect(validateMeasurements({ ...M, underBust: 1100 }).join()).toMatch(/Under bust should be less/);
    expect(validateMeasurements({ ...M, thigh: 1200 }).join()).toMatch(/Thigh/);
  });

  it('an older project, saved without them, opens and drafts exactly as before', () => {
    const p = newProjectFromTemplate(tpl('agbada-ensemble'), [], 'Old');
    const before = JSON.stringify(draftProject(p));
    const text = serializeProject(p);
    expect(text).not.toMatch(/shoulderToWaist|bicep/);
    const back = parseProject(text);
    
    expect(JSON.stringify(draftProject(back.project))).toBe(before);
    // and a measurement taken survives a save
    back.project.client.measurements.bicep = 330;
    expect(parseProject(serializeProject(back.project)).project.client.measurements.bicep).toBe(330);
  });

  it('taking a length at its estimate keeps the pattern; a real one moves the waist and hip lines', () => {
    const est = bodyDepths(M);
    const same = bodyDepths({ ...M, shoulderToWaist: est.waist, waistToHip: est.hip - est.waist });
    expect(same.waist).toBeCloseTo(est.waist, 6);
    expect(same.hip).toBeCloseTo(est.hip, 6);

    const long: Measurements = { ...M, shoulderToWaist: 420, waistToHip: 220 };
    const pat = IRO_BUBA.draft(long, { ...IRO_BUBA.defaults, length: 800 });
    const side = pat.pieces.find((p) => p.id === 'front')!.edges.find((e) => e.id === 'sideR')!.points;
    const near = (y: number) => side.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
    expect(near(420).y).toBeCloseTo(420, 0);
    expect(near(420).x).toBeCloseTo((long.waist + IRO_BUBA.defaults.waistEase) / 4, 0);
    expect(near(640).x).toBeCloseTo((long.hip + IRO_BUBA.defaults.hipEase) / 4, 0);
  });

  it('crotch depth and trouser length draft the sokoto', () => {
    const d = SOKOTO.draft({ ...M, rise: 300, trouserLength: 1050 }, SOKOTO.defaults).dimensions;
    expect(d.rise).toBeCloseTo(300 + SOKOTO.defaults.riseEase, 6);
    expect(d.length).toBeCloseTo(1050, 6);
  });

  it('a stomach bigger than the chest widens a kaftan to pass round it', () => {
    const plain = KAFTAN.draft(M, KAFTAN.defaults).dimensions.finishedChest;
    expect(plain).toBeCloseTo(M.chest + KAFTAN.defaults.chestEase, 6);
    expect(KAFTAN.draft({ ...M, stomach: 900 }, KAFTAN.defaults).dimensions.finishedChest).toBeCloseTo(plain, 6);
    expect(KAFTAN.draft({ ...M, stomach: 1150 }, KAFTAN.defaults).dimensions.finishedChest).toBeCloseTo(1150 + KAFTAN.defaults.chestEase, 6);
    // and a shirt's waist
    const shirt = GARMENTS.shirt;
    expect(shirt.draft({ ...M, stomach: 1100 }, shirt.defaults).dimensions.finishedWaist).toBeGreaterThan(shirt.draft(M, shirt.defaults).dimensions.finishedWaist);
  });

  it('the avatar takes its heights and limb rounds from the book', () => {
    const b = buildBody({ ...M, shoulderToWaist: 420, waistToHip: 200, rise: 280, bicep: 360, thigh: 640 });
    expect(b.landmarks.hpsY - b.landmarks.waistY).toBeCloseTo(420, 6);
    expect(b.landmarks.waistY - b.landmarks.hipY).toBeCloseTo(200, 6);
    expect(b.landmarks.waistY - b.torso[0].y).toBeCloseTo(280, 6);
    expect(2 * Math.PI * b.limbs.find((c) => c.name === 'upperArmR')!.ra).toBeCloseTo(360, 6);
    expect(2 * Math.PI * b.limbs.find((c) => c.name === 'thighR')!.ra).toBeCloseTo(640, 6);
  });

  it('the realistic mannequin reads the under bust and stomach on the tape when they are taken', () => {
    const data = decodeMannequins(raw as never);
    const m: Measurements = { ...M, height: 1650, chest: 1000, waist: 800, hip: 1080, underBust: 820, stomach: 900 };
    const body = buildBody(m, 22);
    const fig = data.figures.find((f) => f.id === 'f-average')!;
    const fit = fitFigure(data, fig, body, m);
    const tapes = body.landmarks.tapes!;
    expect(tapes).toHaveLength(2);
    for (const t of tapes) expect(fittedGirth(data, fit.positions, t.y) / t.girth).toBeCloseTo(1, 1);
    expect(fittedGirth(data, fit.positions, body.landmarks.chestY) / m.chest).toBeCloseTo(1, 2);
  });

  it('checks sleeves, armholes and trouser legs against the rounds taken, never against estimates', () => {
    const p = newProjectFromTemplate(tpl('agbada-ensemble'), [], 'T');
    expect(projectFitChecks(p)).toEqual([]);
    p.client.measurements = { ...M, bicep: 330, thigh: 600, armhole: 450, wrist: 170 };
    const ok = projectFitChecks(p);
    expect(ok.length).toBeGreaterThanOrEqual(3);
    expect(ok.every((n) => n.ok)).toBe(true);
    // a set-in armhole too small for the client
    const buba = IRO_BUBA.draft({ ...M, armhole: 600 }, IRO_BUBA.defaults);
    expect(fitChecks(buba, { ...M, armhole: 600 }, 'cm').find((n) => n.key === 'armhole')?.ok).toBe(false);
    // a fitted buba sleeve on a big upper arm
    const tight = fitChecks(IRO_BUBA.draft({ ...M, bicep: 560 }, IRO_BUBA.defaults), { ...M, bicep: 560 }, 'cm');
    expect(tight.find((n) => n.key === 'bicep')?.ok).toBe(false);
    const legs = fitChecks(SOKOTO.draft({ ...M, thigh: 900 }, { ...SOKOTO.defaults, hipEase: 60 }), { ...M, thigh: 900 }, 'cm');
    expect(legs.find((n) => n.key === 'thigh')?.ok).toBe(false);
  });

  it('a dart added on a front aims at the bust point once it is measured', () => {
    const m: Measurements = { ...M, chest: 960, bustPoint: 260, bustSpan: 190 };
    const pat = IRO_BUBA.draft(m, IRO_BUBA.defaults);
    const front = pat.pieces.find((p) => p.id === 'front')!;
    const side = front.edges.find((e) => e.id === 'sideR')!;
    const t = 0.12;
    const aim = dartTowards(front, side.points, t, bustApexes(m))!;
    expect(aim).not.toBeNull();
    const g = dartGeometry(front, side.points, { id: 'd', edgeId: 'sideR', t, width: 20, ...aim });
    expect(dist(g.apex, { x: 95, y: 260 })).toBeGreaterThan(15);
    expect(dist(g.apex, { x: 95, y: 260 })).toBeLessThan(25);
    // not measured, or on the back: the usual default
    expect(dartTowards(front, side.points, t, bustApexes(M))).toBeNull();
    const back = pat.pieces.find((p) => p.id === 'back')!;
    expect(dartTowards(back, back.edges.find((e) => e.id === 'sideR')!.points, t, bustApexes(m))).toBeNull();
  });
});
