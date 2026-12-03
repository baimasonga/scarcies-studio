// File > New (Ctrl+N): a gallery of everything a new garment can start from,
// each with a flat sketch drafted on the current client's measurements:
// the bundled templates, the outfits made from parts and the workshop's own blocks.

import { useEffect, useMemo, useState } from 'react';
import { BUNDLED_TEMPLATES, Project, draftProject, newProjectFromTemplate, newProjectFromOutfit } from '../core/project';
import { BUNDLED_ASSETS } from '../assets/catalog';
import { OUTFITS } from '../core/partsLibrary';
import { BlockLibrary, projectFromBlock } from '../core/blocks';
import { Pattern, sewingLoop } from '../core/pattern';
import { FlatSketch } from './FlatSketch';

type Section = 'templates' | 'outfits' | 'blocks';

interface Card {
  /** the value newProject() takes: a template id, outfit:<id> or block:<id> */
  value: string;
  name: string;
  note: string;
  tag?: string;
  make(): Project;
}

export function NewDialog({ blocks, onNew, onClose }: { blocks: BlockLibrary; onNew(value: string): void; onClose(): void }) {
  const [section, setSection] = useState<Section>('templates');
  const [q, setQ] = useState('');
  const cards: Record<Section, Card[]> = useMemo(
    () => ({
      templates: BUNDLED_TEMPLATES.map((t) => ({ value: t.id, name: t.name, note: t.description, make: () => newProjectFromTemplate(t, BUNDLED_ASSETS) })),
      outfits: OUTFITS.map((o) => ({ value: `outfit:${o.id}`, name: o.name, note: o.note, tag: o.who === 'all' ? o.region : `${o.who === 'men' ? 'Men' : 'Women'} · ${o.region}`, make: () => newProjectFromOutfit(o, BUNDLED_ASSETS) })),
      blocks: blocks.blocks.map((b) => ({ value: `block:${b.id}`, name: b.name, note: b.note || 'Your own block.', tag: b.client ? b.client.name : undefined, make: () => projectFromBlock(b, BUNDLED_ASSETS) })),
    }),
    [blocks],
  );
  const [sketches, setSketches] = useState<Map<string, Pattern | null>>(new Map());
  // draft the sketches a few at a time so the dialog opens at once
  useEffect(() => {
    let alive = true;
    const todo = [...cards.templates, ...cards.outfits, ...cards.blocks];
    const out = new Map<string, Pattern | null>();
    const step = () => {
      if (!alive) return;
      for (const c of todo.splice(0, 4)) {
        try {
          out.set(c.value, draftProject(c.make()));
        } catch {
          out.set(c.value, null);
        }
      }
      setSketches(new Map(out));
      if (todo.length) setTimeout(step, 0);
    };
    step();
    return () => {
      alive = false;
    };
  }, [cards]);
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);

  const needle = q.trim().toLowerCase();
  const shown = needle ? [...cards.templates, ...cards.outfits, ...cards.blocks].filter((c) => `${c.name} ${c.note} ${c.tag ?? ''}`.toLowerCase().includes(needle)) : cards[section];
  const NAV: [Section, string][] = [
    ['templates', 'Garment templates'],
    ['outfits', 'Outfits from parts'],
    ['blocks', 'Workshop blocks'],
  ];
  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib newdlg" role="dialog" aria-label="New garment" data-testid="new-dialog">
        <div className="lib-head">
          <h2>New garment</h2>
          <input className="lib-search" autoFocus placeholder="Search templates, outfits and blocks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search new garments" />
          <button className="x" onClick={onClose} aria-label="Close new garment">
            ×
          </button>
        </div>
        <div className="newdlg-body">
          <nav className="newdlg-nav" aria-label="Start from">
            {NAV.map(([id, label]) => (
              <button key={id} className={!needle && section === id ? 'on' : ''} onClick={() => (setQ(''), setSection(id))} data-testid={`new-tab-${id}`}>
                {label}
                <small>{cards[id].length}</small>
              </button>
            ))}
            <p className="sub">Each one is drafted from the measurements you enter next. The template itself is never changed.</p>
          </nav>
          <div className="newdlg-grid">
            {shown.length === 0 && <p className="sub">{section === 'blocks' && !needle ? 'No workshop blocks yet. Save a garment as a block from its Garment block panel to reuse it here.' : 'Nothing matches.'}</p>}
            {shown.map((c) => {
              const pat = sketches.get(c.value);
              return (
                <button key={c.value} className="new-card" onClick={() => (onClose(), onNew(c.value))} data-testid={`new-${c.value}`} title={c.note}>
                  <span className="sketch-box">{pat ? <Thumb pattern={pat} label={c.name} /> : pat === null ? '—' : <i className="sketch-wait" />}</span>
                  <b>{c.name}</b>
                  {c.tag && <em>{c.tag}</em>}
                  <small>{c.note}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The flat sketch for anything with a bodice or skirt; otherwise (trousers) the cut pieces laid side by side. */
function Thumb({ pattern, label }: { pattern: Pattern; label: string }) {
  if (pattern.pieces.length === 0) return <span className="sub">Blank cutting mat</span>;
  if (pattern.pieces.some((x) => ['front', 'skirtFront', 'wrapper'].includes(x.id))) return <FlatSketch pattern={pattern} size={108} label={label} />;
  const loops = pattern.pieces.filter((x) => !x.id.endsWith('#L')).map((x) => sewingLoop(x));
  let x0 = 0;
  const placed = loops.map((pts) => {
    const minX = Math.min(...pts.map((q) => q.x));
    const maxX = Math.max(...pts.map((q) => q.x));
    const minY = Math.min(...pts.map((q) => q.y));
    const out = pts.map((q) => ({ x: q.x - minX + x0, y: q.y - minY }));
    x0 += maxX - minX + 40;
    return out;
  });
  const w = Math.max(1, x0 - 40);
  const h = Math.max(1, ...placed.flat().map((q) => q.y));
  const sw = Math.max(w, h) / 90;
  return (
    <svg className="sketch" viewBox={`${-sw * 4} ${-sw * 4} ${w + sw * 8} ${h + sw * 8}`} width={108} height={108} role="img" aria-label={label} style={{ ['--sw' as string]: `${sw}px` }}>
      {placed.map((pts, i) => (
        <path key={i} className="pc" d={pts.map((q, j) => `${j ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' ') + ' Z'} />
      ))}
    </svg>
  );
}
