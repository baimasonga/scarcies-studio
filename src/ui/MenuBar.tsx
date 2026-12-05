// The app's chrome: a Windows-style menu bar (File, Edit, Garment ...), the
// workflow stage switcher (Measure, Design, Fit, Cut & print) and the
// keyboard hook that binds every command's shortcut.

import { Fragment, ReactNode, useEffect, useRef, useState } from 'react';
import { Command, Menu, MenuItem, displayKeys, matchesHotkey } from './commands';

// ---------- menu bar ----------

interface MenuBarProps {
  menus: Menu[];
  commands: Map<string, Command>;
  /** called after a command runs from a menu (for the palette's recent list) */
  onRan?(id: string): void;
}

type Row = { kind: 'cmd'; cmd: Command } | { kind: 'sep' } | { kind: 'sub'; label: string; items: MenuItem[] };

function rows(items: MenuItem[], commands: Map<string, Command>): Row[] {
  const out: Row[] = [];
  for (const it of items) {
    if (it === '-') {
      if (out.length && out[out.length - 1].kind !== 'sep') out.push({ kind: 'sep' });
    } else if (typeof it === 'string') {
      const cmd = commands.get(it);
      if (cmd) out.push({ kind: 'cmd', cmd });
    } else out.push({ kind: 'sub', label: it.label, items: it.items });
  }
  while (out.length && out[out.length - 1].kind === 'sep') out.pop();
  return out;
}

const usable = (r: Row) => r.kind === 'sub' || (r.kind === 'cmd' && r.cmd.enabled !== false);

function Mnemonic({ label, letter }: { label: string; letter: string }) {
  const i = label.toLowerCase().indexOf(letter.toLowerCase());
  if (i < 0) return <>{label}</>;
  return (
    <>
      {label.slice(0, i)}
      <u>{label[i]}</u>
      {label.slice(i + 1)}
    </>
  );
}

