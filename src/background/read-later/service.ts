// The read later list in the worker, the one place that changes it: saving
// pages, opening them, telling which were read, and removing them. Changes
// run one after another, so two quick ones both land.
import {
  READ_LATER_OPEN_LIMIT,
  addReadLaterPage,
  dropExpiredPages,
  findReadLaterPageInTab,
  getNextReadLaterPage,
  getReadLaterUrl,
  isReadLaterTabOnPage,
  listUnopenedReadLaterPages,
  markReadLaterPage,
  normalizeReadLaterPages,
  removeReadLaterPages
} from '../../domain/read-later';
import type { ReadLaterPage, ReadLaterPages, ReadLaterTabs } from '../../domain/read-later';
import { readLaterPages, readLaterTabs } from '../../domain/settings/read-later';
import type { SettingsStore } from '../../platform/settings-store';
import type { ReadLaterSaveResult } from '../../domain/messages';

type SaveStatus = ReadLaterSaveResult['status'];

// The tab actions the list needs, over the browser's.
interface ReadLaterTabActions {
  // Null for a tab that has gone.
  get(tabId: number): Promise<chrome.tabs.Tab | null>;
  getActive(windowId: number | undefined): Promise<chrome.tabs.Tab | null>;
  findByUrl(url: string): Promise<chrome.tabs.Tab | null>;
  // Brings the tab and its window to the front.
  show(tab: chrome.tabs.Tab): Promise<boolean>;
  navigate(tabId: number, url: string): Promise<boolean>;
  // A new tab where the person's settings put one.
  create(url: string, sourceTab: chrome.tabs.Tab | null, active: boolean): Promise<chrome.tabs.Tab | null>;
  // Tabs in the background, grouped under the list's name; answers each
  // tab's id, or null where one did not open.
  createGroup(urls: readonly string[], windowId: number | undefined): Promise<Array<number | null>>;
  isNewtab(tab: chrome.tabs.Tab): boolean;
}

interface ReadLaterServiceOptions {
  settingsStore: SettingsStore;
  tabs: ReadLaterTabActions;
  now?: () => number;
}

interface ReadLaterOpenOptions {
  windowId?: number;
  background?: boolean;
  // In a new tab even from a New Tab, which the page otherwise replaces.
  newTab?: boolean;
}

interface ReadLaterService {
  save(page: { url: string; title?: string }, tab?: chrome.tabs.Tab | null): Promise<SaveStatus>;
  // The address the tab's page is saved under, or ''.
  findSaved(tab: chrome.tabs.Tab | null): Promise<string>;
  open(url: string, options?: ReadLaterOpenOptions): Promise<boolean>;
  // Resolves to how many tabs opened.
  openAll(windowId?: number): Promise<number>;
  remove(urls: readonly string[]): Promise<void>;
  restore(pages: unknown): Promise<void>;
  markUnread(url: string): Promise<void>;
  // Resolves to the next page's address, or '' at the end of the list.
  finishAndOpenNext(url: string, tabId: number): Promise<string>;
  // Removes the opened pages whose week is over.
  prune(): Promise<void>;
  // A tab came to the front or finished loading.
  settleTab(tabId: number): Promise<void>;
  forgetTab(tabId: number): Promise<void>;
  replaceTab(addedTabId: number, removedTabId: number): Promise<void>;
}

function isWebUrl(url: string | undefined): url is string {
  return /^https?:\/\//i.test(String(url || ''));
}

// The list's storage and tabs, and the changes waiting their turn.
interface ReadLaterContext {
  readonly settingsStore: SettingsStore;
  readonly tabs: ReadLaterTabActions;
  readonly now: () => number;
  chain: Promise<unknown>;
}

const getPages = (ctx: ReadLaterContext): ReadLaterPages => ctx.settingsStore.get(readLaterPages);
const getTabs = (ctx: ReadLaterContext): ReadLaterTabs => ctx.settingsStore.get(readLaterTabs);

function enqueue<T>(ctx: ReadLaterContext, change: () => Promise<T>): Promise<T> {
  const job = ctx.chain.catch(() => {}).then(async () => {
    await ctx.settingsStore.ready;
    return change();
  });
  ctx.chain = job;
  return job;
}

// A list that could not be read must not be replaced by an empty one.
async function setPages(ctx: ReadLaterContext, pages: ReadLaterPages): Promise<void> {
  if (!ctx.settingsStore.isRead(readLaterPages)) throw new Error('read-later-unavailable');
  await ctx.settingsStore.set(readLaterPages, dropExpiredPages(pages, ctx.now()));
}

// Writes only when a page's week is over: the worker prunes as it starts,
// when another part of Lumno may be writing the list.
async function prunePages(ctx: ReadLaterContext): Promise<void> {
  const pages = getPages(ctx);
  if (dropExpiredPages(pages, ctx.now()) !== pages) await setPages(ctx, pages);
}

