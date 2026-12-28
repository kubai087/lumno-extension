// Opening a bookmark folder's links in a new tab group.
import type { BookmarkTabGroupReply } from '../domain/messages';

// A bookmark tree node's fields the helpers read.
interface BookmarkNodeLike {
  url?: string;
  title?: string;
  children?: BookmarkNodeLike[];
}

// The callback-style extension API the helpers use.
interface BookmarkTabGroupChromeApi {
  bookmarks?: { getSubTree?(id: string, callback: (nodes: BookmarkNodeLike[]) => void): void };
  tabs?: {
    create?(createProperties: chrome.tabs.CreateProperties, callback: (tab: chrome.tabs.Tab) => void): void;
    group?(options: { tabIds: [number, ...number[]]; groupId?: number }, callback: (groupId: number) => void): void;
  };
  tabGroups?: { update?(groupId: number, updateProperties: { title: string }, callback: () => void): void };
  runtime?: { lastError?: { message?: string } | null };
}

// The callable API once checked.
interface ReadyChromeApi extends BookmarkTabGroupChromeApi {
  bookmarks: { getSubTree(id: string, callback: (nodes: BookmarkNodeLike[]) => void): void };
  tabs: {
    create(createProperties: chrome.tabs.CreateProperties, callback: (tab: chrome.tabs.Tab) => void): void;
    group(options: { tabIds: [number, ...number[]]; groupId?: number }, callback: (groupId: number) => void): void;
  };
  tabGroups: { update(groupId: number, updateProperties: { title: string }, callback: () => void): void };
}

// What opening and grouping tabs needs of it.
type TabGroupApi = Pick<ReadyChromeApi, 'tabs' | 'tabGroups' | 'runtime'>;

// Where the opened tabs go.
interface TabPosition {
  windowId?: number;
  // Where the first tab goes; the rest follow it.
  insertIndex?: number;
}

// A tab that opened, and the link it was opened for.
type OpenedTab = chrome.tabs.Tab & { id: number; requestedUrl: string };

interface BookmarkTabGroupOptions extends TabPosition {
  folderId?: unknown;
  title?: unknown;
}

interface BookmarkTabGroupResult extends BookmarkTabGroupReply {
  requestedCount: number;
  openedCount: number;
  failedCount: number;
  groupId: number | null;
  reason: string;
}

// Every link under a node, depth first, without javascript: bookmarklets.
function collectBookmarkUrls(node: BookmarkNodeLike | null | undefined, collected?: string[]): string[] {
  const urls = Array.isArray(collected) ? collected : [];
  if (!node) {
    return urls;
  }
  const url = node.url ? String(node.url).trim() : '';
  if (url && !/^javascript:/i.test(url)) {
    urls.push(url);
  }
  const children = Array.isArray(node.children) ? node.children : [];
  children.forEach((child) => collectBookmarkUrls(child, urls));
  return urls;
}

function getLastErrorMessage(chromeApi: Pick<BookmarkTabGroupChromeApi, 'runtime'>, fallback: string): string {
  const runtime = chromeApi && chromeApi.runtime;
  return runtime && runtime.lastError
    ? String(runtime.lastError.message || fallback)
    : '';
}

function isReady(chromeApi: BookmarkTabGroupChromeApi): chromeApi is ReadyChromeApi {
  return Boolean(chromeApi.bookmarks && typeof chromeApi.bookmarks.getSubTree === 'function' &&
    chromeApi.tabs && typeof chromeApi.tabs.create === 'function' && typeof chromeApi.tabs.group === 'function' &&
    chromeApi.tabGroups && typeof chromeApi.tabGroups.update === 'function');
}

function getBookmarkSubTree(chromeApi: ReadyChromeApi, folderId: string): Promise<BookmarkNodeLike | null> {
  return new Promise((resolve, reject) => {
    try {
      chromeApi.bookmarks.getSubTree(folderId, (nodes) => {
        const error = getLastErrorMessage(
          chromeApi,
          'bookmark-folder-unavailable'
        );
        if (error) {
          reject(new Error(error));
          return;
        }
        resolve(Array.isArray(nodes) && nodes.length > 0 ? nodes[0] : null);
      });
    } catch (error) {
      reject(error);
    }
  });
}

function createBackgroundTab(chromeApi: Pick<TabGroupApi, 'tabs' | 'runtime'>, createProperties: chrome.tabs.CreateProperties): Promise<chrome.tabs.Tab | null> {
  return new Promise((resolve) => {
    try {
      chromeApi.tabs.create(createProperties, (tab) => {
        const error = getLastErrorMessage(chromeApi, 'tab-create-failed');
        if (error || !tab || typeof tab.id !== 'number') {
          resolve(null);
          return;
        }
        resolve(tab);
      });
    } catch (_error) {
      resolve(null);
    }
  });
}

function createTabGroup(chromeApi: TabGroupApi, tabIds: [number, ...number[]], intoGroupId?: number): Promise<number> {
  return new Promise((resolve, reject) => {
    try {
      chromeApi.tabs.group(intoGroupId === undefined ? { tabIds } : { tabIds, groupId: intoGroupId }, (groupId) => {
        const error = getLastErrorMessage(chromeApi, 'tab-group-failed');
        if (error || typeof groupId !== 'number') {
          reject(new Error(error || 'tab-group-failed'));
          return;
        }
        resolve(groupId);
      });
    } catch (error) {
      reject(error);
    }
  });
}

