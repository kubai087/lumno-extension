import { describe, expect, it } from 'vitest';
import { OPENED_PAGE_LIFETIME_MS } from '../../domain/read-later';
import type { ReadLaterPage } from '../../domain/read-later';
import { language } from '../../domain/settings/locale';
import { readLaterMenuEnabled, readLaterPages, readLaterTabs } from '../../domain/settings/read-later';
import type { WorkerFakeOptions } from '../../../tests/fakes/worker';
import { bootWorker, browserTab, injectedCommand, settleWorker } from '../../../tests/fakes/worker';
import { LINK_MENU_ITEM_ID, PAGE_MENU_ITEM_ID } from './controller';

const ONE = 'https://a.example/one';
const TWO = 'https://a.example/two';
const THREE = 'https://c.example/three';
const NEWTAB = 'chrome-extension://lumno-test/newtab.html';
const page = (url: string, addedAt: number, openedAt = 0): ReadLaterPage => ({ url, title: `Title ${url}`, addedAt, openedAt });
const record = (...pages: ReadLaterPage[]) => Object.fromEntries(pages.map((item) => [item.url, item]));

async function boot(options: WorkerFakeOptions & { pages?: ReadLaterPage[] } = {}) {
  const { pages = [], ...rest } = options;
  const fake = await bootWorker({ ...rest, local: { ...rest.local, [readLaterPages.key]: record(...pages) } });
  await settleWorker(20);
  const saved = () => readLaterPages.parse(fake.chrome.storage.local.values[readLaterPages.key]);
  const held = () => readLaterTabs.parse(fake.chrome.storage.session.values[readLaterTabs.key]);
  // A message from an extension page, or from the web page a tab shows.
  const send = async (message: Record<string, unknown>, from?: chrome.tabs.Tab): Promise<unknown> => {
    let reply: unknown;
    const sender = from ? { tab: from, url: from.url } : { url: 'chrome-extension://lumno-test/src/read-later-page/read-later.html' };
    fake.chrome.runtime.onMessage.fire(message, sender, (response) => {
      reply = response;
    });
    await settleWorker(30);
    return reply;
  };
  return { fake, saved, held, send };
}

