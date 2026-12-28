import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getElement, getElements, getTag, getTags } from '../../../tests/fakes/dom';
import { createMemorySettings } from '../../../tests/fakes/memory-settings';
import type { ReadLaterModel, ReadLaterRowModel } from '../model';
import { ReadLaterView, type ReadLaterHandlers, type RowExitEffect } from './read-later-view';

const MENU = '#x-lumno-read-later-page-menu_menu';

function row(name: string, opened = false): ReadLaterRowModel {
  return { url: `https://${name}.example/`, title: name, host: `${name}.example`, saved: '9:00 AM', opened, current: false, leaving: false };
}

const MODEL: ReadLaterModel = {
  title: 'Read later',
  count: '2',
  openAll: { label: 'Open all', enabled: false },
  groups: [
    { id: 'today', label: 'Today', rows: [row('a'), row('b')] },
    { id: 'earlier', label: 'Earlier', rows: [row('c', true)] }
  ],
  empty: null,
  savable: null
};

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.replaceChildren();
});

function mount(model: Partial<ReadLaterModel> = {}, exit: RowExitEffect | null = null) {
  const host = document.body.appendChild(document.createElement('main'));
  const handlers = {
    onOpen: vi.fn<ReadLaterHandlers['onOpen']>(),
    onOpenAll: vi.fn<ReadLaterHandlers['onOpenAll']>(),
    onFinish: vi.fn<ReadLaterHandlers['onFinish']>(),
    onMarkUnread: vi.fn<ReadLaterHandlers['onMarkUnread']>(),
    onSaveTab: vi.fn<ReadLaterHandlers['onSaveTab']>(),
    onAddBookmark: vi.fn<ReadLaterHandlers['onAddBookmark']>(),
    onAddShortcut: vi.fn<ReadLaterHandlers['onAddShortcut']>(),
    onOpenSettings: vi.fn<ReadLaterHandlers['onOpenSettings']>(),
    bookmark: { onTitleChange: vi.fn(), onFolderChange: vi.fn(), onSave: vi.fn(), onRemove: vi.fn(), onClose: vi.fn() }
  } satisfies ReadLaterHandlers;
  const mounted = createRoot(host);
  root = mounted;
  const settings = createMemorySettings({}).store;
  const render = (next: Partial<ReadLaterModel>): void => act(() => mounted.render(
    <ReadLaterView
      bookmark={null}
      exit={exit}
      getIconUrl={() => ''}
      handlers={handlers}
      model={{ ...MODEL, ...next }}
      settings={settings}
      t={(_key, fallback) => fallback}
    />
  ));
  render(model);
  return { host, handlers, render };
}

function readMenu(): string[] {
  return getElements(document, `${MENU} [role="menuitem"]`).map((item) => item.dataset.value || '');
}

