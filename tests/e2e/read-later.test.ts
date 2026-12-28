import { describe, expect } from 'vitest';
import { recentCount, recentMode } from '../../src/domain/settings/recent-sites';
import { readLaterPages } from '../../src/domain/settings/read-later';
import { OVERLAY_HOST_ID, defineFlows, delay, elementCenter, focusTab, openOverlay, type Browser, type PageSession } from './flow';

const flow = defineFlows();
const LIST = 'src/read-later-page/read-later.html';
const ROW = '.x-lumno-read-later__row';
const MENU = '#x-lumno-read-later-page-menu_menu';
const DIALOG = '.x-lumno-read-later__dialog';

// The stored pages' paths, the opened ones marked.
async function stored(browser: Browser): Promise<unknown> {
  return browser.worker.evaluate(`chrome.storage.local.get('${readLaterPages.key}').then((items) =>
    Object.values(items['${readLaterPages.key}'] || {}).map((page) => new URL(page.url).pathname + (page.openedAt ? ' opened' : '')).sort().join())`);
}

async function expectStored(browser: Browser, pages: string): Promise<void> {
  await expect.poll(() => stored(browser), { timeout: 6000 }).toBe(pages);
}

function save(browser: Browser, urls: readonly string[]): Promise<unknown> {
  const now = Date.now();
  const pages = Object.fromEntries(urls.map((url, index) => [url, { url, title: url, addedAt: now - index, openedAt: 0 }]));
  return browser.worker.evaluate(`chrome.storage.local.set(${JSON.stringify({ [readLaterPages.key]: pages })})`);
}

async function clickOn(page: PageSession, expression: string): Promise<void> {
  const point = await elementCenter(page, expression);
  await page.click(point.x, point.y);
}

