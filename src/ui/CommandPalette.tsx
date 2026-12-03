// Command palette (Ctrl+K): type a few letters to run anything the app does,
// start a new garment, snap on a part, jump to a measurement or select a
// piece. And the keyboard shortcut sheet (F1).

import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Menu, MenuItem, loadRecent, searchCommands } from './commands';
import { Kbd } from './MenuBar';

export function CommandPalette({ commands, onClose, onRan }: { commands: Command[]; onClose(): void; onRan(id: string): void }) {
  const [q, setQ] = useState('');
  const [hot, setHot] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const recent = useMemo(() => loadRecent(), []);
  const results = useMemo(() => {
    const usable = commands.filter((c) => c.enabled !== false);
    if (q.trim()) return searchCommands(q, usable);
    // nothing typed: recently used first, then the menu commands
    const byId = new Map(usable.map((c) => [c.id, c]));
    const first = recent.map((id) => byId.get(id)).filter((c): c is Command => !!c && c.palette !== false);
    const rest = usable.filter((c) => c.palette !== false && !recent.includes(c.id) && c.browse !== false);
    return [...first, ...rest].slice(0, 60);
  }, [q, commands, recent]);
  useEffect(() => setHot(0), [q]);
  useEffect(() => {
    (list.current?.children[hot] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }, [hot]);

  const run = (c: Command) => {
    onClose();
    c.run();
    onRan(c.id);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') setHot((h) => Math.min(h + 1, results.length - 1));
    else if (e.key === 'ArrowUp') setHot((h) => Math.max(h - 1, 0));
    else if (e.key === 'PageDown') setHot((h) => Math.min(h + 8, results.length - 1));
    else if (e.key === 'PageUp') setHot((h) => Math.max(h - 8, 0));
    else if (e.key === 'Enter') results[hot] && run(results[hot]);
    else if (e.key === 'Escape') onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  let lastGroup = '';
  const showRecent = !q.trim() && recent.length > 0;
  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Command palette" data-testid="palette">
        <div className="palette-search">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d="M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13M15.5 15.5L20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Type a command, a garment, a part or a measurement…"
            aria-label="Search commands"
            aria-controls="palette-list"
            aria-activedescendant={results[hot] ? `pal-${results[hot].id}` : undefined}
            data-testid="palette-input"
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" id="palette-list" role="listbox" ref={list}>
          {results.length === 0 && <li className="palette-empty">Nothing matches "{q}". Try a garment ("agbada"), a part ("puff"), a tool ("dart") or a measurement ("chest").</li>}
          {results.map((c, i) => {
            const group = showRecent && i < recent.length && recent.includes(c.id) ? 'Recent' : c.group;
            const head = group !== lastGroup;
            lastGroup = group;
            return (
              <li
                key={c.id}
                id={`pal-${c.id}`}
                role="option"
                aria-selected={i === hot}
                className={`palette-item ${i === hot ? 'hot' : ''} ${head ? 'first' : ''}`}
                data-group={head ? group : undefined}
                onMouseMove={() => i !== hot && setHot(i)}
                onClick={() => run(c)}
                data-testid={`pal-${c.id}`}
              >
                <span className="pi-text">
                  <b>{c.label}</b>
                  {c.hint && <small>{c.hint}</small>}
                </span>
                {c.checked !== undefined && <span className="pi-state">{c.checked ? 'On' : 'Off'}</span>}
                <span className="pi-group">{c.group}</span>
                <Kbd keys={c.keys} />
              </li>
            );
          })}
        </ul>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> choose
          </span>
          <span>
            <kbd>Enter</kbd> run
          </span>
          <span className="grow">{results.length} result{results.length === 1 ? '' : 's'}</span>
          <span>Every menu command, template, outfit, part, measurement and piece is here.</span>
        </div>
      </div>
    </div>
  );
}

// ---------- shortcut sheet ----------

function menuCommands(items: MenuItem[], byId: Map<string, Command>): Command[] {
  const out: Command[] = [];
  for (const it of items) {
    if (typeof it === 'string' && it !== '-') {
      const c = byId.get(it);
      if (c?.keys) out.push(c);
    } else if (typeof it === 'object') out.push(...menuCommands(it.items, byId));
  }
  return out;
}

export function ShortcutSheet({ menus, commands, extra, onClose }: { menus: Menu[]; commands: Map<string, Command>; extra: { group: string; items: [string, string][] }[]; onClose(): void }) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);
  return (
    <div className="palette-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="Keyboard shortcuts" data-testid="shortcut-sheet">
        <header>
          <h2>Keyboard shortcuts</h2>
          <span className="sub">
            Press <Kbd keys="Ctrl+K" /> to search for anything without the menus.
          </span>
          <button className="x" onClick={onClose} aria-label="Close shortcuts">
            ×
          </button>
        </header>
        <div className="sheet-grid">
          {menus.map((m) => {
            const cmds = menuCommands(m.items, commands);
            if (!cmds.length) return null;
            return (
              <section key={m.id}>
                <h3>{m.label}</h3>
                {cmds.map((c) => (
                  <div className="sheet-row" key={c.id}>
                    <span>{c.label}</span>
                    <Kbd keys={c.keys} />
                  </div>
                ))}
              </section>
            );
          })}
          {extra.map((g) => (
            <section key={g.group}>
              <h3>{g.group}</h3>
              {g.items.map(([label, keys]) => (
                <div className="sheet-row" key={label}>
                  <span>{label}</span>
                  <Kbd keys={keys} />
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