describe('Read later list', () => {
  it('opens the one shared menu for the page that was right-clicked, and marks that page', () => {
    const { host, handlers } = mount();
    const rows = getElements(host, '.x-lumno-read-later__row');
    expect(getElement(document, MENU).dataset.open).toBe('false');

    act(() => void rows[2].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 60 })));
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    expect(getElement(document, MENU).dataset.open).toBe('true');
    expect(rows.map((item) => item.dataset.menuOpen)).toEqual(['false', 'false', 'true']);
    expect(readMenu()).toEqual(['unread', 'background', 'bookmark', 'shortcut']);

    act(() => getElement(document, `${MENU} [data-value="unread"]`).click());
    expect(handlers.onMarkUnread).toHaveBeenCalledWith('https://c.example/');
    expect(getElement(document, MENU).dataset.open).toBe('false');
    expect(rows[2].dataset.menuOpen).toBe('false');
  });

  it('opens the menu from the More button and gives the focus back to it', () => {
    const { host, handlers } = mount();
    const more = getTag(host, '[data-action="more"]', 'button');
    act(() => more.click());
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(readMenu()).toEqual(['background', 'bookmark', 'shortcut']);

    const press = (key: string): void => act(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');
    expect(handlers.onAddBookmark).toHaveBeenCalledWith('https://a.example/');
    expect(document.activeElement).toBe(more);

    act(() => more.click());
    press('Escape');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(more);
  });

  it('closes the menu when the list scrolls or the window loses the focus', () => {
    const { host } = mount();
    const more = getTag(host, '[data-action="more"]', 'button');
    [
      () => getElement(host, '.x-lumno-read-later__list').dispatchEvent(new Event('scroll')),
      () => window.dispatchEvent(new Event('blur'))
    ].forEach((leave) => {
      act(() => more.click());
      expect(more.getAttribute('aria-expanded')).toBe('true');
      act(() => void leave());
      expect(more.getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('opens a page in front, or behind with Command, Ctrl or the middle button', () => {
    const { host, handlers } = mount();
    const page = getTag(host, '.x-lumno-read-later__page', 'button');
    act(() => page.click());
    act(() => void page.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })));
    act(() => void page.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 1 })));
    act(() => void page.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, button: 2 })));
    expect(handlers.onOpen.mock.calls.map(([, inBackground]) => inBackground)).toEqual([false, true, true]);
  });

  it('names the site of a page and when it was saved', () => {
    const { host } = mount();
    const meta = getElement(host, '.x-lumno-read-later__meta');
    expect([...meta.children].map((item) => item.textContent)).toEqual(['a.example', '9:00 AM']);
  });

  it('offers to add the page in front as the primary action, after Open all', () => {
    const { host, handlers } = mount({
      openAll: { label: 'Open all', enabled: true },
      savable: { tabId: 5 }
    });
    const [openAll, save] = getTags(host, '.x-lumno-read-later__head button', 'button');
    expect([openAll.dataset.action, save.dataset.action]).toEqual(['open-all', 'save-current']);
    expect(openAll.className).toContain('x-lumno-action-button--secondary');
    expect(save.className).toContain('x-lumno-action-button--primary');
    expect(save.querySelector('.ri-add-line')).not.toBeNull();
    act(() => save.click());
    expect(handlers.onSaveTab).toHaveBeenCalledWith(5);
    expect(handlers.onOpenAll).not.toHaveBeenCalled();
  });

  it('leads to the settings, also from an empty list', () => {
    const { host, handlers } = mount({ groups: [], empty: { art: 'allRead', title: 'Nothing', text: '' } });
    const button = getTag(host, '[data-action="settings"]', 'button');
    expect(button.getAttribute('aria-label')).toBe('Settings');
    act(() => button.click());
    expect(handlers.onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('keeps Open all in its place, turned off, when every page is opened', () => {
    const { host, handlers } = mount();
    const openAll = getTag(host, '[data-action="open-all"]', 'button');
    expect(openAll.disabled).toBe(true);
    act(() => openAll.click());
    expect(handlers.onOpenAll).not.toHaveBeenCalled();
  });

  it('keeps the add button in its place, turned off, when the page in front cannot be added', () => {
    const { host, handlers } = mount();
    const save = getTag(host, '[data-action="save-current"]', 'button');
    expect(save.disabled).toBe(true);
    act(() => save.click());
    expect(handlers.onSaveTab).not.toHaveBeenCalled();
  });

  it('removes a page from its row, which then takes no more clicks while it leaves', () => {
    const { host, handlers } = mount({ groups: [{ id: 'today', label: 'Today', rows: [{ ...row('a'), leaving: true }, row('b')] }] });
    const rows = getElements(host, '.x-lumno-read-later__row');
    expect(rows.map((item) => [item.dataset.leaving, item.hasAttribute('inert')])).toEqual([['true', true], ['false', false]]);
    act(() => getTag(rows[1], '[data-action="done"]', 'button').click());
    expect(handlers.onFinish).toHaveBeenCalledWith('https://b.example/');
  });

  it('gets the exit effect ready once pages are listed, not for an empty list', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', (callback: () => void) => window.setTimeout(callback));
    vi.stubGlobal('cancelIdleCallback', (id: number) => window.clearTimeout(id));
    const exit = { prepare: vi.fn(), play: vi.fn<RowExitEffect['play']>() };
    const { render } = mount({ groups: [], empty: { art: 'allRead', title: 'Clear', text: 'Rest' } }, exit);
    act(() => void vi.advanceTimersByTime(200));
    expect(exit.prepare).not.toHaveBeenCalled();
    render({});
    act(() => void vi.advanceTimersByTime(200));
    expect(exit.prepare).toHaveBeenCalledTimes(1);
    act(() => root?.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('burns a page on its way out, and stops when it is brought back', () => {
    const stop = vi.fn();
    const exit = { prepare: vi.fn(), play: vi.fn<RowExitEffect['play']>(() => stop) };
    const { host, render } = mount({}, exit);
    act(() => getTag(host, '.x-lumno-read-later__page', 'button').focus());
    expect(exit.prepare).toHaveBeenCalled();
    expect(host.querySelector('canvas')).toBeNull();

    render({ groups: [{ id: 'today', label: 'Today', rows: [{ ...row('a'), leaving: true }, row('b')] }] });
    expect(exit.play).toHaveBeenCalledTimes(1);
    expect(exit.play).toHaveBeenCalledWith(getElement(host, '[data-leaving="true"] > canvas'));

    render({});
    expect(stop).toHaveBeenCalledTimes(1);
    expect(host.querySelector('canvas')).toBeNull();
  });

  it('draws the empty list in the page\'s theme', () => {
    document.body.dataset.theme = 'dark';
    const { host } = mount({ groups: [], empty: { art: 'allRead', title: 'Nothing', text: 'Add a page' } });
    expect(host.querySelector('.lumno-empty-art')?.getAttribute('data-theme')).toBe('dark');
    delete document.body.dataset.theme;
  });

  it('keeps the empty list still with motion effects turned off', () => {
    const empty: Partial<ReadLaterModel> = { groups: [], empty: { art: 'allRead', title: 'Clear', text: 'Rest' } };
    expect(getElement(mount(empty).host, '.x-lumno-read-later__empty').dataset.motion).toBe('false');
    act(() => root?.unmount());
    expect(getElement(mount(empty, { prepare: vi.fn(), play: vi.fn() }).host, '.x-lumno-read-later__empty').dataset.motion).toBe('true');
  });

  it('has no tooltips; the icon buttons are named for screen readers', () => {
    const { host } = mount({ openAll: { label: 'Open all', enabled: true }, savable: { tabId: 5 } });
    const buttons = getElements(host, '.x-lumno-read-later__row-actions button');
    expect(host.querySelector('[title], [data-tooltip]')).toBeNull();
    expect(buttons.slice(0, 2).map((button) => button.getAttribute('aria-label'))).toEqual(['Done, remove', 'More']);
  });
});
