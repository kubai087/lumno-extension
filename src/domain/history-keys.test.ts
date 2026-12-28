import { describe, expect, it } from 'vitest';
import { formatHistoryHint, getHistoryShortcut, getHistoryShortcutLabels } from './history-keys';

describe('Undo and redo keys', () => {
  it('reads Ctrl or Command with Z, and Ctrl+Y', () => {
    expect(getHistoryShortcut({ key: 'z', metaKey: true })).toBe('undo');
    expect(getHistoryShortcut({ key: 'z', ctrlKey: true })).toBe('undo');
    expect(getHistoryShortcut({ key: 'Z', metaKey: true, shiftKey: true })).toBe('redo');
    expect(getHistoryShortcut({ key: 'y', ctrlKey: true })).toBe('redo');
    expect(getHistoryShortcut({ key: 'y', metaKey: true })).toBe('');
    expect(getHistoryShortcut({ key: 'z', ctrlKey: true, altKey: true })).toBe('');
    expect(getHistoryShortcut({ key: 'z' })).toBe('');
  });

  it('names the keys of the platform', () => {
    expect(getHistoryShortcutLabels({ platform: 'MacIntel' })).toEqual({ undo: '⌘Z', redo: '⇧⌘Z' });
    expect(getHistoryShortcutLabels({ platform: 'Win32' })).toEqual({ undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z' });
    expect(getHistoryShortcutLabels({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0)' })).toEqual({ undo: '⌘Z', redo: '⇧⌘Z' });
  });

  it('says which keys undo or redo a change', () => {
    const labels = getHistoryShortcutLabels({ platform: 'MacIntel' });
    const format = (key: string, fallback: string, values: Record<string, string>): string =>
      `${key}: ${fallback.replace('{shortcut}', values.shortcut)}`;
    expect(formatHistoryHint('undo', labels, format)).toBe('toast_undo_hint: ⌘Z to undo');
    expect(formatHistoryHint('redo', labels, format)).toBe('toast_redo_hint: ⇧⌘Z to redo');
  });
});
