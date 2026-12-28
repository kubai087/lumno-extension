import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTags } from '../../../tests/fakes/dom';
import { queryHtmlTag } from '../../shared/dom-lookup';
import type { BookmarkDraft } from '../bookmark-editor';
import { BookmarkDialog, type BookmarkDialogHandlers } from './bookmark-dialog';

const DRAFT: BookmarkDraft = {
  url: 'https://a.example/',
  title: 'A',
  folderId: '2',
  folders: [
    { id: '1', title: 'Bar', depth: 0, localOnly: false },
    { id: '10', title: 'Work', depth: 1, localOnly: false },
    { id: '2', title: 'Other', depth: 0, localOnly: false }
  ],
  existing: null,
  busy: false,
  error: ''
};

// JSDOM has no modal dialogs.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

beforeEach(() => {
  document.body.replaceChildren();
});

function mount(draft: Partial<BookmarkDraft> = {}) {
  const host = document.createElement('main');
  document.body.appendChild(host);
  const handlers = {
    onTitleChange: vi.fn<BookmarkDialogHandlers['onTitleChange']>(),
    onFolderChange: vi.fn<BookmarkDialogHandlers['onFolderChange']>(),
    onSave: vi.fn<BookmarkDialogHandlers['onSave']>(),
    onRemove: vi.fn<BookmarkDialogHandlers['onRemove']>(),
    onClose: vi.fn<BookmarkDialogHandlers['onClose']>()
  } satisfies BookmarkDialogHandlers;
  act(() => createRoot(host).render(<BookmarkDialog draft={{ ...DRAFT, ...draft }} handlers={handlers} t={(_key, fallback) => fallback} />));
  return { host, handlers };
}

describe('Bookmark dialog', () => {
  it('names a new bookmark, offers the folders by level and saves', () => {
    const { host, handlers } = mount();
    expect(host.querySelector('h2')?.textContent).toBe('Add to bookmarks');
    expect(document.activeElement).toBe(queryHtmlTag(host, 'input[type="text"]', 'input'));
    expect(host.querySelector('[data-remove]')).toBeNull();

    const row = queryHtmlTag(host, '[data-value="10"][role="option"]', 'div');
    expect(row?.querySelector('span')?.style.marginInlineStart).toBe('14px');
    act(() => row?.click());
    expect(handlers.onFolderChange).toHaveBeenCalledWith('10');
    act(() => queryHtmlTag(host, '[type="submit"]', 'button')?.click());
    expect(handlers.onSave).toHaveBeenCalledTimes(1);
  });

  it('offers to remove a bookmark the page already has', () => {
    const { host, handlers } = mount({ existing: { id: '5', title: 'A', folderId: '2' } });
    expect(host.querySelector('h2')?.textContent).toBe('Edit bookmark');
    act(() => queryHtmlTag(host, '[data-remove]', 'button')?.click());
    expect(handlers.onRemove).toHaveBeenCalledTimes(1);
  });

  it('says why saving failed, and takes no second try while one runs', () => {
    expect(mount({ error: 'Failed' }).host.querySelector('[role="alert"]')?.textContent).toBe('Failed');
    const { host } = mount({ busy: true });
    expect(getTags(host, '[type="submit"]', 'button')[0].disabled).toBe(true);
  });
});