function setTabs(ctx: ReadLaterContext, tabs: ReadLaterTabs): Promise<void> {
  return ctx.settingsStore.set(readLaterTabs, tabs);
}

function trackTab(ctx: ReadLaterContext, tabId: number, url: string): Promise<void> {
  return setTabs(ctx, { ...getTabs(ctx), [tabId]: { url, landedUrl: '' } });
}

// Lets go of the tabs the pages were opened in.
async function forgetPages(ctx: ReadLaterContext, urls: readonly string[]): Promise<void> {
  const entries = Object.entries(getTabs(ctx));
  const kept = entries.filter(([, entry]) => !urls.includes(entry.url));
  if (kept.length !== entries.length) await setTabs(ctx, Object.fromEntries(kept));
}

function hasLoadedWebPage(tab: chrome.tabs.Tab | null): tab is chrome.tabs.Tab & { url: string } {
  return Boolean(tab && tab.status === 'complete' && !tab.pendingUrl && isWebUrl(tab.url));
}

// The page as its loaded tab leaves it: a link saved without its text gets
// the page's own title, and a page the person is looking at counts as opened.
function readFromTab(page: ReadLaterPage, tab: chrome.tabs.Tab, now: number): ReadLaterPage {
  const title = page.title === page.url && tab.title && !isWebUrl(tab.title) ? tab.title : page.title;
  const openedAt = tab.active && !page.openedAt ? now : page.openedAt;
  return title === page.title && openedAt === page.openedAt ? page : { ...page, title, openedAt };
}

// Once a tab opened from the list has loaded and the person is looking at
// it, its page counts as opened. Tabs left in the background do not.
async function settle(ctx: ReadLaterContext, tabId: number): Promise<void> {
  const entry = getTabs(ctx)[tabId];
  if (!entry) return;
  const tab = await ctx.tabs.get(tabId);
  if (!hasLoadedWebPage(tab) || !isReadLaterTabOnPage(entry, tab.url)) return;
  if (!entry.landedUrl) await setTabs(ctx, { ...getTabs(ctx), [tabId]: { url: entry.url, landedUrl: tab.url } });
  const page = getPages(ctx)[entry.url];
  const read = page ? readFromTab(page, tab, ctx.now()) : page;
  if (read !== page) await setPages(ctx, { ...getPages(ctx), [page.url]: read });
}

// The tab that already shows the page, wherever it is.
async function findOpenTab(ctx: ReadLaterContext, url: string): Promise<chrome.tabs.Tab | null> {
  for (const [id, entry] of Object.entries(getTabs(ctx))) {
    if (entry.url !== url) continue;
    const tab = await ctx.tabs.get(Number(id));
    if (tab && isReadLaterTabOnPage(entry, String(tab.url || ''))) return tab;
  }
  return ctx.tabs.findByUrl(url);
}

async function navigateTab(ctx: ReadLaterContext, tabId: number, url: string): Promise<boolean> {
  if (!await ctx.tabs.navigate(tabId, url)) return false;
  await trackTab(ctx, tabId, url);
  return true;
}

async function openNewTab(ctx: ReadLaterContext, url: string, sourceTab: chrome.tabs.Tab | null, active: boolean): Promise<boolean> {
  const created = await ctx.tabs.create(url, sourceTab, active);
  if (!created || typeof created.id !== 'number') return false;
  await trackTab(ctx, created.id, url);
  return true;
}

// A New Tab, or the tab the list's page is being read in, takes the next
// page in its place.
function canReplacePage(ctx: ReadLaterContext, tab: chrome.tabs.Tab & { id: number }): boolean {
  const entry = getTabs(ctx)[tab.id];
  return ctx.tabs.isNewtab(tab) || Boolean(entry && isReadLaterTabOnPage(entry, String(tab.url || '')));
}

function hasId(tab: chrome.tabs.Tab | null): tab is chrome.tabs.Tab & { id: number } {
  return Boolean(tab && typeof tab.id === 'number');
}

// Shows an open tab again, or loads the page.
async function openInFront(ctx: ReadLaterContext, url: string, { windowId, newTab }: ReadLaterOpenOptions): Promise<boolean> {
  const openTab = await findOpenTab(ctx, url);
  if (hasId(openTab)) {
    if (!getTabs(ctx)[openTab.id]) await trackTab(ctx, openTab.id, url);
    const shown = await ctx.tabs.show(openTab);
    await settle(ctx, openTab.id);
    return shown;
  }
  const activeTab = await ctx.tabs.getActive(windowId);
  return !newTab && hasId(activeTab) && canReplacePage(ctx, activeTab)
    ? navigateTab(ctx, activeTab.id, url)
    : openNewTab(ctx, url, activeTab, true);
}

