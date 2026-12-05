// Grade sizes: the whole design drafted in a range of sizes at once, the
// sizes nested on each piece, a grade chart, and the prints a workshop or a
// class needs (the nest at 1:1, the grade chart, every size tiled on A4).
// The grading itself is in core/grading.ts; this window gathers the choices.

import { useEffect, useMemo, useState } from "react";
import { Project } from "../../core/project";
import {
  CHART_KEYS,
  CHART_LABELS,
  GradeFrom,
  SIZE_COLOURS,
  SIZE_DASH,
  SIZE_IDS,
  SizeChart,
  SizeId,
  gradeProject,
  gradeTable,
} from "../../core/grading";
import { Unit, fromDisplay, toDisplay } from "../../core/measurements";
import { NestPiece, nestPieces } from "../../export/grading";

interface Props {
  project: Project;
  charts: SizeChart[];
  onCharts(c: SizeChart[]): void;
  onResetCharts(): void;
  initial: { chartId: string; base: SizeId; sizes: SizeId[]; from: GradeFrom };
  onPrint(
    kind: "nest" | "nest-svg" | "chart" | "tiled",
    state: { chart: SizeChart; base: SizeId; sizes: SizeId[]; from: GradeFrom },
  ): void;
  busy: string | null;
  onClose(): void;
}

const dashArray = (d?: number[]) =>
  d ? d.map((x) => x * 3).join(" ") : undefined;

