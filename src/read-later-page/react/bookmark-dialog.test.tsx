import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTags } from '../../../tests/fakes/dom';
import { queryHtmlTag } from '../../shared/dom-lookup';
import type { BookmarkDraft } from '../bookmark-editor';
import { BookmarkDialogPresence, type BookmarkDialogHandlers } from './bookmark-dialog';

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
  busy: '',
  error: ''
};

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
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
  const mounted = createRoot(host);
  root = mounted;
  const show = (next: BookmarkDraft | null): void => act(() => {
    mounted.render(<BookmarkDialogPresence draft={next} handlers={handlers} t={(_key, fallback) => fallback} />);
  });
  show({ ...DRAFT, ...draft });
  return { host, handlers, show };
}

function press(key: string, init: KeyboardEventInit = {}): void {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  });
}

describe('Bookmark dialog', () => {
  it('names a new bookmark, offers the folders by level and saves', () => {
    const { host, handlers } = mount();
    expect(host.querySelector('h2')?.textContent).toBe('Add to bookmarks');
    expect(document.activeElement).toBe(queryHtmlTag(host, 'input[type="text"]', 'input'));
    expect(host.querySelector('[data-remove]')).toBeNull();

    // The folder menu is the shared one, drawn over the dialog.
    const row = queryHtmlTag(document, '[data-value="10"][role="option"]', 'div');
    expect(host.contains(row)).toBe(false);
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
    const { host, show } = mount({ error: 'Failed' });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Failed');
    show({ ...DRAFT, busy: 'save' });
    const submit = getTags(host, '[type="submit"]', 'button')[0];
    expect(submit.disabled).toBe(true);
    expect(submit.getAttribute('aria-busy')).toBe('true');
    expect(submit.querySelector('.x-lumno-spinner')).not.toBeNull();
  });

  it('closes on Escape and on its backdrop, and keeps Tab inside', () => {
    const { host, handlers } = mount();
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true');
    press('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(queryHtmlTag(host, '[type="submit"]', 'button'));
    press('Tab');
    expect(document.activeElement).toBe(queryHtmlTag(host, 'input[type="text"]', 'input'));

    press('Escape');
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    const backdrop = queryHtmlTag(host, '.x-lumno-read-later__backdrop', 'div');
    act(() => void backdrop?.querySelector('h2')?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
    act(() => void backdrop?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(handlers.onClose).toHaveBeenCalledTimes(2);
  });

  it('leaves Escape to its open folder menu', () => {
    const { host, handlers } = mount();
    const trigger = getTags(host, '._x_extension_select_trigger_2024_unique_', 'button')[0];
    act(() => trigger.click());
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    press('Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(handlers.onClose).not.toHaveBeenCalled();
  });

  it('gives the focus back and fades out with what it last showed', () => {
    vi.useFakeTimers();
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    const { host, show } = mount();
    show(null);
    expect(document.activeElement).toBe(opener);
    expect(host.querySelector('.x-lumno-read-later__backdrop')?.getAttribute('data-open')).toBe('false');
    expect(queryHtmlTag(host, 'input[type="text"]', 'input')?.value).toBe('A');
    act(() => void vi.advanceTimersByTime(300));
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    vi.useRealTimers();
  });
});
