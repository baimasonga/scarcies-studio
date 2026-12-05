// Every record the app keeps outside project files, and what an online version
// would do with it. `sync: 'account'` records belong to the person and would follow
// them to another device; `sync: 'device'` records are screen settings for this
// computer only and never leave it. Keep this list complete when adding a store:
// tests/storage.test.ts checks the keys used in src are listed here.

export type SyncScope = 'account' | 'device';

export interface StoredRecord {
  key: string;
  what: string;
  sync: SyncScope;
  /** may hold photos or other large pictures */
  large?: boolean;
}

export const STORED_RECORDS: StoredRecord[] = [
  { key: 'scarcies-studio.clients.v1', what: 'Client book: clients, measurements, orders, payments', sync: 'account' },
  { key: 'scarcies-studio.rates.v1', what: 'Shop rates for quotes', sync: 'account' },
  { key: 'scarcies-studio.user-library.v1', what: 'Your own prints, motifs, trims and palettes', sync: 'account', large: true },
  { key: 'scarcies-studio.blocks.v1', what: 'Workshop blocks (saved basic patterns)', sync: 'account' },
  { key: 'scarcies-studio.sizeCharts.v1', what: 'Size charts for grading', sync: 'account' },
  { key: 'scarcies.learn', what: 'Lesson progress and exercise marks', sync: 'account' },
  { key: 'scarcies-studio.workshop.v1', what: 'Workshop: staff, job board, cloth and trim stock', sync: 'account' },
  { key: 'scarcies-studio.collections.v1', what: 'Collections and mood boards', sync: 'account', large: true },
  { key: 'scarcies-studio.courses.v1', what: "Teachers' own courses", sync: 'account' },
  { key: 'scarcies-studio.register.v1', what: 'Class register', sync: 'account' },
  { key: 'scarcies-studio.school.v1', what: 'School name and details for certificates', sync: 'account' },
  { key: 'scarcies.recent-commands', what: 'Recently used commands (Ctrl+K)', sync: 'device' },
  { key: 'scarcies.autosave', what: 'Power-cut recovery copy of the open project (browser builds)', sync: 'device', large: true },
  { key: 'scarcies.mirror', what: 'Fit mirror docked, floating or in its own window', sync: 'device' },
  { key: 'scarcies.dockW', what: 'Right-hand dock width', sync: 'device' },
  { key: 'scarcies.dockSplit', what: 'Dock split between panels', sync: 'device' },
  { key: 'scarcies.drapeQuality', what: 'Drape detail: automatic, full or phone', sync: 'device' },
  { key: 'scarcies.dockSplitFit', what: 'Dock split on the Fit stage', sync: 'device' },
];

export const recordFor = (key: string) => STORED_RECORDS.find((r) => r.key === key);

/** The person's own records as one object, e.g. for a full backup or a first upload. */
export function accountSnapshot(get: (key: string) => string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of STORED_RECORDS) {
    if (r.sync !== 'account') continue;
    const v = get(r.key);
    if (v !== null) out[r.key] = v;
  }
  return out;
}
