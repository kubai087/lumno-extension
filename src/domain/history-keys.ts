// The keys that undo and redo a change, and how messages name them on this
// platform.
import { getNavigatorPlatform } from './shortcut-display';
import type { NavigatorLike } from './shortcut-display';

type HistoryDirection = 'undo' | 'redo';

// Ctrl or Cmd with Z undoes; adding Shift, or Ctrl+Y, redoes. Alt is left
// alone so other shortcuts keep working.
function getHistoryShortcut(
  event: { altKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; key?: string } | null | undefined
): HistoryDirection | '' {
  if (!event || event.altKey || !(event.metaKey || event.ctrlKey)) {
    return '';
  }
  const key = String(event.key || '').toLowerCase();
  if (key === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  if (key === 'y' && event.ctrlKey && !event.metaKey && !event.shiftKey) {
    return 'redo';
  }
  return '';
}

function getHistoryShortcutLabels(navigatorLike: NavigatorLike | null | undefined): Record<HistoryDirection, string> {
  return getNavigatorPlatform(navigatorLike) === 'mac'
    ? { undo: '⌘Z', redo: '⇧⌘Z' }
    : { undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z' };
}

// Goes with a message about a change: the keys that undo it, or redo it.
function formatHistoryHint(
  direction: HistoryDirection,
  labels: Readonly<Record<HistoryDirection, string>>,
  formatMessage: (key: string, fallback: string, values: Record<string, string>) => string
): string {
  const values = { shortcut: labels[direction] };
  return direction === 'undo'
    ? formatMessage('toast_undo_hint', '{shortcut} to undo', values)
    : formatMessage('toast_redo_hint', '{shortcut} to redo', values);
}

export { formatHistoryHint, getHistoryShortcut, getHistoryShortcutLabels };
export type { HistoryDirection };
