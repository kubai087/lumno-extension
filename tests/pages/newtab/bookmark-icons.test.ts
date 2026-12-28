import { act } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { getBookmarkIconKey } from '../../../src/domain/bookmark-icons';
import { bookmarkIcons, bookmarkViewMode } from '../../../src/domain/settings/bookmarks';
import { newtabShortcutIcons, shortcutFolderItemIcons } from '../../../src/domain/settings/newtab-shortcuts';
import { expectElement, getElement, getElements, getTag } from '../../fakes/dom';
import { openDragPage, waitUntil, type DragPageOptions } from './drag-page';

// On New Tab: a bookmark on the top bar, or in a folder opened from it, can
// be given its own icon in the edit dialog. The choice is kept by the
// bookmark's address, for WebDAV to carry.

const KEY = bookmarkIcons.key;
const BACKDROP = '.x-nt-shortcut-dialog-backdrop';
const SHORTCUT_MENU = '#_x_extension_newtab_shortcut_context_menu_2026_unique__menu';
const BOOKMARK_MENU = '#_x_extension_newtab_bookmark_context_menu_2026_unique__menu';
const SITE = 'https://icons.example/';
const MDN = 'https://developer.mozilla.org/';
const INNER = 'https://inner.example/';
const png = (text: string) => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;
const custom = (text: string) => ({ source: 'custom', dataUrl: png(text) });

function press(element: Element): void {
  element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
}

async function openTopBar(icons: Record<string, unknown>, shortcuts: DragPageOptions['shortcuts'] = []) {
  const newtab = await openDragPage({
    unplaced: true,
    shortcuts,
    bookmarks: [
      { id: '10', title: 'Icons', url: SITE },
      { id: '11', title: 'MDN', url: MDN },
      { id: '12', title: 'Docs', children: [{ id: '13', title: 'Inner', url: INNER }] }
    ],
    sync: { [bookmarkViewMode.key]: 'top' },
    local: { [KEY]: icons }
  });
  await waitUntil(() => document.querySelector('.x-nt-bookmarks-topbar .x-nt-bookmark-card[data-bookmark-id="10"]') !== null, 'The bar shows no bookmarks');
  const dialog = () => getElement(document, BACKDROP);
  return {
    ...newtab,
    dialog,
    icon: (id: string) => getTag(newtab.card(id), 'img.x-nt-bookmark-icon', 'img'),
    tileIcon: (title: string) => getTag(newtab.tile(title), 'img', 'img'),
    saved: () => newtab.browser.storage.local.values[KEY],
    shortcutImages: () => Object.values(Object(newtab.browser.storage.local.values[newtabShortcutIcons.key])),
    async pickFromMenu(element: Element, menu: string, value: string) {
      element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20, button: 2 }));
      await newtab.advance(150);
      press(getElement(document, `${menu} [data-value="${value}"]`));
      await newtab.advance(400);
    },
    async edit(element: Element) {
      element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20, button: 2 }));
      await newtab.advance(150);
      press(getElement(document, `${BOOKMARK_MENU} [data-value="edit"]`));
      await waitUntil(() => document.querySelector(BACKDROP) !== null, 'The editor did not open');
      await newtab.advance(400);
      return dialog();
    },
    source: () => getTag(dialog(), '.x-nt-shortcut-icon-source-select select', 'select').value,
    async pickSource(value: string) {
      const trigger = getElement(dialog(), '.x-nt-shortcut-icon-source-select ._x_extension_select_trigger_2024_unique_');
      press(trigger);
      await newtab.advance(60);
      const menu = document.getElementById(String(trigger.getAttribute('aria-controls')).replace(/_listbox$/, '_menu')) ||
        document.querySelector('[role="listbox"][data-open="true"], [data-open="true"][role="menu"]');
      press(getElement(expectElement(menu, 'the icon source menu'), `[role="option"][data-value="${value}"]`));
      await newtab.advance(60);
    },
    async save() {
      const submits = getElements(dialog(), 'button[type="submit"]');
      press(submits[submits.length - 1]);
      await newtab.advance(400);
    }
  };
}

