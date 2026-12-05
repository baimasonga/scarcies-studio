// The size charts, kept on this computer (Grade sizes edits them; the cutting room reads them).
import { DEFAULT_CHARTS, SIZE_IDS, SizeChart } from '../../core/grading';

export const CHARTS_KEY = 'scarcies-studio.sizeCharts.v1';

export function loadCharts(): SizeChart[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CHARTS_KEY) ?? 'null') as SizeChart[] | null;
    // a stored chart is used only when it has every size and measurement; anything else falls back to the starting chart
    if (Array.isArray(raw))
      return DEFAULT_CHARTS.map((d) => {
        const c = raw.find((x) => x?.id === d.id);
        const ok = c && SIZE_IDS.every((s) => Object.keys(d.sizes[s]).every((k) => Number((c.sizes?.[s] as Record<string, number> | undefined)?.[k]) > 0));
        return ok ? { ...d, sizes: c!.sizes } : d;
      });
  } catch {
    /* unreadable: the starting charts */
  }
  return DEFAULT_CHARTS;
}
