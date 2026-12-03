import { describe, it, expect } from 'vitest';
import { scoreCommand, searchCommands, parseHotkey, matchesHotkey, Command } from '../src/ui/commands';
import { keyParts } from '../src/ui/MenuBar';

const cmd = (id: string, label: string, group = 'File', extra: Partial<Command> = {}): Command => ({ id, label, group, run: () => {}, ...extra });

describe('command search', () => {
  const list = [
    cmd('file.save', 'Save'),
    cmd('file.saveAs', 'Save as…'),
    cmd('part.puff', 'Add puff sleeve', 'Parts', { keywords: 'part sleeves kaba' }),
    cmd('measure.chest', 'Chest / bust: 100.0 cm', 'Measurements', { keywords: 'measurement body' }),
    cmd('tool.dart', 'Dart', 'Tools', { keywords: 'Pen (adding a wedge) Folding and pinning a dart' }),
    cmd('hidden', 'Find a command…', 'Edit', { palette: false }),
  ];
  it('finds a part by a word of its name', () => {
    expect(searchCommands('puff', list).map((c) => c.id)).toEqual(['part.puff']);
  });
  it('ranks a whole-word label match above keyword matches', () => {
    expect(searchCommands('dart', list)[0].id).toBe('tool.dart');
    expect(scoreCommand('sleeve', list[2])).toBeGreaterThan(scoreCommand('kaba', list[2]));
  });
  it('needs every word of the query', () => {
    expect(searchCommands('save as', list).map((c) => c.id)).toEqual(['file.saveAs']);
    expect(searchCommands('save puff', list)).toEqual([]);
  });
  it('matches keywords and the group', () => {
    expect(searchCommands('bust', list)[0].id).toBe('measure.chest');
    expect(searchCommands('measurement', list).map((c) => c.id)).toEqual(['measure.chest']);
  });
  it('matches a short query as letters in order', () => {
    expect(searchCommands('svas', list).map((c) => c.id)).toEqual(['file.saveAs']);
  });
  it('ignores accents and case, and leaves out palette: false', () => {
    expect(searchCommands('SÁVE', list).map((c) => c.id)).toEqual(['file.save', 'file.saveAs']);
    expect(searchCommands('find', list)).toEqual([]);
  });
});

describe('shortcuts', () => {
  const ev = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean } = {}) => ({ key, ctrlKey: !!mods.ctrl, metaKey: !!mods.meta, shiftKey: !!mods.shift, altKey: !!mods.alt });
  it('parses modifiers', () => {
    expect(parseHotkey('Ctrl+Shift+S')).toEqual({ ctrl: true, shift: true, alt: false, key: 's' });
    expect(parseHotkey('+')).toEqual({ ctrl: false, shift: false, alt: false, key: '+' });
  });
  it('matches exactly the modifiers given', () => {
    expect(matchesHotkey(ev('k', { ctrl: true }), 'Ctrl+K')).toBe(true);
    expect(matchesHotkey(ev('k', { meta: true }), 'Ctrl+K')).toBe(true);
    expect(matchesHotkey(ev('K', { ctrl: true, shift: true }), 'Ctrl+K')).toBe(false);
    expect(matchesHotkey(ev('P', { ctrl: true, shift: true }), 'Ctrl+Shift+P')).toBe(true);
    expect(matchesHotkey(ev('k'), 'Ctrl+K')).toBe(false);
    expect(matchesHotkey(ev('1', { ctrl: true }), 'Ctrl+1')).toBe(true);
    expect(matchesHotkey(ev('F1'), 'F1')).toBe(true);
    expect(matchesHotkey(ev('Tab', { shift: true }), 'Tab')).toBe(false);
  });
  it('ignores the Shift that a symbol key needs', () => {
    expect(matchesHotkey(ev('?', { shift: true }), '?')).toBe(true);
  });
  it('splits keys for display', () => {
    expect(keyParts('Ctrl+Shift+S')).toEqual(['Ctrl', 'Shift', 'S']);
    expect(keyParts('+')).toEqual(['+']);
    expect(keyParts('F1, ?')).toEqual(['F1']);
  });
});
