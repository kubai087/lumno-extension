import { describe, expect } from 'vitest';
import { getBookmarkIconKey } from '../../src/domain/bookmark-icons';
import { bookmarkIcons, bookmarkViewMode } from '../../src/domain/settings/bookmarks';
import { createShortcutStoragePlan } from '../../src/domain/shortcuts/storage-plan';
import { defineFlows, delay, type PageSession } from './flow';

const flow = defineFlows();

const SITE = 'https://icons.example/';
const MDN = 'https://developer.mozilla.org/';
const TILE = '.x-nt-shortcut-tile:not(.x-nt-shortcut-tile--folder) img';
const CARD = '.x-nt-bookmarks-topbar .x-nt-bookmark-card';
const ICON = `${CARD} img.x-nt-bookmark-icon`;
const DIALOG = '.x-nt-shortcut-dialog-backdrop[data-open="true"]';
const MENU = '#_x_extension_newtab_bookmark_context_menu_2026_unique__menu';

const press = (selector: string) => `(() => {
  const element = document.querySelector(${JSON.stringify(selector)});
  for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
})()`;

async function openEditor(page: PageSession): Promise<void> {
  await page.evaluate(`(() => {
    const card = document.querySelector('${CARD}');
    const box = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.x + 8, clientY: box.y + 8, button: 2 }));
  })()`);
  await page.waitFor(`document.querySelector('${MENU} [data-value="edit"]') !== null`, { message: 'the bookmark menu did not open' });
  await delay(300);
  await page.evaluate(press(`${MENU} [data-value="edit"]`));
  await page.waitFor(`document.querySelector('${DIALOG}') !== null`, { message: 'the editor did not open' });
  await delay(400);
}

async function pickSource(page: PageSession, source: string): Promise<void> {
  await page.evaluate(press(`${DIALOG} .x-nt-shortcut-icon-source-select ._x_extension_select_trigger_2024_unique_`));
  const option = `[role="option"][data-value="${source}"]`;
  await page.waitFor(`document.querySelector('${option}')?.checkVisibility() === true`, { message: 'the icon sources did not open' });
  await delay(200);
  await page.evaluate(press(option));
  await delay(300);
}

async function save(page: PageSession): Promise<void> {
  await page.evaluate(`document.querySelector('${DIALOG} button[type="submit"]:not([hidden])').click()`);
  await page.waitFor(`document.querySelector('${DIALOG}') === null`, { message: 'the editor did not save' });
}

const readStored = (page: PageSession) => page.evaluate(`chrome.storage.local.get('${bookmarkIcons.key}').then((stored) => stored['${bookmarkIcons.key}'] || {})`);

describe('icons for bookmarks on the top bar', () => {
  flow('keeps a small copy of an uploaded image, shows it again after a reload and gives it up', async ({ browser, fixtures }) => {
    const page = await browser.openPage(fixtures.url('/fixture.html'));
    await page.goto(browser.extensionUrl('newtab.html'));
    await page.evaluate(`(async () => {
      await chrome.bookmarks.create({ parentId: '1', title: 'Icon library', url: '${SITE}' });
      await chrome.storage.sync.set({ '${bookmarkViewMode.key}': 'top' });
    })()`);
    await page.goto(browser.extensionUrl('newtab.html'));
    await page.waitFor(`document.querySelector('${ICON}') !== null`, { timeout: 10000, message: 'the bar shows no bookmark' });
    await delay(500);

    const measure = `(() => { const card = document.querySelector('${CARD}').getBoundingClientRect(); return [card.width, card.height]; })()`;
    const size = await page.evaluate(measure);
    await openEditor(page);
    await pickSource(page, 'custom');
    await page.evaluate(`(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 600;
      const context = canvas.getContext('2d');
      const gradient = context.createLinearGradient(0, 0, 600, 600);
      gradient.addColorStop(0, '#ff5a36');
      gradient.addColorStop(1, '#6a3df5');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 600, 600);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      const files = new DataTransfer();
      files.items.add(new File([blob], 'icon.png', { type: 'image/png' }));
      const input = document.querySelector('${DIALOG} input[type="file"]');
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await page.waitFor(`document.querySelector('${DIALOG} .x-nt-shortcut-icon-upload-tile')?.dataset.hasIcon === 'true'`, { message: 'the image was not read' });
    await save(page);

    const shown = `(() => { const icon = document.querySelector('${ICON}'); return icon.src.startsWith('data:image/png') && icon.complete ? icon.naturalWidth : 0; })()`;
    await page.waitFor(`${shown} === 128`, { message: 'the bar does not show the uploaded image at 128 px' });
    expect(await readStored(page)).toEqual({ [getBookmarkIconKey(SITE)]: { source: 'custom', dataUrl: expect.stringMatching(/^data:image\/png;base64,/) } });
    // The bar keeps its layout.
    expect(await page.evaluate(measure)).toEqual(size);

    await page.goto(browser.extensionUrl('newtab.html'));
    await page.waitFor(`document.querySelector('${ICON}') !== null && ${shown} === 128`, { timeout: 10000, message: 'the icon is gone after a reload' });
    await delay(500);
    // The site has no icon the browser knows, which must not stop this.
    await openEditor(page);
    await pickSource(page, 'cache');
    await save(page);
    await page.waitFor(`${shown} !== 128`, { message: 'the bar kept the removed icon' });
    expect(await readStored(page)).toEqual({});
  });

  flow('shows one icon for an address on the bar, in the shortcuts and in a folder opened from there', async ({ browser, fixtures }) => {
    const page = await browser.openPage(fixtures.url('/fixture.html'));
    await page.goto(browser.extensionUrl('newtab.html'));
    const folderId = String(await page.evaluate(`(async () => {
      await chrome.bookmarks.create({ parentId: '1', title: 'MDN', url: '${MDN}' });
      const folder = await chrome.bookmarks.create({ parentId: '1', title: 'Docs' });
      await chrome.bookmarks.create({ parentId: folder.id, title: 'MDN in Docs', url: '${MDN}' });
      return folder.id;
    })()`));
    const { payload } = createShortcutStoragePlan({ items: [{ title: 'MDN', url: MDN }, { type: 'folder', folderId, title: 'Docs' }] });
    await page.evaluate(`chrome.storage.sync.set(${JSON.stringify({ ...payload, [bookmarkViewMode.key]: 'top' })})`);
    await page.goto(browser.extensionUrl('newtab.html'));
    await page.waitFor(`document.querySelector('${ICON}') !== null && document.querySelector('${TILE}') !== null`, { timeout: 10000, message: 'the page shows no bookmark and shortcut' });
    await delay(500);
    await openEditor(page);
    await pickSource(page, 'builtin');
    await save(page);

    const shows = (selector: string) => `document.querySelector('${selector}')?.src.includes('glyph-mdn') === true`;
    await page.waitFor(`${shows(ICON)} && ${shows(TILE)}`, { message: 'the bar and the shortcut do not both show the icon' });
    // The shortcut keeps the only copy.
    expect(await readStored(page)).toEqual({});
    await page.evaluate(press('.x-nt-shortcut-tile--folder'));
    await page.waitFor(shows('.x-nt-bookmark-cascade-item img'), { message: 'the folder does not show the icon' });
  });
});
