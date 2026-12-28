// The read later list: pages saved to read once, kept by address. A page is
// unread until it was shown to the person from the list; it then stays for a
// week in case it was only glanced at, and goes by itself after that. An
// unread page never goes by itself.

interface ReadLaterPage {
  url: string;
  title: string;
  addedAt: number;
  // When the page was shown from the list; 0 while it is unread.
  openedAt: number;
}

// The stored list, by address, so each page syncs on its own.
type ReadLaterPages = Record<string, ReadLaterPage>;

const MAX_READ_LATER_PAGES = 500;
const MAX_URL_LENGTH = 4096;
const MAX_TITLE_LENGTH = 300;
const OPENED_PAGE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
// How many tabs one "open all" may open.
const READ_LATER_OPEN_LIMIT = 10;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// The address a page is kept under, or '' for one that cannot be saved.
function getReadLaterUrl(value: unknown): string {
  try {
    const url = new URL(String(value || '').trim());
    const saves = (url.protocol === 'http:' || url.protocol === 'https:') && url.href.length <= MAX_URL_LENGTH;
    return saves ? url.href : '';
  } catch (_error) {
    return '';
  }
}

function readTime(value: unknown): number {
  const time = Number(value);
  return Number.isFinite(time) && time > 0 ? Math.round(time) : 0;
}