function MenuList({ items, commands, onRun, depth, label }: { items: MenuItem[]; commands: Map<string, Command>; onRun(c: Command): void; depth: number; label: string }) {
  const list = rows(items, commands);
  const [hot, setHot] = useState(-1);
  const [sub, setSub] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  const move = (d: number) => {
    if (!list.some(usable)) return;
    let i = hot;
    do i = (i + d + list.length) % list.length;
    while (!usable(list[i]));
    setHot(i);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (sub >= 0) return; // the open submenu handles its own keys
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowRight' && list[hot]?.kind === 'sub')) {
      const r = list[hot];
      if (r?.kind === 'cmd' && r.cmd.enabled !== false) onRun(r.cmd);
      else if (r?.kind === 'sub') setSub(hot);
      else return;
    } else if (e.key === 'ArrowLeft' && depth > 0) {
      // back to the parent menu: the parent clears its sub on our blur
      (ref.current?.parentElement?.closest('[role=menu]') as HTMLElement | null)?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div
      ref={ref}
      className={`menu-pop ${depth ? 'sub' : ''}`}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onFocus={(e) => e.target === ref.current && setSub(-1)}
    >
      {list.map((r, i) =>
        r.kind === 'sep' ? (
          <div key={`s${i}`} className="menu-sep" role="separator" />
        ) : r.kind === 'sub' ? (
          <div
            key={r.label}
            className={`menu-item has-sub ${hot === i ? 'hot' : ''}`}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={sub === i}
            onMouseEnter={() => (setHot(i), setSub(i))}
            onClick={() => setSub(i)}
          >
            <span className="mi-check" />
            <span className="mi-label">{r.label}</span>
            <span className="mi-keys">▸</span>
            {sub === i && <MenuList items={r.items} commands={commands} onRun={onRun} depth={depth + 1} label={r.label} />}
          </div>
        ) : (
          <div
            key={r.cmd.id}
            className={`menu-item ${hot === i ? 'hot' : ''} ${r.cmd.enabled === false ? 'off' : ''}`}
            role={r.cmd.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={r.cmd.checked}
            aria-disabled={r.cmd.enabled === false || undefined}
            data-testid={`cmd-${r.cmd.id}`}
            onMouseEnter={() => (setHot(i), setSub(-1))}
            onClick={(e) => {
              e.stopPropagation();
              if (r.cmd.enabled !== false) onRun(r.cmd);
            }}
            title={r.cmd.hint}
          >
            <span className="mi-check">{r.cmd.checked ? '✓' : ''}</span>
            <span className="mi-label">{r.cmd.label}</span>
            <span className="mi-keys">{r.cmd.keys ? displayKeys(r.cmd.keys.split(/\s*,\s*/)[0]) : ''}</span>
          </div>
        ),
      )}
    </div>
  );
}

export function MenuBar({ menus, commands, onRan }: MenuBarProps) {
  const [open, setOpen] = useState<number>(-1);
  const [cue, setCue] = useState(false); // Alt held: underline the access letters
  const bar = useRef<HTMLDivElement>(null);

  // click outside closes
  useEffect(() => {
    if (open < 0) return;
    const down = (e: MouseEvent) => !bar.current?.contains(e.target as Node) && setOpen(-1);
    window.addEventListener('mousedown', down);
    return () => window.removeEventListener('mousedown', down);
  }, [open]);

  // Alt+letter opens a menu; Alt alone shows the access letters, like Windows
  useEffect(() => {
    let altAlone = false;
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        altAlone = true;
        setCue(true);
        return;
      }
      altAlone = false;
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const i = menus.findIndex((m) => m.mnemonic.toLowerCase() === e.key.toLowerCase());
        if (i >= 0) {
          e.preventDefault();
          setOpen(i);
        }
      }
      if (e.key === 'Escape' && open >= 0) {
        e.preventDefault();
        setOpen(-1);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setCue(false);
        if (altAlone && open < 0) (bar.current?.querySelector('.menu-title') as HTMLElement | null)?.focus();
        altAlone = false;
      }
    };
    const blur = () => setCue(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [menus, open]);

  const run = (c: Command) => {
    setOpen(-1);
    c.run();
    onRan?.(c.id);
  };

  const onBarKey = (e: React.KeyboardEvent) => {
    const n = menus.length;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const cur = open >= 0 ? open : menus.findIndex((_, i) => bar.current?.querySelectorAll('.menu-title')[i] === document.activeElement);
      const next = (Math.max(cur, 0) + (e.key === 'ArrowRight' ? 1 : -1) + n) % n;
      if (open >= 0) setOpen(next);
      else (bar.current?.querySelectorAll('.menu-title')[next] as HTMLElement | undefined)?.focus();
      e.preventDefault();
    } else if ((e.key === 'ArrowDown' || e.key === 'Enter') && open < 0) {
      const i = Array.from(bar.current?.querySelectorAll('.menu-title') ?? []).indexOf(document.activeElement as Element);
      if (i >= 0) {
        setOpen(i);
        e.preventDefault();
      }
    } else if (e.key === 'Escape') {
      setOpen(-1);
      (document.activeElement as HTMLElement | null)?.blur();
    }
  };

  return (
    <div className={`menubar ${cue ? 'cue' : ''}`} role="menubar" aria-label="Main menu" ref={bar} onKeyDown={onBarKey}>
      {menus.map((m, i) => (
        <div key={m.id} className={`menu ${open === i ? 'open' : ''}`}>
          <button
            className="menu-title"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            data-testid={`menu-${m.id}`}
            onMouseDown={(e) => (e.preventDefault(), setOpen(open === i ? -1 : i))}
            onMouseEnter={() => open >= 0 && open !== i && setOpen(i)}
          >
            <Mnemonic label={m.label} letter={m.mnemonic} />
          </button>
          {open === i && <MenuList items={m.items} commands={commands} onRun={run} depth={0} label={m.label} />}
        </div>
      ))}
    </div>
  );
}