describe('icons chosen for bookmarks on the top bar', () => {
  // The page loads the editor on first use, on the real clock.
  beforeAll(async () => {
    await import('../../../src/newtab/react/shortcut-dialog');
  });

  it('show from the first draw, and a sync changes them in place', async () => {
    const page = await openTopBar({ [getBookmarkIconKey(SITE)]: custom('mine') });
    expect(page.icon('10').getAttribute('src')).toBe(png('mine'));
    expect(page.icon('11').getAttribute('src')).not.toBe(png('mine'));

    await act(async () => page.browser.storage.local.externalSet({ [KEY]: { [getBookmarkIconKey(MDN)]: custom('theirs') } }));
    await page.advance(100);
    expect(page.icon('11').getAttribute('src')).toBe(png('theirs'));
    expect(page.icon('10').getAttribute('src')).not.toBe(png('mine'));
  });

  it('are chosen in the edit dialog and go back to automatic there', async () => {
    const page = await openTopBar({});
    await page.edit(page.card('11'));
    expect(page.source()).toBe('cache');
    await page.pickSource('builtin');
    await page.save();
    expect(page.saved()).toEqual({ [getBookmarkIconKey(MDN)]: { source: 'builtin' } });
    expect(page.icon('11').getAttribute('src')).toContain('glyph-mdn.svg');
    expect(page.icon('11').dataset.builtinMonochrome).toBe('true');

    await page.edit(page.card('11'));
    expect(page.source()).toBe('builtin');
    await page.pickSource('cache');
    await page.save();
    expect(page.saved()).toEqual({});
    expect(page.icon('11').getAttribute('src')).not.toContain('glyph-mdn.svg');
  });

  it('start in the dialog from the icon the bar shows, with none chosen or given up again', async () => {
    const page = await openTopBar({ [getBookmarkIconKey(SITE)]: custom('mine') });
    const preview = () => getTag(page.dialog(), '.x-nt-shortcut-online-icon-preview img', 'img').getAttribute('src');
    const shown = page.icon('11').getAttribute('src');
    expect(shown).toBeTruthy();
    await page.edit(page.card('11'));
    expect(preview()).toBe(shown);
    await page.pickSource('builtin');
    expect(preview()).toContain('glyph-mdn.svg');
    await page.pickSource('cache');
    expect(preview()).toBe(shown);
    await page.save();

    await page.edit(page.card('10'));
    await page.pickSource('cache');
    const automatic = preview();
    expect(automatic).toBeTruthy();
    expect(automatic).not.toBe(png('mine'));
    await page.save();
    expect(page.icon('10').getAttribute('src')).toBe(automatic);
  });

  it('leave storage alone when only the title is saved', async () => {
    const page = await openTopBar({});
    await page.edit(page.card('10'));
    await page.save();

    expect(document.querySelector(`${BACKDROP}[data-open="true"]`)).toBeNull();
    expect(page.saved()).toEqual({});
  });

  it('show in a folder opened from the bar, and are edited there as the same icons', async () => {
    const page = await openTopBar({ [getBookmarkIconKey(INNER)]: custom('inner') });
    press(page.card('12'));
    await page.advance(250);
    const [row] = getElements(document, '.x-nt-bookmark-cascade-item');
    expect(getTag(row, 'img', 'img').getAttribute('src')).toBe(png('inner'));

    await page.edit(row);
    expect(page.source()).toBe('custom');
    await page.pickSource('cache');
    await page.save();
    expect(page.saved()).toEqual({});
    expect(page.browser.storage.local.values[shortcutFolderItemIcons.key]).toBeUndefined();
  });

  it('do not offer an icon for a folder', async () => {
    const page = await openTopBar({});
    const dialog = await page.edit(page.card('12'));

    expect(dialog.querySelector('.x-nt-shortcut-icon-field')).toBeNull();
  });
});

describe('an address that is a bookmark and a shortcut', () => {
  beforeAll(async () => {
    await import('../../../src/newtab/react/shortcut-dialog');
  });

  it('shows a bookmark\'s icon on the shortcut, and the shortcut\'s dialog gives it up for both', async () => {
    const page = await openTopBar({ [getBookmarkIconKey(SITE)]: custom('mine') }, [{ url: SITE, title: 'Tile' }]);
    expect(page.tileIcon('Tile').getAttribute('src')).toBe(png('mine'));

    await page.pickFromMenu(page.tile('Tile'), SHORTCUT_MENU, 'edit');
    await waitUntil(() => document.querySelector(BACKDROP) !== null, 'The editor did not open');
    expect(page.source()).toBe('custom');
    // Saving it untouched hands the image to the shortcut, still one copy.
    await page.save();
    expect(page.shortcutImages()).toEqual([png('mine')]);
    expect(page.saved()).toEqual({});
    expect(page.icon('10').getAttribute('src')).toBe(png('mine'));

    await page.pickFromMenu(page.tile('Tile'), SHORTCUT_MENU, 'edit');
    await page.pickSource('cache');
    await page.save();
    expect(page.shortcutImages()).toEqual([]);
    expect(page.icon('10').getAttribute('src')).not.toBe(png('mine'));
  });

  it('takes the icon chosen for the bookmark, and leaves it to the bookmark when the shortcut goes', async () => {
    const page = await openTopBar({}, [{ url: MDN, title: 'Tile' }]);
    await page.edit(page.card('11'));
    await page.pickSource('builtin');
    await page.save();
    expect(page.tileIcon('Tile').getAttribute('src')).toContain('glyph-mdn.svg');
    expect(page.icon('11').getAttribute('src')).toContain('glyph-mdn.svg');
    expect(page.saved()).toEqual({});

    await page.pickFromMenu(page.tile('Tile'), SHORTCUT_MENU, 'remove');
    expect(page.saved()).toEqual({ [getBookmarkIconKey(MDN)]: { source: 'builtin' } });
    expect(page.icon('11').getAttribute('src')).toContain('glyph-mdn.svg');
  });
});