function updateTabGroupTitle(chromeApi: TabGroupApi, groupId: number, title: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    try {
      chromeApi.tabGroups.update(groupId, { title }, () => {
        const error = getLastErrorMessage(
          chromeApi,
          'tab-group-title-failed'
        );
        if (error) {
          reject(new Error(error));
          return;
        }
        resolve(true);
      });
    } catch (error) {
      reject(error);
    }
  });
}

function createResult(overrides: Partial<BookmarkTabGroupResult>): BookmarkTabGroupResult {
  return Object.assign({
    ok: false,
    requestedCount: 0,
    openedCount: 0,
    failedCount: 0,
    groupId: null,
    reason: ''
  }, overrides || {});
}

async function readFolder(
  chromeApi: ReadyChromeApi,
  folderId: string
): Promise<{ node: BookmarkNodeLike } | { reason: string }> {
  try {
    const node = await getBookmarkSubTree(chromeApi, folderId);
    return node ? { node } : { reason: 'bookmark-folder-unavailable' };
  } catch (error) {
    return { reason: error instanceof Error && error.message ? error.message : 'bookmark-folder-unavailable' };
  }
}

// Opens the links in order, in the background, at the position asked.
async function openBackgroundTabs(
  chromeApi: Pick<TabGroupApi, 'tabs' | 'runtime'>,
  urls: readonly string[],
  options: TabPosition
): Promise<OpenedTab[]> {
  const windowId = Number(options.windowId);
  const insertIndex = Number(options.insertIndex);
  const openedTabs: OpenedTab[] = [];
  for (let index = 0; index < urls.length; index += 1) {
    const createProperties: chrome.tabs.CreateProperties = {
      url: urls[index],
      active: false
    };
    if (Number.isFinite(windowId)) {
      createProperties.windowId = windowId;
    }
    if (Number.isFinite(insertIndex)) {
      createProperties.index = Math.max(0, insertIndex + index);
    }
    const tab = await createBackgroundTab(chromeApi, createProperties);
    const tabId = tab && tab.id;
    if (tab && typeof tabId === 'number') {
      openedTabs.push({ ...tab, id: tabId, requestedUrl: urls[index] });
    }
  }
  return openedTabs;
}

// Groups the opened tabs under the title, or adds them to a group that is
// already open; the reason says what failed.
async function groupTabs(
  chromeApi: TabGroupApi,
  tabIds: readonly number[],
  title: string,
  intoGroupId?: number
): Promise<{ groupId: number | null; reason: string }> {
  let groupId: number | null = null;
  try {
    const [first, ...others] = tabIds;
    groupId = await createTabGroup(chromeApi, [first, ...others], intoGroupId);
    if (intoGroupId === undefined) await updateTabGroupTitle(chromeApi, groupId, title);
    return { groupId, reason: '' };
  } catch (error) {
    return { groupId, reason: error instanceof Error && error.message ? error.message : 'tab-group-failed' };
  }
}

// The bookmark and tab group APIs this needs, or why they are unavailable.
function readyApi(chromeApi: BookmarkTabGroupChromeApi | null | undefined): ReadyChromeApi | string {
  if (!chromeApi || !chromeApi.bookmarks || typeof chromeApi.bookmarks.getSubTree !== 'function') {
    return 'bookmarks-api-unavailable';
  }
  return isReady(chromeApi) ? chromeApi : 'tab-group-api-unavailable';
}

async function openBookmarkFolderInNewTabGroup(
  chromeApi: BookmarkTabGroupChromeApi | null | undefined,
  rawOptions: BookmarkTabGroupOptions | null | undefined
): Promise<BookmarkTabGroupResult> {
  const options = rawOptions && typeof rawOptions === 'object'
    ? rawOptions
    : {};
  const folderId = String(options.folderId || '').trim();
  if (!folderId) {
    return createResult({ reason: 'invalid-folder-id' });
  }
  const api = readyApi(chromeApi);
  if (typeof api === 'string') {
    return createResult({ reason: api });
  }

  const folder = await readFolder(api, folderId);
  if ('reason' in folder) {
    return createResult({ reason: folder.reason });
  }
  const folderNode = folder.node;

  const urls = collectBookmarkUrls(folderNode);
  const requestedCount = urls.length;
  if (!requestedCount) {
    return createResult({ reason: 'empty-folder' });
  }

  const openedTabs = await openBackgroundTabs(api, urls, options);
  const openedCount = openedTabs.length;
  const failedCount = requestedCount - openedCount;
  if (!openedTabs.length) {
    return createResult({
      requestedCount,
      failedCount,
      reason: 'tab-create-failed'
    });
  }

  const grouped = await groupTabs(api, openedTabs.map((tab) => tab.id), String(options.title || folderNode.title || '').trim());
  if (grouped.reason) {
    return createResult({ requestedCount, openedCount, failedCount, groupId: grouped.groupId, reason: grouped.reason });
  }
  const groupId = grouped.groupId;
  return createResult({
    ok: failedCount === 0,
    requestedCount,
    openedCount,
    failedCount,
    groupId,
    reason: failedCount > 0 ? 'partial-tab-create-failure' : ''
  });
}

export { collectBookmarkUrls, groupTabs, openBackgroundTabs, openBookmarkFolderInNewTabGroup };
export type { BookmarkNodeLike, BookmarkTabGroupChromeApi, BookmarkTabGroupOptions, BookmarkTabGroupResult };