function pressHistoryKey(list: PageSession, key: string, shiftKey = false): Promise<unknown> {
  return list.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown',
    { key: '${key}', ctrlKey: true, shiftKey: ${shiftKey}, bubbles: true, cancelable: true }))`);
}

// Where the list is open: SIDE_PANEL, or TAB.
function listContexts(browser: Browser): Promise<unknown> {
  return browser.worker.evaluate(`chrome.runtime.getContexts({}).then((contexts) =>
    contexts.filter((context) => String(context.documentUrl).includes('${LIST}')).map((context) => context.contextType).join())`);
}

describe('read later', () => {
  flow('saves a page and takes it out with /later, and opens the list in the side panel with /list', async ({ browser, fixtures }) => {
    const page = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, page);
    await openOverlay(browser, page);
    await page.type('/later');
    await page.press('Enter');
    await expectStored(browser, '/page.html');
    await page.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'the overlay stayed open' });

    await delay(700);
    await openOverlay(browser, page);
    await page.type('/later');
    await delay(300);
    await page.press('Enter');
    await expectStored(browser, '');
    await page.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'the overlay stayed open' });

    await delay(700);
    await openOverlay(browser, page);
    await page.type('/list');
    await page.press('Enter');
    await expect.poll(() => listContexts(browser), { timeout: 6000 }).toBe('SIDE_PANEL');
  });

  flow('counts a page as opened once it was looked at, and removes it from its row', async ({ browser, fixtures }) => {
    const urls = ['/page.html', '/target.html', '/fixture.html'].map((path) => fixtures.url(path));
    await save(browser, urls);
    const list = await browser.openPage(browser.extensionUrl(LIST));
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 3`);

    // Behind the current tab it is still unread.
    await list.evaluate(`document.querySelector('${ROW} button').dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }))`);
    await expect.poll(() => browser.worker.evaluate(`chrome.tabs.query({ url: '${urls[0]}' }).then((tabs) => tabs.length)`)).toBe(1);
    await expectStored(browser, '/fixture.html,/page.html,/target.html');

    // In front it is opened, in the tab that already has it.
    await clickOn(list, `document.querySelector('${ROW} button')`);
    await expectStored(browser, '/fixture.html,/page.html opened,/target.html');
    expect(await browser.worker.evaluate(`chrome.tabs.query({ url: '${urls[0]}' }).then((tabs) => tabs.length)`)).toBe(1);

    await list.waitFor(`document.querySelector('${ROW}').dataset.current === 'true'`, { message: 'the page in front is not marked' });
    await list.evaluate(`document.querySelector('${ROW} [data-action="done"]').click()`);
    await expectStored(browser, '/fixture.html,/target.html');
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 2`, { message: 'the removed page did not leave' });

    await pressHistoryKey(list, 'z');
    await expectStored(browser, '/fixture.html,/page.html opened,/target.html');
  });

  flow('keeps a page as a bookmark in the chosen folder, then changes and removes that one', async ({ browser, fixtures }) => {
    const url = fixtures.url('/page.html');
    await save(browser, [url]);
    const folderId = await browser.worker.evaluate(`chrome.bookmarks.create({ title: 'Reading' }).then((folder) => folder.id)`);
    const bookmarks = () => browser.worker.evaluate(`chrome.bookmarks.search({ url: ${JSON.stringify(url)} }).then((found) =>
      found.map((node) => node.title + ' in ' + (node.parentId === '${String(folderId)}' ? 'Reading' : 'other')).join())`);
    const list = await browser.openPage(browser.extensionUrl(LIST));
    await focusTab(browser, list);
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 1`);
    const openDialog = async (): Promise<void> => {
      await list.evaluate(`document.querySelector('${ROW} [data-action="more"]').click()`);
      await list.waitFor(`document.querySelector('${MENU}[data-open="true"]') !== null`, { message: 'the page menu did not open' });
      await delay(400);
      await clickOn(list, `document.querySelector('${MENU} [data-value="bookmark"]')`);
      await list.waitFor(`document.querySelector('${DIALOG}') !== null`, { message: 'the bookmark dialog did not open' });
      await delay(400);
    };

    await openDialog();
    await list.type('Kept');
    await clickOn(list, `document.querySelector('${DIALOG} ._x_extension_select_trigger_2024_unique_')`);
    await delay(400);
    await clickOn(list, `document.querySelector('[role="listbox"] [data-value="${String(folderId)}"]')`);
    await list.evaluate(`document.querySelector('${DIALOG} [type="submit"]').click()`);
    await expect.poll(bookmarks).toBe('Kept in Reading');
    await list.waitFor(`document.querySelector('${DIALOG}') === null`);

    await openDialog();
    expect(await list.evaluate(`document.querySelector('${DIALOG} input[type="text"]').value`)).toBe('Kept');
    await list.type('Renamed');
    await list.press('Enter');
    await expect.poll(bookmarks).toBe('Renamed in Reading');
    await list.waitFor(`document.querySelector('${DIALOG}') === null`);

    await openDialog();
    await list.evaluate(`document.querySelector('${DIALOG} [data-remove="true"]').click()`);
    await expect.poll(bookmarks).toBe('');
    await expectStored(browser, '/page.html');
  });

  flow('opens a page menu at the pointer or under its button, by mouse and by keys', async ({ browser, fixtures }) => {
    await save(browser, ['/page.html', '/target.html'].map((path) => fixtures.url(path)));
    const list = await browser.openPage(browser.extensionUrl(LIST));
    await focusTab(browser, list);
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 2`);
    const marked = () => list.evaluate(`[...document.querySelectorAll('${ROW}')].map((row) => row.dataset.menuOpen).join()`);
    const isOpen = `document.querySelector('${MENU}').dataset.open`;

    await list.evaluate(`document.querySelectorAll('${ROW}')[1].dispatchEvent(new MouseEvent('contextmenu',
      { bubbles: true, cancelable: true, clientX: 200, clientY: 120, button: 2 }))`);
    await expect.poll(marked).toBe('false,true');
    await delay(400);
    await list.press('Escape');
    await expect.poll(marked).toBe('false,false');
    expect(await list.evaluate(isOpen)).toBe('false');

    // A second click on the button closes the menu again.
    const more = await elementCenter(list, `document.querySelector('${ROW} [data-action="more"]')`);
    await list.click(more.x, more.y);
    await expect.poll(marked).toBe('true,false');
    await delay(400);
    await list.click(more.x, more.y);
    await expect.poll(marked).toBe('false,false');

    await list.click(more.x, more.y);
    await expect.poll(marked).toBe('true,false');
    await list.press('ArrowDown');
    await list.press('Enter');
    await expect.poll(marked).toBe('false,false');
    await expect.poll(() => browser.worker.evaluate(`chrome.tabs.query({ url: '${fixtures.url('/page.html')}' }).then((tabs) => tabs.length)`)).toBe(1);
    expect(await list.evaluate(`document.activeElement?.getAttribute('data-action')`)).toBe('more');
  });

  flow('undoes and redoes a removal with the keys its toast names', async ({ browser, fixtures }) => {
    await save(browser, [fixtures.url('/page.html')]);
    const list = await browser.openPage(browser.extensionUrl(LIST));
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 1`);
    const expectToast = (key: string) => list.waitFor(`(() => {
      const toast = document.querySelector('.x-lumno-toast[data-show="true"]');
      return Boolean(toast && toast.textContent.startsWith(chrome.i18n.getMessage('${key}')) && toast.querySelector('.x-lumno-toast__hint'));
    })()`, { message: `no ${key} toast` });
    await list.evaluate(`document.querySelector('${ROW} [data-action="done"]').click()`);
    await expectStored(browser, '');
    await expectToast('read_later_removed_undo');
    await pressHistoryKey(list, 'z');
    await expectStored(browser, '/page.html');
    await expectToast('read_later_remove_undone');
    await pressHistoryKey(list, 'z', true);
    await expectStored(browser, '');
    await expectToast('read_later_remove_redone');
  });

  flow('opens the rest together in one tab group', async ({ browser, fixtures }) => {
    await save(browser, ['/page.html', '/target.html', '/fixture.html'].map((path) => fixtures.url(path)));
    const list = await browser.openPage(browser.extensionUrl(LIST));
    await list.waitFor(`document.querySelectorAll('${ROW}').length === 3`);
    await clickOn(list, `document.querySelector('.x-lumno-read-later__head [data-action="open-all"]')`);
    await expect.poll(() => browser.worker.evaluate(`(async () => {
      const [group] = await chrome.tabGroups.query({});
      return group && group.title ? (await chrome.tabs.query({ groupId: group.id })).length : 0;
    })()`), { timeout: 6000 }).toBe(3);
    await expectStored(browser, '/fixture.html,/page.html,/target.html');
  });

  flow('shows the unread pages as New Tab cards, opened and finished from there', async ({ browser, fixtures }) => {
    const urls = ['/page.html', '/target.html'].map((path) => fixtures.url(path));
    await save(browser, urls);
    await browser.worker.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [recentMode.key]: 'readLater', [recentCount.key]: 4 })})`);
    const newtab = await browser.openPage(browser.extensionUrl('newtab.html'));
    await focusTab(browser, newtab);
    await newtab.waitFor(`document.querySelectorAll('.x-nt-recent-card').length === 2`, { timeout: 10000 });

    await newtab.evaluate(`document.querySelectorAll('.x-nt-recent-pin')[1].click()`);
    await expectStored(browser, '/page.html');
    await newtab.waitFor(`document.querySelectorAll('.x-nt-recent-card').length === 1`);
    await clickOn(newtab, `document.querySelector('.x-nt-recent-link')`);
    await expect.poll(() => listContexts(browser), { timeout: 6000 }).toBe('SIDE_PANEL');

    await clickOn(newtab, `document.querySelector('.x-nt-recent-card')`);
    await expectStored(browser, '/page.html opened');
    expect(await newtab.evaluate('location.href')).toBe(urls[0]);
  });
});