// ---------- workflow stages ----------

export type StageId = 'sketch' | 'measure' | 'design' | 'fit' | 'print';

export interface Stage {
  id: StageId;
  label: string;
  keys: string;
  /** a live one-line status under the label */
  status: string;
  tone: 'ok' | 'warn' | 'busy' | 'idle';
  hint: string;
}

const STAGE_ICONS: Record<StageId, string> = {
  // a tape measure, a pencil on a block, a figure, scissors
  sketch: 'M4 20c2-1 3-3 4-6l8-9 3 3-9 8c-3 1-5 2-6 4zM14 7l3 3M4 4h7M4 8h4',
  measure: 'M3.5 12a7 7 0 1014 0 7 7 0 10-14 0M10.5 12h11v4h-11M10.5 9.5a2.5 2.5 0 110 5',
  design: 'M4 20l3.5-11L15 4.5 19.5 9 15 16.5zM4 20l6.5-6.5',
  fit: 'M12 3.5a2 2 0 110 4 2 2 0 110-4M7 9.5h10l-1.5 5h-2l.5 6h-4l.5-6h-2z',
  print: 'M6 6a2.5 2.5 0 110 .1M6 18a2.5 2.5 0 110 .1M8 7.5l12 9M8 16.5l12-9',
};

export function StageBar({ stages, stage, onStage }: { stages: Stage[]; stage: StageId; onStage(s: StageId): void }) {
  return (
    <nav className="stages" aria-label="Workflow">
      {stages.map((s, i) => (
        <Fragment key={s.id}>
          {i > 0 && <span className="stage-join" aria-hidden />}
          <button
            className={`stage ${stage === s.id ? 'on' : ''} ${s.tone}`}
            aria-current={stage === s.id ? 'step' : undefined}
            onClick={() => onStage(s.id)}
            title={`${s.label} (${displayKeys(s.keys)})\n${s.hint}`}
            data-testid={s.id === 'print' ? 'tab-print' : `stage-${s.id}`}
          >
            <span className="stage-num">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                <path d={STAGE_ICONS[s.id]} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="stage-text">
              <b>{s.label}</b>
              <small>
                <i className={`dot ${s.tone}`} aria-hidden />
                {s.status}
              </small>
            </span>
          </button>
        </Fragment>
      ))}
    </nav>
  );
}

// ---------- keyboard ----------

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

/**
 * Binds every command that has `keys` (and not `bind: false`). While a dialog
 * is open (`blocked`) only global commands fire, so Ctrl+K still works but a
 * stray letter does not reach the canvas.
 */
export function useHotkeys(commands: Command[], blocked: boolean, onRan?: (id: string) => void) {
  const ref = useRef({ commands, blocked, onRan });
  ref.current = { commands, blocked, onRan };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const { commands, blocked, onRan } = ref.current;
      const typing = isTyping(e.target);
      for (const c of commands) {
        if (!c.keys || c.bind === false || c.enabled === false) continue;
        if ((typing || blocked) && !c.global) continue;
        if (c.bindWhen && !c.bindWhen()) continue;
        for (const k of c.keys.split(/\s*,\s*/)) {
          if (matchesHotkey(e, k)) {
            e.preventDefault();
            c.run();
            onRan?.(c.id);
            return;
          }
        }
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);
}

/** "Ctrl+Shift+S" -> ["Ctrl", "Shift", "S"]; a bare "+" stays one key */
export function keyParts(keys: string): string[] {
  const first = displayKeys(keys.split(/\s*,\s*/)[0]);
  if (first === '+') return ['+'];
  return first.split(/\+(?=.)/).filter(Boolean);
}

export function Kbd({ keys }: { keys?: string }): ReactNode {
  if (!keys) return null;
  return (
    <span className="kbds">
      {keyParts(keys).map((k, i) => (
        <kbd key={i}>{k}</kbd>
      ))}
    </span>
  );
}
