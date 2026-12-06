// The menu bar's menus (by command id) and the design library's sections.
import type { LibTab } from '../LibraryBrowser';
import type { Menu } from '../commands';
import { PART_CHOICES } from '../../core/project';
import { TOOL_ORDER } from '../Panels';
import { POSES } from '../../sim/pose';

export const LIB_NAMES: [LibTab, string, string?][] = [
  ['material', 'Fabrics and materials…', 'Ctrl+L'],
  ['print', 'Prints…'],
  ['motif', 'Motifs…'],
  ['embroidery', 'Embroidery…'],
  ['trim', 'Trims…'],
  ['palette', 'Colour palettes…'],
];

export const MENUS: Menu[] = [
  { id: 'file', label: 'File', mnemonic: 'F', items: ['file.new', 'file.open', '-', 'file.save', 'file.saveAs', 'file.saveBlock', '-', 'file.importFabric', '-', 'stage.print', 'file.worksheet'] },
  { id: 'edit', label: 'Edit', mnemonic: 'E', items: ['edit.undo', 'edit.redo', '-', 'edit.delete', '-', 'edit.newAlteration', 'edit.newFreehand', '-', 'app.palette'] },
  { id: 'garment', label: 'Garment', mnemonic: 'G', items: ['garment.client', 'garment.block', 'garment.fabric', '-', 'garment.parts', 'garment.outfits', { label: 'Wear with', items: PART_CHOICES.map((c) => `wear.${c.type}`) }, '-', 'garment.seams', 'garment.grade', 'garment.cut'] },
  { id: 'clients', label: 'Clients', mnemonic: 'C', items: ['clients.book', 'clients.due', 'clients.save', '-', 'clients.quote', '-', 'clients.workshop', 'clients.newJob', 'clients.stock', '-', 'clients.backup', 'clients.restore'] },
  { id: 'collections', label: 'Collections', mnemonic: 'O', items: ['collections.open', 'collections.addDesign', '-', 'collections.lookbook', '-', 'collections.save', 'collections.openFile'] },
  { id: 'library', label: 'Library', mnemonic: 'L', items: LIB_NAMES.map(([t]) => `lib.${t}`) },
  { id: 'tools', label: 'Tools', mnemonic: 'T', items: TOOL_ORDER.flatMap((id, i) => (i === 4 || i === 7 ? ['-', `tool.${id}`] : [`tool.${id}`])) },
  {
    id: 'view',
    label: 'View',
    mnemonic: 'V',
    items: ['stage.measure', 'stage.design', 'stage.fit', 'stage.print', '-', 'view.zoomIn', 'view.zoomOut', 'view.fit', '-', { label: 'Fitting mirror', items: ['mirror.window', 'mirror.float', 'mirror.dock', '-', 'mirror.front', 'mirror.side', 'mirror.back', '-', 'cloth.print', 'cloth.check', 'cloth.stretch', 'cloth.ease', '-', 'mirror.layers', 'mirror.pull', 'mirror.resew', 'sim.pause', '-', 'drape.auto', 'drape.full', 'drape.phone'] }, { label: 'Mannequin pose', items: POSES.map((ps) => `pose.${ps.id}`) }, 'view.ghost', 'view.seamLengths', '-', 'panel.inspector', 'panel.mirror', 'panel.layers', 'panel.history', '-', 'panel.dock', 'panel.collapse', 'view.focus'],
  },
  { id: 'help', label: 'Help', mnemonic: 'H', items: ['help.learn', 'help.tutorials', 'help.practice', 'help.courses', 'help.register', 'help.glossary', 'help.beginner', '-', 'help.shortcuts', 'app.palette', '-', 'help.about'] },
];
