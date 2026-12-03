// Commands behind the menu bar, the command palette and the keyboard.
// Every action the app offers is one Command, so a menu item, a palette
// result and a shortcut can never disagree about what they do. The search
// and shortcut matching here are pure, so they are unit tested.

export interface Command {
  id: string;
  label: string;
  /** palette group, e.g. "File", "Tools", "New", "Parts" */
  group: string;
  /** shortcut shown beside the item, e.g. "Ctrl+Shift+S" */
  keys?: string;
  /**
   * Whether the hotkey hook binds `keys`. False when another handler already
   * owns the key (tool letters, Ctrl+Z, the canvas zoom keys).
   */
  bind?: boolean;
  /** extra condition for the hotkey (e.g. Tab only when no control has focus) */
  bindWhen?(): boolean;
  /** the hotkey also works while typing in a field (Ctrl+K, Ctrl+N, Ctrl+O) */
  global?: boolean;
  enabled?: boolean;
  /** shown with a tick in menus */
  checked?: boolean;
  /** extra words the palette matches on */
  keywords?: string;
  /** one line under the label in the palette */
  hint?: string;
  /** false keeps it out of the palette (still in menus) */
  palette?: boolean;
  /** false: only found by searching, not listed when the palette opens empty */
  browse?: boolean;
  run(): void;
}

export type MenuItem = string | '-' | { label: string; items: MenuItem[] };

export interface Menu {
  id: string;
  label: string;
  /** Alt + this letter opens the menu; it is underlined in the label */
  mnemonic: string;
  items: MenuItem[];
}

// ---------- search ----------

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** true when every letter of `q` appears in `s` in order */
function subsequence(q: string, s: string): boolean {
  let i = 0;
  for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
}

/**
 * How well a command matches a query: 0 means no match. Every word of the
 * query must be found. A word that starts a word of the label scores best,
 * then a match anywhere in the label, then the keywords and group. A single
 * short query may also match as a subsequence ("svas" finds "Save as").
 */
export function scoreCommand(query: string, c: Pick<Command, 'label' | 'group' | 'keywords'>): number {
  const q = norm(query).trim();
  if (!q) return 1;
  const label = norm(c.label);
  const rest = norm(`${c.keywords ?? ''} ${c.group}`);
  const labelWords = label.split(/[^a-z0-9]+/).filter(Boolean);
  let score = 0;
  for (const w of q.split(/\s+/)) {
    if (labelWords.some((x) => x === w)) score += 12;
    else if (labelWords.some((x) => x.startsWith(w))) score += 9;
    else if (label.includes(w)) score += 5;
    else if (rest.split(/[^a-z0-9]+/).some((x) => x.startsWith(w))) score += 3;
    else if (rest.includes(w)) score += 2;
    else return q.includes(' ') || !subsequence(q, label.replace(/[^a-z0-9]/g, '')) ? 0 : 1;
  }
  if (label.startsWith(q)) score += 6;
  return score;
}

/** Commands that match `query`, best first; ties keep their original order. */
export function searchCommands<T extends Command>(query: string, commands: T[], limit = 60): T[] {
  return commands
    .map((c, i) => ({ c, i, s: c.palette === false ? 0 : scoreCommand(query, c) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.c);
}

// ---------- shortcuts ----------

export interface Hotkey {
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

/** "Ctrl+Shift+S" -> { ctrl, shift, key: 's' }. Ctrl also means Cmd on a Mac. */
export function parseHotkey(keys: string): Hotkey {
  const parts = keys.split('+').map((x) => x.trim());
  // "Ctrl++" ends with an empty part: the key is '+'
  let key = parts.pop() ?? '';
  if (key === '' && keys.endsWith('+')) {
    parts.pop();
    key = '+';
  }
  const mods = new Set(parts.map((x) => x.toLowerCase()));
  return { ctrl: mods.has('ctrl') || mods.has('cmd'), shift: mods.has('shift'), alt: mods.has('alt'), key: key.toLowerCase() };
}

/** Does this key event press `keys`? Shift is ignored for symbol keys like "?" that need it. */
export function matchesHotkey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>, keys: string): boolean {
  const h = parseHotkey(keys);
  const key = (e.key ?? '').toLowerCase();
  const symbol = h.key.length === 1 && !/[a-z0-9]/.test(h.key);
  if (key !== h.key) return false;
  if ((e.ctrlKey || e.metaKey) !== h.ctrl || e.altKey !== h.alt) return false;
  if (!symbol && e.shiftKey !== h.shift) return false;
  return true;
}

/** Shortcut text for this platform: Ctrl becomes ⌘ on a Mac. */
export function displayKeys(keys: string, mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)): string {
  return mac ? keys.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥') : keys;
}

// ---------- recently used (palette) ----------

const RECENT_KEY = 'scarcies.recent-commands';

export function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function pushRecent(id: string): string[] {
  const next = [id, ...loadRecent().filter((x) => x !== id)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage blocked: the palette just has no recent list
  }
  return next;
}