function readTitle(value: unknown, url: string): string {
  const title = String(value || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
  return title || url;
}

function readPage(value: unknown): ReadLaterPage | null {
  if (!isRecord(value)) return null;
  const url = getReadLaterUrl(value.url);
  return url
    ? { url, title: readTitle(value.title, url), addedAt: readTime(value.addedAt), openedAt: readTime(value.openedAt) }
    : null;
}

function toRecord(pages: readonly ReadLaterPage[]): ReadLaterPages {
  return Object.fromEntries(pages.map((page) => [page.url, page]));
}

// The stored list; past the limit the newest pages stay.
function normalizeReadLaterPages(value: unknown): ReadLaterPages {
  if (!isRecord(value)) return {};
  const pages = Object.values(value).map(readPage).filter((page): page is ReadLaterPage => page !== null);
  return toRecord(pages.length > MAX_READ_LATER_PAGES
    ? pages.sort((a, b) => b.addedAt - a.addedAt).slice(0, MAX_READ_LATER_PAGES)
    : pages);
}

function isExpired(page: ReadLaterPage, now: number): boolean {
  return page.openedAt > 0 && now - page.openedAt >= OPENED_PAGE_LIFETIME_MS;
}

// The list without the pages whose week is over; the same object when none is.
function dropExpiredPages(pages: ReadLaterPages, now: number): ReadLaterPages {
  const list = Object.values(pages);
  const kept = list.filter((page) => !isExpired(page, now));
  return kept.length === list.length ? pages : toRecord(kept);
}

// A page opened from the list, by the tab it was opened in.
interface ReadLaterTab {
  // The saved address.
  url: string;
  // Where it led once loaded, which a redirect changes; '' until then.
  landedUrl: string;
}

type ReadLaterTabs = Record<string, ReadLaterTab>;

interface ReadLaterList {
  // The last saved first.
  unread: ReadLaterPage[];
  // The last opened first.
  opened: ReadLaterPage[];
}

function listReadLaterPages(pages: ReadLaterPages, now: number): ReadLaterList {
  const list = Object.values(pages).filter((page) => !isExpired(page, now));
  return {
    unread: list.filter((page) => !page.openedAt).sort((a, b) => b.addedAt - a.addedAt || a.url.localeCompare(b.url)),
    opened: list.filter((page) => page.openedAt).sort((a, b) => b.openedAt - a.openedAt || a.url.localeCompare(b.url))
  };
}

// Saving a page again brings it back to the top, unread.
function addReadLaterPage(
  pages: ReadLaterPages,
  page: { url: string; title?: string },
  now: number
): { status: 'added' | 'limit' | 'invalid'; pages: ReadLaterPages } {
  const url = getReadLaterUrl(page.url);
  if (!url) return { status: 'invalid', pages };
  const current = dropExpiredPages(pages, now);
  const saved = Object.hasOwn(current, url) ? current[url] : null;
  if (!saved && Object.keys(current).length >= MAX_READ_LATER_PAGES) return { status: 'limit', pages };
  const title = String(page.title || '').trim() ? readTitle(page.title, url) : (saved ? saved.title : url);
  return { status: 'added', pages: { ...current, [url]: { url, title, addedAt: now, openedAt: 0 } } };
}

function removeReadLaterPages(pages: ReadLaterPages, urls: readonly string[]): ReadLaterPages {
  const removed = new Set(urls);
  return toRecord(Object.values(pages).filter((page) => !removed.has(page.url)));
}

// openedAt 0 puts a page back among the unread ones.
function markReadLaterPage(pages: ReadLaterPages, url: string, openedAt: number): ReadLaterPages {
  return Object.hasOwn(pages, url) ? { ...pages, [url]: { ...pages[url], openedAt } } : pages;
}

// The unread page to go on with after `url`: the one below it in the list,
// or the first one.
function getNextReadLaterPage(pages: ReadLaterPages, url: string, now: number): ReadLaterPage | null {
  const others = listReadLaterPages(pages, now).unread.filter((page) => page.url !== url);
  const current = Object.hasOwn(pages, url) ? pages[url] : null;
  return (current && others.find((page) => page.addedAt <= current.addedAt)) || others[0] || null;
}

function withoutHash(url: string): string {
  return url.split('#', 1)[0];
}

// Whether the tab still shows the page the list opened in it.
function isReadLaterTabOnPage(entry: ReadLaterTab, tabUrl: string): boolean {
  return !entry.landedUrl || withoutHash(entry.landedUrl) === withoutHash(tabUrl);
}

// The saved page a tab shows: the one the list opened in it, or the one saved
// under its address.
function findReadLaterPageInTab(
  pages: ReadLaterPages,
  tabs: ReadLaterTabs,
  tab: { id?: number; url?: string } | null | undefined
): ReadLaterPage | null {
  if (!tab) return null;
  const tabUrl = String(tab.url || '');
  const entry = typeof tab.id === 'number' && Object.hasOwn(tabs, tab.id) ? tabs[tab.id] : null;
  const url = entry && isReadLaterTabOnPage(entry, tabUrl) ? entry.url : getReadLaterUrl(tabUrl);
  return url && Object.hasOwn(pages, url) ? pages[url] : null;
}

// The unread pages no tab holds yet: what the next "open all" opens.
function listUnopenedReadLaterPages(pages: ReadLaterPages, tabs: ReadLaterTabs, now: number): ReadLaterPage[] {
  const held = new Set(Object.values(tabs).map((entry) => entry.url));
  return listReadLaterPages(pages, now).unread.filter((page) => !held.has(page.url));
}

function samePage(a: ReadLaterPage | undefined, b: ReadLaterPage | undefined): boolean {
  return a === b || Boolean(a && b && a.title === b.title && a.addedAt === b.addedAt && a.openedAt === b.openedAt);
}

// One page both devices hold a version of, against the version they shared.
function mergePage(
  base: ReadLaterPage | undefined,
  local: ReadLaterPage | undefined,
  remote: ReadLaterPage | undefined
): ReadLaterPage | undefined {
  if (samePage(local, base)) return remote;
  if (samePage(remote, base)) return local;
  if (!local || !remote) {
    // Removed on one side: it stays gone unless the other saved it again.
    const kept = local || remote;
    return kept && (!base || kept.addedAt > base.addedAt) ? kept : undefined;
  }
  if (local.addedAt !== remote.addedAt) return local.addedAt > remote.addedAt ? local : remote;
  return local.openedAt >= remote.openedAt ? local : remote;
}

// Two devices' lists, merged page by page, so nothing is left for the person
// to settle.
function mergeReadLaterPages(base: unknown, local: unknown, remote: unknown): ReadLaterPages {
  const before = normalizeReadLaterPages(base);
  const mine = normalizeReadLaterPages(local);
  const theirs = normalizeReadLaterPages(remote);
  const merged = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
    .map((url) => mergePage(before[url], mine[url], theirs[url]))
    .filter((page): page is ReadLaterPage => page !== undefined);
  return normalizeReadLaterPages(toRecord(merged));
}

export {
  MAX_READ_LATER_PAGES,
  OPENED_PAGE_LIFETIME_MS,
  READ_LATER_OPEN_LIMIT,
  addReadLaterPage,
  dropExpiredPages,
  findReadLaterPageInTab,
  getNextReadLaterPage,
  getReadLaterUrl,
  isReadLaterTabOnPage,
  listReadLaterPages,
  listUnopenedReadLaterPages,
  markReadLaterPage,
  mergeReadLaterPages,
  normalizeReadLaterPages,
  removeReadLaterPages
};
export type { ReadLaterList, ReadLaterPage, ReadLaterPages, ReadLaterTab, ReadLaterTabs };