async function savePage(ctx: ReadLaterContext, page: { url: string; title?: string }, tab: chrome.tabs.Tab | null | undefined): Promise<SaveStatus> {
  // A page read from the list may have been redirected: it is saved again
  // under the address it already has.
  const saved = findReadLaterPageInTab(getPages(ctx), getTabs(ctx), tab);
  const url = saved ? saved.url : getReadLaterUrl(page.url);
  const result = addReadLaterPage(getPages(ctx), { url, title: page.title }, ctx.now());
  if (result.status !== 'added') return result.status;
  await setPages(ctx, result.pages);
  await forgetPages(ctx, [url]);
  return 'added';
}

async function openPage(ctx: ReadLaterContext, url: string, options: ReadLaterOpenOptions): Promise<boolean> {
  const page = getPages(ctx)[url];
  if (!page) return false;
  if (options.background) return openNewTab(ctx, url, await ctx.tabs.getActive(options.windowId), false);
  const opened = await openInFront(ctx, url, options);
  // Coming back to an opened page starts its week again.
  if (opened && page.openedAt) await setPages(ctx, markReadLaterPage(getPages(ctx), url, ctx.now()));
  return opened;
}

async function openNextPages(ctx: ReadLaterContext, windowId: number | undefined): Promise<number> {
  const pages = listUnopenedReadLaterPages(getPages(ctx), getTabs(ctx), ctx.now()).slice(0, READ_LATER_OPEN_LIMIT);
  if (!pages.length) return 0;
  const tabIds = await ctx.tabs.createGroup(pages.map((page) => page.url), windowId);
  const opened: ReadLaterTabs = {};
  pages.forEach((page, index) => {
    const tabId = tabIds[index];
    if (typeof tabId === 'number') opened[tabId] = { url: page.url, landedUrl: '' };
  });
  await setTabs(ctx, { ...getTabs(ctx), ...opened });
  return Object.keys(opened).length;
}

async function removePages(ctx: ReadLaterContext, urls: readonly string[]): Promise<void> {
  await setPages(ctx, removeReadLaterPages(getPages(ctx), urls));
  await forgetPages(ctx, urls);
}

async function finishAndOpenNext(ctx: ReadLaterContext, url: string, tabId: number): Promise<string> {
  const next = getNextReadLaterPage(getPages(ctx), url, ctx.now());
  // The page goes only once the next one is on its way.
  if (next && !await navigateTab(ctx, tabId, next.url)) throw new Error('tab-missing');
  await removePages(ctx, [url]);
  return next ? next.url : '';
}

// A page saved again since stays as it is now.
async function restorePages(ctx: ReadLaterContext, pages: unknown): Promise<void> {
  const list: unknown[] = Array.isArray(pages) ? pages : [];
  const restored = normalizeReadLaterPages(Object.fromEntries(list.map((page, index) => [String(index), page])));
  await setPages(ctx, { ...restored, ...getPages(ctx) });
}

async function moveTab(ctx: ReadLaterContext, tabId: number, toTabId?: number): Promise<void> {
  const { [tabId]: entry, ...others } = getTabs(ctx);
  if (entry) await setTabs(ctx, toTabId === undefined ? others : { ...others, [toTabId]: entry });
}

function createReadLaterService(options: ReadLaterServiceOptions): ReadLaterService {
  const ctx: ReadLaterContext = {
    settingsStore: options.settingsStore,
    tabs: options.tabs,
    now: options.now || (() => Date.now()),
    chain: Promise.resolve()
  };
  return {
    save: (page, tab) => enqueue(ctx, () => savePage(ctx, page, tab)),
    findSaved: (tab) => enqueue(ctx, async () => {
      const page = findReadLaterPageInTab(getPages(ctx), getTabs(ctx), tab);
      return page ? page.url : '';
    }),
    open: (url, openOptions = {}) => enqueue(ctx, () => openPage(ctx, url, openOptions)),
    openAll: (windowId) => enqueue(ctx, () => openNextPages(ctx, windowId)),
    remove: (urls) => enqueue(ctx, () => removePages(ctx, urls)),
    restore: (pages) => enqueue(ctx, () => restorePages(ctx, pages)),
    markUnread: (url) => enqueue(ctx, async () => {
      await setPages(ctx, markReadLaterPage(getPages(ctx), url, 0));
      // Its tab is let go, or looking at it again would undo this.
      await forgetPages(ctx, [url]);
    }),
    finishAndOpenNext: (url, tabId) => enqueue(ctx, () => finishAndOpenNext(ctx, url, tabId)),
    prune: () => enqueue(ctx, () => prunePages(ctx)),
    settleTab: (tabId) => enqueue(ctx, () => settle(ctx, tabId)),
    forgetTab: (tabId) => enqueue(ctx, () => moveTab(ctx, tabId)),
    replaceTab: (addedTabId, removedTabId) => enqueue(ctx, () => moveTab(ctx, removedTabId, addedTabId))
  };
}

export { createReadLaterService };
export type { ReadLaterService, ReadLaterTabActions };