describe('saving pages for later', () => {
  it('puts a page item and a link item in the menu, and takes both out when turned off', async () => {
    const { fake } = await boot({ sync: { [language.key]: 'zh_CN' } });

    expect(fake.chrome.contextMenus.items.get(PAGE_MENU_ITEM_ID)).toMatchObject({ contexts: ['page'] });
    expect(fake.chrome.contextMenus.items.get(LINK_MENU_ITEM_ID)).toMatchObject({ contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
    await fake.chrome.storage.sync.set({ [readLaterMenuEnabled.key]: false });
    await settleWorker(20);
    expect(fake.chrome.contextMenus.items.has(PAGE_MENU_ITEM_ID)).toBe(false);
    expect(fake.chrome.contextMenus.items.has(LINK_MENU_ITEM_ID)).toBe(false);
  });

  it('saves the right-clicked page, and a link under its text', async () => {
    const { fake, saved } = await boot();
    const tab = browserTab({ id: 7, url: ONE, title: 'One' });
    fake.chrome.contextMenus.onClicked.fire({ menuItemId: PAGE_MENU_ITEM_ID, pageUrl: ONE, editable: false }, tab);
    await settleWorker(30);
    fake.chrome.scripting.executeScript.mockResolvedValueOnce([{ result: 'Two, the sequel' }]);
    fake.chrome.contextMenus.onClicked.fire({ menuItemId: LINK_MENU_ITEM_ID, pageUrl: ONE, linkUrl: TWO, editable: false }, tab);
    await settleWorker(30);

    expect(saved()).toMatchObject({ [ONE]: { title: 'One', openedAt: 0 }, [TWO]: { title: 'Two, the sequel', openedAt: 0 } });
    const toasts = fake.chrome.scripting.executeScript.mock.calls.map(([injection]) => injectedCommand(injection));
    expect(toasts[toasts.length - 1]).toMatchObject({ type: 'show', error: false });
  });

  it('lets a web page save only itself, and change nothing else', async () => {
    const { saved, send } = await boot({ pages: [page(TWO, 1)], tabs: [{ id: 7, url: ONE, title: 'One' }, { id: 8, url: THREE }] });
    const tab = browserTab({ id: 7, url: ONE, title: 'One' });

    expect(await send({ action: 'readLaterSavePage' }, tab)).toMatchObject({ status: 'added' });
    expect(await send({ action: 'readLaterSavePage', tabId: 8 }, tab)).toMatchObject({ ok: false });
    expect(await send({ action: 'readLaterRemove', urls: [TWO] }, tab)).toMatchObject({ ok: false });
    expect(Object.keys(saved()).sort()).toEqual([ONE, TWO]);
  });

  it('tells a web page whether it is saved, and takes it out for it alone', async () => {
    const { fake, saved, send } = await boot({ pages: [page(ONE, 1), page(TWO, 2)], tabs: [{ id: 7, url: ONE, title: 'One' }] });
    const tab = browserTab({ id: 7, url: ONE, title: 'One' });

    expect(await send({ action: 'readLaterGetPageState' }, tab)).toEqual({ saved: true });
    expect(await send({ action: 'readLaterRemovePage', urls: [TWO] }, tab)).toMatchObject({ ok: true });
    expect(Object.keys(saved())).toEqual([TWO]);
    expect(await send({ action: 'readLaterGetPageState' }, tab)).toEqual({ saved: false });
    const toasts = fake.chrome.scripting.executeScript.mock.calls.map(([injection]) => injectedCommand(injection));
    expect(toasts[toasts.length - 1]).toMatchObject({ type: 'show', error: false });
  });

  it('refuses a browser page and says why', async () => {
    const { saved, send } = await boot({ tabs: [{ id: 7, url: 'chrome://settings/' }] });

    expect(await send({ action: 'readLaterSavePage', tabId: 7 })).toMatchObject({ status: 'invalid', error: true, toastShown: false });
    expect(saved()).toEqual({});
  });
});

describe('reading the saved pages', () => {
  it('opens in place of a New Tab, and counts as opened once shown and loaded', async () => {
    const { fake, saved, held, send } = await boot({ pages: [page(ONE, 1)], tabs: [{ id: 5, url: NEWTAB, active: true }] });

    expect(await send({ action: 'readLaterOpen', url: ONE, windowId: 1 })).toEqual({ ok: true });
    expect(fake.chrome.tabs.update).toHaveBeenCalledWith(5, { url: ONE, active: true });
    expect(saved()[ONE].openedAt).toBe(0);
    fake.chrome.tabs.onUpdated.fire(5, { status: 'complete' }, { id: 5, url: ONE, active: true });
    await settleWorker(30);
    expect(held()).toEqual({ 5: { url: ONE, landedUrl: ONE } });
    expect(saved()[ONE].openedAt).toBeGreaterThan(0);
  });

  it('leaves the page the person is on alone and opens a tab of its own', async () => {
    const { fake, send } = await boot({ pages: [page(ONE, 1)], tabs: [{ id: 5, url: THREE, active: true }] });
    await send({ action: 'readLaterOpen', url: ONE, windowId: 1 });

    expect(fake.chrome.tabs.update).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.create.mock.calls[0][0]).toMatchObject({ url: ONE, active: true });
  });

  it('goes back to the tab that already shows the page', async () => {
    const { fake, saved, send } = await boot({ pages: [page(ONE, 1)], tabs: [{ id: 5, url: THREE, active: true }, { id: 6, url: ONE }] });
    await send({ action: 'readLaterOpen', url: ONE, windowId: 1 });

    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(saved()[ONE].openedAt).toBeGreaterThan(0);
  });

  it('opens ten at a time in one group, and none of them is read until it is shown', async () => {
    const pages = Array.from({ length: 12 }, (_, index) => page(`https://a.example/${index}`, index + 1));
    const { fake, saved, held, send } = await boot({ pages });

    expect(await send({ action: 'readLaterOpenAll', windowId: 1 })).toEqual({ ok: true, openedCount: 10 });
    expect(fake.chrome.tabs.create.mock.calls.every(([properties]) => properties.active === false)).toBe(true);
    expect(fake.chrome.tabs.group.mock.calls[0][0].tabIds).toHaveLength(10);
    expect(Object.values(saved()).every((item) => item.openedAt === 0)).toBe(true);
    expect(Object.keys(held())).toHaveLength(10);
    expect(await send({ action: 'readLaterOpenAll', windowId: 1 })).toEqual({ ok: true, openedCount: 2 });
    expect(await send({ action: 'readLaterOpenAll', windowId: 1 })).toEqual({ ok: false, openedCount: 0 });
  });

  it('finishes a page and goes on with the next in the same tab', async () => {
    const { fake, saved, send } = await boot({
      pages: [page(ONE, 3), page(TWO, 2), page(THREE, 1)],
      tabs: [{ id: 5, url: ONE, active: true }]
    });

    expect(await send({ action: 'readLaterNext', url: ONE, tabId: 5 })).toEqual({ ok: true, nextUrl: TWO });
    expect(fake.chrome.tabs.update).toHaveBeenCalledWith(5, { url: TWO, active: true });
    expect(Object.keys(saved()).sort()).toEqual([TWO, THREE].sort());
  });

  it('removes, restores and puts back to unread', async () => {
    const { fake, saved, send } = await boot({
      pages: [page(ONE, 3, Date.now())],
      tabs: [{ id: 5, url: ONE, active: true }],
      session: { [readLaterTabs.key]: { 5: { url: ONE, landedUrl: ONE } } }
    });
    const before = saved()[ONE];
    await send({ action: 'readLaterRemove', urls: [ONE] });
    expect(saved()).toEqual({});
    await send({ action: 'readLaterRestore', pages: [before] });
    expect(saved()).toEqual({ [ONE]: before });
    await send({ action: 'readLaterMarkUnread', url: ONE });
    expect(saved()[ONE].openedAt).toBe(0);
    // Looking at the same tab again does not count.
    fake.chrome.tabs.onActivated.fire({ tabId: 5, windowId: 1 });
    await settleWorker(30);
    expect(saved()[ONE].openedAt).toBe(0);
  });

  it('does not write the list as the worker starts when nothing expired', async () => {
    const { fake } = await boot({ pages: [page(ONE, 1)] });

    const written = fake.chrome.storage.local.set.mock.calls.flatMap(([items]) => Object.keys(items));
    expect(written).not.toContain(readLaterPages.key);
  });

  it('drops pages opened a week ago as the worker starts, and keeps unread ones', async () => {
    const { saved } = await boot({ pages: [page(ONE, 1), page(TWO, 1, Date.now() - OPENED_PAGE_LIFETIME_MS - 1000)] });

    expect(Object.keys(saved())).toEqual([ONE]);
  });
});
