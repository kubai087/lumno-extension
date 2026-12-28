import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackgroundAction, BackgroundReply, BackgroundRequest } from '../domain/messages';
import type { ReadLaterPages } from '../domain/read-later';
import { ReadLaterActions, UNDO_MS } from './actions';
import type { ReadLaterPorts } from './actions';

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
    showToast
  };
  return { actions: new ReadLaterActions(ports, (_key, fallback) => fallback), sent, showToast };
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

  it('puts a removed page back as it was, for a while', async () => {
    const { actions, sent } = createActions({ readLaterRemove: { ok: true }, readLaterRestore: { ok: true } });
    await actions.finish([A.url]);
    expect(actions.store.getSnapshot().removed).toEqual([A]);
    await actions.undo();
    expect(sent).toEqual([{ action: 'readLaterRemove', urls: [A.url] }, { action: 'readLaterRestore', pages: [A] }]);
    expect(actions.store.getSnapshot().removed).toEqual([]);

    await actions.finish([A.url]);
    vi.advanceTimersByTime(UNDO_MS);
    expect(actions.store.getSnapshot().removed).toEqual([]);
  });

  it('clears only the opened pages, together', async () => {
    const { actions, sent } = createActions({ readLaterRemove: { ok: true } });
    await actions.clearOpened();
    expect(sent).toEqual([{ action: 'readLaterRemove', urls: [B.url] }]);
  });

  it('says when something failed and offers no undo for it', async () => {
    const { actions, showToast } = createActions({ readLaterRemove: { ok: false } });
    await actions.finish([A.url]);
    expect(actions.store.getSnapshot().removed).toEqual([]);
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