function NestPicture({ np, base }: { np: NestPiece; base?: SizeId }) {
  const b = np.bounds;
  const pad = 30;
  const w = b.maxX - b.minX + 2 * pad;
  const h = b.maxY - b.minY + 2 * pad;
  const path = (pts: { x: number; y: number }[]) =>
    pts
      .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ") + "Z";
  return (
    <svg
      viewBox={`${b.minX - pad} ${b.minY - pad} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      data-testid="grade-nest"
    >
      {[...np.loops].reverse().map((l) => (
        <path
          key={l.size}
          d={path(l.cut)}
          fill={l.size === base ? "#f6ecd9" : "none"}
          stroke={SIZE_COLOURS[l.size]}
          strokeWidth={l.size === base ? 4 : 2.6}
          strokeDasharray={dashArray(SIZE_DASH[l.size])}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {np.loops
        .filter((l) => l.base)
        .map((l) => (
          <path
            key="sew"
            d={path(l.sew)}
            fill="none"
            stroke="#8a8378"
            strokeWidth={1}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      <line
        x1={np.grain[0].x}
        y1={np.grain[0].y}
        x2={np.grain[1].x}
        y2={np.grain[1].y}
        stroke="#3d2b1f"
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function GradeDialog({
  project,
  charts,
  onCharts,
  onResetCharts,
  initial,
  onPrint,
  busy,
  onClose,
}: Props) {
  const unit: Unit = project.client.unit;
  const [chartId, setChartId] = useState(initial.chartId);
  const [base, setBase] = useState<SizeId>(initial.base);
  const [sizes, setSizes] = useState<SizeId[]>(initial.sizes);
  const [from, setFrom] = useState<GradeFrom>(initial.from);
  const [pieceKey, setPieceKey] = useState<string | null>(null);
  const [editChart, setEditChart] = useState(false);
  const chart = charts.find((c) => c.id === chartId) ?? charts[0];
  useEffect(() => {
    const down = (e: KeyboardEvent) =>
      e.key === "Escape" && (e.preventDefault(), onClose());
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [onClose]);

  // the sample size is always in the range when grading from the client
  const range = useMemo(
    () =>
      SIZE_IDS.filter(
        (s) => sizes.includes(s) || (from === "client" && s === base),
      ),
    [sizes, base, from],
  );
  const graded = useMemo(
    () => gradeProject(project, { chart, sizes: range, base, from }),
    [project, chart, range, base, from],
  );
  const nest = useMemo(() => nestPieces(graded), [graded]);
  const table = useMemo(() => gradeTable(graded), [graded]);
  const shown = nest.find((n) => n.key === pieceKey) ?? nest[0];
  const shownRow = table.find((r) => r.id === shown?.key);
  const problems = graded.flatMap((s) =>
    s.problems.map((p) => `${s.size}: ${p}`),
  );
  const n1 = (mm: number) =>
    unit === "cm" ? (mm / 10).toFixed(1) : (mm / 25.4).toFixed(2);
  const toggle = (s: SizeId) =>
    setSizes(sizes.includes(s) ? sizes.filter((x) => x !== s) : [...sizes, s]);
  const step = (vals: Partial<Record<SizeId, number>>, s: SizeId) => {
    const i = range.indexOf(s);
    if (i <= 0 || vals[s] === undefined || vals[range[i - 1]] === undefined)
      return "";
    const d = vals[s]! - vals[range[i - 1]]!;
    return Math.abs(d) < 0.5 ? "±0" : `${d > 0 ? "+" : "−"}${n1(Math.abs(d))}`;
  };
  const setCell = (s: SizeId, k: (typeof CHART_KEYS)[number], val: number) =>
    onCharts(
      charts.map((c) =>
        c.id === chart.id
          ? {
              ...c,
              sizes: {
                ...c.sizes,
                [s]: { ...c.sizes[s], [k]: Math.round(fromDisplay(val, unit)) },
              },
            }
          : c,
      ),
    );
  const state = { chart, base, sizes: range, from };
  const pieces = shown ? nest : [];

  return (
    <div
      className="lib-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`lib gradedlg${editChart ? " editing" : ""}`}
        role="dialog"
        aria-label="Grade sizes"
        data-testid="grade-dialog"
      >
        <div className="lib-head">
          <h2>Grade sizes</h2>
          <span className="sub">
            {project.name} · sample: {project.client.name}
          </span>
          <span className="spacer" />
          <button
            className="x"
            onClick={onClose}
            aria-label="Close grade sizes"
          >
            ×
          </button>
        </div>
        <div className="grade-body">
          <aside className="grade-side">
            <label className="grade-field">
              Size chart
              <select
                value={chart.id}
                onChange={(e) => setChartId(e.target.value)}
                data-testid="grade-chart"
              >
                {charts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="grade-field">
              <legend>Grade from</legend>
              <label>
                <input
                  type="radio"
                  checked={from === "client"}
                  onChange={() => setFrom("client")}
                />{" "}
                {project.client.name}'s body, as size
                <select
                  value={base}
                  onChange={(e) => setBase(e.target.value as SizeId)}
                  disabled={from !== "client"}
                  data-testid="grade-base"
                  aria-label="Sample size"
                >
                  {SIZE_IDS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <small>
                Keeps the client's proportions. Size {base} is exactly the
                pattern on the mat; the other sizes move by the chart's step.
              </small>
              <label>
                <input
                  type="radio"
                  checked={from === "chart"}
                  onChange={() => setFrom("chart")}
                  data-testid="grade-from-chart"
                />{" "}
                The chart's numbers
              </label>
              <small>
                Every size drafted from the chart, for a standard size range.
              </small>
            </fieldset>
            <div className="grade-field">
              Sizes
              <div className="grade-chips">
                {SIZE_IDS.map((s) => (
                  <button
                    key={s}
                    className={range.includes(s) ? "on" : ""}
                    style={
                      range.includes(s)
                        ? {
                            borderColor: SIZE_COLOURS[s],
                            color: SIZE_COLOURS[s],
                          }
                        : undefined
                    }
                    onClick={() => toggle(s)}
                    disabled={from === "client" && s === base}
                    aria-pressed={range.includes(s)}
                    data-testid={`grade-size-${s}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="grade-field">
              Pieces
              <ul className="grade-pieces">
                {pieces.map((np) => (
                  <li key={np.key}>
                    <button
                      className={np.key === shown?.key ? "on" : ""}
                      onClick={() => setPieceKey(np.key)}
                    >
                      {np.name}
                      {graded[0]?.garments.length > 1 && (
                        <small> {np.garment}</small>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <p className="sub">
              Lengths you set by hand (the garment length, a sleeve length) stay
              the same in every size; everything drafted from the body grows
              with it. Pieces you drew yourself grow by the body at their place
              on it.
            </p>
          </aside>

          <section className="grade-main">
            {!shown && (
              <p className="sub">
                This project has no pieces yet. Add parts or draw pieces first.
              </p>
            )}
            {shown && (
              <>
                <div className="grade-legend">
                  <b>{shown.name}</b>
                  {range.map((s) => (
                    <span key={s} style={{ color: SIZE_COLOURS[s] }}>
                      <svg width="26" height="8">
                        <line
                          x1="1"
                          y1="4"
                          x2="25"
                          y2="4"
                          stroke={SIZE_COLOURS[s]}
                          strokeWidth="2.4"
                          strokeDasharray={SIZE_DASH[s]
                            ?.map((x) => x * 1.4)
                            .join(" ")}
                        />
                      </svg>
                      {s}
                      {graded.find((g) => g.size === s)?.base ? "*" : ""}
                    </span>
                  ))}
                </div>
                <NestPicture
                  np={shown}
                  base={from === "client" ? base : undefined}
                />
                {shownRow && (
                  <table
                    className="grade-table"
                    data-testid="grade-piece-table"
                  >
                    <thead>
                      <tr>
                        <th>{unit}</th>
                        {range.map((s) => (
                          <th key={s} style={{ color: SIZE_COLOURS[s] }}>
                            {s}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Width</td>
                        {range.map((s) => (
                          <td key={s}>
                            {shownRow.width[s] !== undefined
                              ? n1(shownRow.width[s]!)
                              : "-"}
                            <small>{step(shownRow.width, s)}</small>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>Length</td>
                        {range.map((s) => (
                          <td key={s}>
                            {shownRow.length[s] !== undefined
                              ? n1(shownRow.length[s]!)
                              : "-"}
                            <small>{step(shownRow.length, s)}</small>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td>Cloth (cut)</td>
                        {range.map((s) => (
                          <td key={s}>
                            {shownRow.area[s] !== undefined
                              ? `${Math.round(shownRow.area[s]!)} cm²`
                              : "-"}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                )}
              </>
            )}
          </section>

          <section className="grade-right">
            <div className="grade-righthead">
              <h3>Body per size</h3>
              <button
                className="link"
                onClick={() => setEditChart(!editChart)}
                data-testid="grade-edit-chart"
              >
                {editChart ? "Done" : "Edit chart"}
              </button>
            </div>
            <div className="grade-scroll">
              <table
                className="grade-table body"
                data-testid="grade-body-table"
              >
                <thead>
                  <tr>
                    <th>{unit}</th>
                    {(editChart ? [...SIZE_IDS] : range).map((s) => (
                      <th key={s} style={{ color: SIZE_COLOURS[s] }}>
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CHART_KEYS.map((k) => (
                    <tr key={k}>
                      <td>{CHART_LABELS[k]}</td>
                      {editChart
                        ? SIZE_IDS.map((s) => (
                            <td key={s}>
                              <input
                                type="number"
                                step={unit === "cm" ? 0.5 : 0.25}
                                value={Number(
                                  toDisplay(chart.sizes[s][k], unit).toFixed(
                                    unit === "cm" ? 1 : 2,
                                  ),
                                )}
                                onChange={(e) =>
                                  Number(e.target.value) > 0 &&
                                  setCell(s, k, Number(e.target.value))
                                }
                                aria-label={`${CHART_LABELS[k]} size ${s}`}
                              />
                            </td>
                          ))
                        : graded.map((g) => (
                            <td key={g.size}>{n1(g.measurements[k])}</td>
                          ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editChart ? (
              <p className="sub">
                The {chart.name.toLowerCase()} chart, body measurements in{" "}
                {unit}, kept on this computer. Put your shop's or your school's
                own sizes here.{" "}
                <button className="link" onClick={onResetCharts}>
                  Put the starting charts back
                </button>
              </p>
            ) : (
              <p className="sub">
                {from === "client"
                  ? `Size ${base} is ${project.client.name}'s own measurements; the chart says how much each size grows from it.`
                  : "Each size is the chart as it is."}
              </p>
            )}
            <h3>Seam check</h3>
            {problems.length === 0 ? (
              <p className="sub" data-testid="grade-seams-ok">
                Every seam meets in every size.
              </p>
            ) : (
              <ul className="grade-problems" data-testid="grade-problems">
                {problems.slice(0, 12).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <h3>Print</h3>
            <div className="grade-print">
              <button
                disabled={!!busy || !shown}
                onClick={() => onPrint("nest", state)}
                data-testid="grade-print-nest"
              >
                Nest, 1:1 PDF
              </button>
              <button
                disabled={!!busy || !shown}
                onClick={() => onPrint("nest-svg", state)}
              >
                Nest SVG
              </button>
              <button
                disabled={!!busy || !shown}
                onClick={() => onPrint("chart", state)}
                data-testid="grade-print-chart"
              >
                Grade chart (A4)
              </button>
              <button
                disabled={!!busy || !shown}
                onClick={() => onPrint("tiled", state)}
              >
                Each size, tiled A4
              </button>
            </div>
            <p className="sub">
              {range.length} sizes, {nest.length} pieces. The nest draws every
              size's cutting line on each piece; the tiled PDF has every size's
              own pattern, ready to print at 100%.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
