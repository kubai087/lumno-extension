import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundAction, BackgroundReply, BackgroundRequest } from '../domain/messages';
import type { ReadLaterPages } from '../domain/read-later';
import { LEAVE_MS, ReadLaterActions } from './actions';
import type { ReadLaterPorts } from './actions';
import type { FormatMessage } from './model';

type ReplyTable = { [A in BackgroundAction]?: BackgroundReply<A> };

const A = { url: 'https://a.example/', title: 'A', addedAt: 5, openedAt: 0 };
const B = { url: 'https://b.example/', title: 'B', addedAt: 4, openedAt: Date.now() };

function createActions(replies: ReplyTable, pages: ReadLaterPages = { [A.url]: A, [B.url]: B }) {
  const sent: object[] = [];
  const showToast = vi.fn();
  const ports: ReadLaterPorts = {
    sendMessage<T extends BackgroundAction>(payload: BackgroundRequest<T>): Promise<BackgroundReply<T> | null> {
      sent.push(payload);
      const reply: ReplyTable[T] = replies[payload.action];
      return Promise.resolve(reply === undefined ? null : reply);
    },
    getPages: () => pages,
    getWindowId: () => 3,
    showToast,
    historyKeys: { undo: 'Undo keys', redo: 'Redo keys' }
  };
  const t: FormatMessage = (_key, fallback, values = {}) => fallback.replace('{shortcut}', String(values.shortcut));
  return { actions: new ReadLaterActions(ports, t), sent, showToast };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Read later list actions', () => {
  it('opens a page in its own window, behind the current tab when asked', async () => {
    const { actions, sent } = createActions({ readLaterOpen: { ok: true } });
    await actions.open(A.url, false);
    await actions.open(A.url, true);
    expect(sent).toEqual([
      { action: 'readLaterOpen', url: A.url, windowId: 3 },
      { action: 'readLaterOpen', url: A.url, windowId: 3, disposition: 'backgroundTab' }
    ]);
  });

  it('opens the settings at the list\'s own section', async () => {
    const { actions, sent } = createActions({ openOptionsPage: { ok: true } });
    await actions.openSettings();
    expect(sent).toEqual([{ action: 'openOptionsPage', hash: 'appearance:read-later' }]);
  });

  it('undoes and redoes removals, the last one first, and says with which keys', async () => {
    const { actions, sent, showToast } = createActions({ readLaterRemove: { ok: true }, readLaterRestore: { ok: true } });
    expect(actions.step('undo')).toBeNull();
    await actions.finish(A.url);
    await actions.finish(B.url);
    await actions.step('undo');
    await actions.step('undo');
    expect(actions.step('undo')).toBeNull();
    await actions.step('redo');
    expect(sent.slice(2)).toEqual([
      { action: 'readLaterRestore', pages: [B] },
      { action: 'readLaterRestore', pages: [A] },
      { action: 'readLaterRemove', urls: [A.url] }
    ]);
    const removed = ['Page removed', { hint: 'Undo keys to undo' }];
    const restored = ['Page restored', { hint: 'Redo keys to redo' }];
    expect(showToast.mock.calls).toEqual([removed, removed, restored, restored, removed]);

    // A new removal leaves nothing to redo.
    await actions.finish(B.url);
    expect(actions.step('redo')).toBeNull();
  });

  it('removes a page at once and keeps its row until it has left', async () => {
    const { actions, sent } = createActions({ readLaterRemove: { ok: true }, readLaterRestore: { ok: true } });
    const leaving = () => actions.store.getSnapshot().leaving.map((page) => page.title);
    const first = actions.finish(A.url);
    expect(sent).toHaveLength(1);
    expect(leaving()).toEqual(['A']);
    await first;
    vi.advanceTimersByTime(LEAVE_MS / 2);
    await actions.finish(B.url);
    expect(leaving()).toEqual(['A', 'B']);
    vi.advanceTimersByTime(LEAVE_MS / 2);
    expect(leaving()).toEqual(['B']);

    // Brought back on its way out, it stays.
    await actions.step('undo');
    expect(leaving()).toEqual([]);
  });

  it('says when something failed and offers no undo for it', async () => {
    const { actions, showToast } = createActions({ readLaterRemove: { ok: false } });
    await actions.finish(A.url);
    expect(actions.store.getSnapshot()).toEqual({ leaving: [] });
    expect(actions.step('undo')).toBeNull();
    expect(showToast).toHaveBeenCalledWith(expect.any(String), { error: true });
  });

  it('keeps a page as a shortcut and leaves it in the list', async () => {
    const { actions, sent, showToast } = createActions({
      readLaterAddShortcut: { status: 'added', message: 'Added', error: false }
    });
    await actions.addShortcut(A.url);
    expect(sent).toEqual([{ action: 'readLaterAddShortcut', url: A.url, title: 'A' }]);
    expect(showToast.mock.calls.map(([message]) => message)).toEqual(['Added']);
  });
});
