// Grade sizes wired into the studio: the size charts (kept on this computer),
// the Garment > Grade sizes command, the window, and its prints.

import { ReactNode, useState } from "react";
import { Project, projectGarment } from "../../core/project";
import {
  DEFAULT_CHARTS,
  GradeFrom,
  SIZE_IDS,
  SizeChart,
  SizeId,
  bestChart,
  gradeProject,
  gradeTable,
  nearestSize,
} from "../../core/grading";
import {
  allSizesTiled,
  gradeChartSheet,
  nestSheet,
} from "../../export/grading";
import { sheetToSvg } from "../../export/cutting";
import { buildPdf } from "../../export/pdf";
import { saveBytes } from "../../platform";
import type { Command } from "../commands";
import type { Notice } from "./helpers";
import { GradeDialog } from "./GradeDialog";

const CHARTS_KEY = "scarcies-studio.sizeCharts.v1";

function loadCharts(): SizeChart[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CHARTS_KEY) ?? "null") as
      | SizeChart[]
      | null;
    // a stored chart is used only when it has every size and measurement; anything else falls back to the starting chart
    if (Array.isArray(raw))
      return DEFAULT_CHARTS.map((d) => {
        const c = raw.find((x) => x?.id === d.id);
        const ok =
          c &&
          SIZE_IDS.every((s) =>
            Object.keys(d.sizes[s]).every(
              (k) =>
                Number(
                  (c.sizes?.[s] as Record<string, number> | undefined)?.[k],
                ) > 0,
            ),
          );
        return ok ? { ...d, sizes: c!.sizes } : d;
      });
  } catch {
    /* unreadable: the starting charts */
  }
  return DEFAULT_CHARTS;
}

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) =>
  s
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase() || "pattern";

interface Args {
  project: Project;
  setNotice: (n: Notice | null) => void;
}

export function useGrading({ project, setNotice }: Args) {
  const [open, setOpen] = useState(false);
  const [charts, setChartsState] = useState<SizeChart[]>(loadCharts);
  const [busy, setBusy] = useState<string | null>(null);
  const setCharts = (c: SizeChart[]) => {
    setChartsState(c);
    try {
      localStorage.setItem(CHARTS_KEY, JSON.stringify(c));
    } catch {
      setNotice({
        kind: "error",
        text: "The size chart could not be kept on this computer.",
      });
    }
  };

  const m = project.client.measurements;
  const chart0 = bestChart(m, charts);
  const base0 = nearestSize(m, chart0);
  // S to XXL by default, always with the sample's size
  const initial = {
    chartId: chart0.id,
    base: base0,
    sizes: SIZE_IDS.filter(
      (s) => ["S", "M", "L", "XL", "XXL"].includes(s) || s === base0,
    ),
    from: "client" as GradeFrom,
  };

  const print = async (
    kind: "nest" | "nest-svg" | "chart" | "tiled",
    st: { chart: SizeChart; base: SizeId; sizes: SizeId[]; from: GradeFrom },
  ) => {
    setBusy(kind);
    try {
      const graded = gradeProject(project, st);
      const name = slug(project.name);
      const meta = {
        projectName: project.name,
        clientName: project.client.name,
        chartName: `${st.chart.name}'s sizes ${st.sizes[0]} to ${st.sizes[st.sizes.length - 1]}`,
        from:
          st.from === "client"
            ? `graded from ${project.client.name} as ${st.base}`
            : "drafted from the chart",
        date: today(),
      };
      let written: string | null = null;
      if (kind === "nest")
        written = await saveBytes(
          `${name}-graded-nest.pdf`,
          buildPdf([nestSheet(graded, meta)], {
            title: `${project.name} graded nest`,
          }),
          { name: "PDF", extensions: ["pdf"] },
          "application/pdf",
        );
      else if (kind === "nest-svg")
        written = await saveBytes(
          `${name}-graded-nest.svg`,
          sheetToSvg(nestSheet(graded, meta), `${project.name} graded nest`),
          { name: "SVG", extensions: ["svg"] },
          "image/svg+xml",
        );
      else if (kind === "chart")
        written = await saveBytes(
          `${name}-grade-chart.pdf`,
          buildPdf(
            gradeChartSheet(
              graded,
              gradeTable(graded),
              meta,
              project.client.unit,
            ),
            { title: `${project.name} grade chart` },
          ),
          { name: "PDF", extensions: ["pdf"] },
          "application/pdf",
        );
      else
        written = await saveBytes(
          `${name}-all-sizes-A4.pdf`,
          buildPdf(
            allSizesTiled(graded, {
              projectName: project.name,
              clientName: project.client.name,
              garment: projectGarment(project).name,
              draftVersion: graded[0]?.garments[0]?.pattern.draftVersion ?? 1,
              date: today(),
              units: project.client.unit,
            }),
            { title: `${project.name} every size (A4)` },
          ),
          { name: "PDF", extensions: ["pdf"] },
          "application/pdf",
        );
      if (written) setNotice({ kind: "info", text: `Exported ${written}` });
    } catch (e) {
      setNotice({
        kind: "error",
        text: `Printing the sizes failed: ${(e as Error).message}`,
      });
    } finally {
      setBusy(null);
    }
  };

  const commands: Command[] = [
    {
      id: "garment.grade",
      group: "Garment",
      label: "Grade sizes…",
      keys: "Ctrl+Shift+G",
      keywords:
        "grading size range small medium large xl xxl nest size chart sizes scale",
      hint: "This design in sizes S to XXL at once, nested, with a grade chart",
      run: () => setOpen(true),
    },
  ];

  const dialogs: ReactNode = open ? (
    <GradeDialog
      project={project}
      charts={charts}
      onCharts={setCharts}
      onResetCharts={() => setCharts(DEFAULT_CHARTS)}
      initial={initial}
      onPrint={print}
      busy={busy}
      onClose={() => setOpen(false)}
    />
  ) : null;

  return { commands, dialogs, open, openGrade: () => setOpen(true) };
}
