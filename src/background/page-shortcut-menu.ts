// The page context menu item that adds the page it was opened on to the
// New Tab shortcuts, saved the same way the New Tab saves one: browser sync
// first, this device's overflow record for whatever does not fit.
import { getSiteDisplayName } from '../domain/site-display-name';
import { isRecord } from '../platform/storage-call';
import { createShortcutListStorage } from '../platform/shortcut-list-storage';
import type { ShortcutListStorage } from '../platform/shortcut-list-storage';
import type { SettingsStore } from '../platform/settings-store';
import type { PageShortcutResult } from '../domain/messages';
import { webdavStatus } from '../domain/settings/sync-state';
import type { ProviderStorageRuntime } from '../platform/settings-storage';
import { pageShortcutMenuEnabled } from '../domain/settings/newtab-shortcuts';
import { DEFAULT_MAX_SHORTCUTS } from '../domain/shortcuts/constants';
import { createShortcutRecord, isShortcutFolder } from '../domain/shortcuts/normalize';
import { createContextMenuItems } from './context-menu-items';
import type { ContextMenuItems } from './context-menu-items';
import { translate } from './page-toast';
import type { PageToast, PageToasts, WorkerMessages } from './page-toast';

interface PageShortcutMenuOptions {
  chrome?: typeof chrome;
  // The worker's settings, for the menu switch and the WebDAV status.
  settingsStore: SettingsStore;
  provider: ProviderStorageRuntime;
  toasts: PageToasts;
}

interface PageToShortcut {
  url: string;
  title: string;
}

type AddStatus = PageShortcutResult['status'];

interface AddResult {
  status: AddStatus;
  // The shortcut did not fit browser sync and stays on this device.
  localOnly?: boolean;
}

interface PageShortcutMenu {
  start(): void;
  syncMenu(): Promise<void>;
  handleClick(info: chrome.contextMenus.OnClickData | null | undefined, tab: chrome.tabs.Tab | undefined): Promise<AddResult | null>;
  addTabPage(tab: chrome.tabs.Tab | null): Promise<PageShortcutResult>;
  // A page kept elsewhere in Lumno; the caller tells the result.
  addPage(page: PageToShortcut): Promise<PageShortcutResult>;
  showToast(tabId: unknown, toast: PageToast | null | undefined): Promise<boolean>;
}

const MENU_ITEM_ID = 'lumno-add-page-shortcut';

// What the menu works with, and the adds waiting their turn.
interface PageShortcutMenuContext {
  readonly chromeApi: typeof chrome;
  readonly settingsStore: SettingsStore;
  readonly shortcutList: ShortcutListStorage;
  readonly toasts: PageToasts;
  readonly menuItems: ContextMenuItems;
  chain: Promise<unknown>;
}

function getShortcutTitle(ctx: PageShortcutMenuContext, url: string, pageTitle: string, messages: WorkerMessages): string {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch (_error) {
    host = '';
  }
  const name = getSiteDisplayName(host, pageTitle, {
    getBrandName(brandHost: string, fallback: string): string {
      if (brandHost === 'mp.weixin.qq.com') return translate(messages, 'site_brand_wechat_official', fallback);
      if (brandHost === 'weibo.com') return translate(messages, 'site_search_name_weibo', fallback);
      return fallback;
    }
  });
  return name || pageTitle || host;
}

async function isWebDavSyncEnabled(ctx: PageShortcutMenuContext): Promise<boolean> {
  await ctx.settingsStore.ready;
  const status = ctx.settingsStore.get(webdavStatus);
  return isRecord(status) && status.enabled === true;
}

// Adds the page to the end of the last group, as the New Tab does for a
// site added from its context menus.
async function addPage(ctx: PageShortcutMenuContext, page: PageToShortcut, messages: WorkerMessages): Promise<AddResult> {
  const { state } = await ctx.shortcutList.read();
  const shortcut = createShortcutRecord({
    title: getShortcutTitle(ctx, page.url, page.title, messages),
    url: page.url
  });
  if (!shortcut) return { status: 'invalid' };
  const shortcutUrl = isShortcutFolder(shortcut) ? '' : shortcut.url;
  if (state.items.some((item) => !isShortcutFolder(item) && item.url === shortcutUrl)) return { status: 'exists' };
  if (state.items.length >= DEFAULT_MAX_SHORTCUTS) return { status: 'limit' };
  const groupId = state.groups.length ? state.groups[state.groups.length - 1].id : '';
  const nextState = {
    groups: state.groups,
    items: [...state.items, groupId ? { ...shortcut, groupId } : shortcut],
    migratedAt: state.migratedAt
  };
  const result = await ctx.shortcutList.write(nextState);
  return { status: 'added', localOnly: result.localOnlyIds.includes(shortcut.id) };
}

async function describeResult(ctx: PageShortcutMenuContext, result: AddResult, messages: WorkerMessages): Promise<PageToast> {
  if (result.status === 'exists') {
    return { message: translate(messages, 'newtab_shortcuts_already_added', 'Already in shortcuts') };
  }
  if (result.status === 'limit') {
    return {
      message: translate(messages, 'newtab_shortcuts_limit_reached', 'You can add up to {count} shortcuts.', {
        count: DEFAULT_MAX_SHORTCUTS
      }),
      error: true
    };
  }
  if (result.status !== 'added') {
    return { message: translate(messages, 'toast_error', 'Action failed. Try again.'), error: true };
  }
  // With WebDAV on, a shortcut past the browser's sync space still
  // reaches other devices, so there is nothing to warn about.
  if (result.localOnly && !(await isWebDavSyncEnabled(ctx))) {
    return {
      message: translate(messages,
        'newtab_shortcuts_sync_limit_reached',
        'Shortcuts exceed the browser’s sync space, so new ones stay on this device. Turn on WebDAV in Settings to sync them too.'
      ),
      duration: 5200
    };
  }
  return { message: translate(messages, 'page_shortcut_added', 'Added to Lumno New Tab shortcuts') };
}

// One add at a time, so two quick adds both land. Resolves to the result
// and the message that describes it.
function enqueueAdd(ctx: PageShortcutMenuContext, page: PageToShortcut): Promise<{ result: AddResult; toast: PageToast }> {
  const job = ctx.chain.catch(() => {}).then(async () => {
    const messages = await ctx.toasts.getMessages();
    const result = await addPage(ctx, page, messages).catch((error: unknown): AddResult => {
      console.warn('[Lumno] Could not add the page to shortcuts.', error);
      return { status: 'failed' };
    });
    return { result, toast: await describeResult(ctx, result, messages) };
  });
  ctx.chain = job;
  return job;
}

function handleClick(ctx: PageShortcutMenuContext, info: chrome.contextMenus.OnClickData | null | undefined, tab: chrome.tabs.Tab | undefined): Promise<AddResult | null> {
  if (!info || info.menuItemId !== MENU_ITEM_ID) return Promise.resolve(null);
  const page = {
    url: String(info.pageUrl || (tab && tab.url) || ''),
    title: String((tab && tab.title) || '')
  };
  const tabId = tab && typeof tab.id === 'number' ? tab.id : null;
  return enqueueAdd(ctx, page).then(async ({ result, toast }) => {
    await ctx.toasts.show(tabId, toast);
    return result;
  });
}

async function addListedPage(ctx: PageShortcutMenuContext, page: PageToShortcut): Promise<PageShortcutResult & Pick<PageToast, 'duration'>> {
  if (!/^https?:\/\//i.test(page.url)) return { status: 'invalid', message: '', error: true, toastShown: false };
  const { result, toast } = await enqueueAdd(ctx, page);
  return { status: result.status, message: toast.message, error: toast.error === true, toastShown: false, duration: toast.duration };
}

// From the toolbar popup: a page that was added (or already there) says so
// in the page's top toast; the popup shows failures itself.
function addTabPage(ctx: PageShortcutMenuContext, tab: chrome.tabs.Tab | null): Promise<PageShortcutResult> {
  return addListedPage(ctx, { url: String((tab && tab.url) || ''), title: String((tab && tab.title) || '') }).then(async (result) => ({
    ...result,
    toastShown: tab && !result.error ? await ctx.toasts.show(tab.id, { message: result.message, duration: result.duration }) : false
  }));
}

function start(ctx: PageShortcutMenuContext): void {
  if (!ctx.chromeApi.contextMenus) return;
  ctx.chromeApi.contextMenus.onClicked.addListener((info, tab) => {
    handleClick(ctx, info, tab);
  });
  ctx.menuItems.start();
}

function createController(options: PageShortcutMenuOptions): PageShortcutMenu {
  const chromeApi = options.chrome || globalThis.chrome;
  const toasts = options.toasts;
  const ctx: PageShortcutMenuContext = {
    chromeApi,
    settingsStore: options.settingsStore,
    shortcutList: createShortcutListStorage({ chromeApi, provider: options.provider }),
    toasts,
    menuItems: createContextMenuItems({
      chromeApi,
      settingsStore: options.settingsStore,
      toasts,
      enabled: pageShortcutMenuEnabled,
      items: [{
        id: MENU_ITEM_ID,
        contexts: ['page'],
        title: { key: 'context_menu_add_page_shortcut', fallback: 'Add to Lumno New Tab shortcuts' }
      }]
    }),
    chain: Promise.resolve()
  };
  return {
    start: () => start(ctx),
    syncMenu: () => ctx.menuItems.sync(),
    handleClick: (info, tab) => handleClick(ctx, info, tab),
    addTabPage: (tab) => addTabPage(ctx, tab),
    addPage: (page) => addListedPage(ctx, page),
    showToast: (tabId, toast) => toasts.show(tabId, toast)
  };
}

export { MENU_ITEM_ID, createController };
export type { AddResult, PageShortcutMenu, PageShortcutMenuOptions };
