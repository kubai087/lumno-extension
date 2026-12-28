// Read later outside its list: the page and link items of the browser's
// context menu, what the page says once something is saved, and the tab
// events that tell which pages were read.
import { MAX_READ_LATER_PAGES } from '../../domain/read-later';
import { readLaterMenuEnabled } from '../../domain/settings/read-later';
import type { ReadLaterSaveResult } from '../../domain/messages';
import type { SettingsStore } from '../../platform/settings-store';
import { WEB_URL_PATTERNS, createContextMenuItems } from '../context-menu-items';
import { translate } from '../page-toast';
import type { PageToast, PageToasts } from '../page-toast';
import type { ReadLaterService } from './service';

interface ReadLaterControllerOptions {
  chromeApi: typeof chrome;
  settingsStore: SettingsStore;
  toasts: PageToasts;
  service: ReadLaterService;
}

interface ReadLaterController {
  start(): void;
  // Saves the page a tab shows and says so in it; a caller that tells
  // failures itself leaves them out of the page.
  saveTab(tab: chrome.tabs.Tab | null, showsErrors: boolean): Promise<ReadLaterSaveResult>;
  // Takes out the page a tab shows and says so in it.
  removeTab(tab: chrome.tabs.Tab | null): Promise<boolean>;
  handleMenuClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab | undefined): Promise<ReadLaterSaveResult | null>;
}

const PAGE_MENU_ITEM_ID = 'lumno-read-later-page';
const LINK_MENU_ITEM_ID = 'lumno-read-later-link';

// Runs in the page, serialized on its own: the text of the link that was
// right-clicked. The browser tells only its address, and a card often holds
// several links to one page, so the longest short text is its title.
function readLinkText(url: string): string {
  const texts = Array.from(document.links)
    .filter((link) => link.href === url)
    .map((link) => (link.textContent || link.getAttribute('aria-label') || link.title || '').replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 0 && text.length <= 200);
  return texts.sort((a, b) => b.length - a.length)[0] || '';
}

function createReadLaterController(options: ReadLaterControllerOptions): ReadLaterController {
  const { chromeApi, settingsStore, toasts, service } = options;

  const menuItems = createContextMenuItems({
    chromeApi,
    settingsStore,
    toasts,
    enabled: readLaterMenuEnabled,
    items: [{
      id: PAGE_MENU_ITEM_ID,
      contexts: ['page'],
      title: { key: 'context_menu_read_later_page', fallback: 'Read this page later' }
    }, {
      id: LINK_MENU_ITEM_ID,
      contexts: ['link'],
      title: { key: 'context_menu_read_later_link', fallback: 'Read this link later' },
      targetUrlPatterns: WEB_URL_PATTERNS.slice()
    }]
  });

  async function describe(status: ReadLaterSaveResult['status']): Promise<PageToast> {
    const messages = await toasts.getMessages();
    if (status === 'added') return { message: translate(messages, 'read_later_added', 'Added to Read later') };
    if (status === 'limit') {
      return {
        message: translate(messages, 'read_later_limit_reached', 'Read later holds up to {count} pages. Remove some first.', { count: MAX_READ_LATER_PAGES }),
        error: true
      };
    }
    return {
      message: status === 'invalid'
        ? translate(messages, 'read_later_unsupported', 'This page can’t be saved for later')
        : translate(messages, 'toast_error', 'Action failed. Try again.'),
      error: true
    };
  }

  // A saved page says so in its own toast.
  async function save(
    page: { url: string; title: string },
    tab: chrome.tabs.Tab | null | undefined,
    isTabPage: boolean,
    showsErrors: boolean
  ): Promise<ReadLaterSaveResult> {
    const status = await service.save(page, isTabPage ? tab : null).catch((error: unknown) => {
      console.warn('[Lumno] Could not save the page for later.', error);
      return 'failed' as const;
    });
    const toast = await describe(status);
    const toastShown = !toast.error || showsErrors ? await toasts.show(tab ? tab.id : null, toast) : false;
    return { status, message: toast.message, error: toast.error === true, toastShown };
  }

  async function removeTab(tab: chrome.tabs.Tab | null): Promise<boolean> {
    const messages = await toasts.getMessages();
    const removed = await service.findSaved(tab).then(async (url) => {
      if (url) await service.remove([url]);
      return true;
    }, () => false).catch(() => false);
    await toasts.show(tab ? tab.id : null, removed
      ? { message: translate(messages, 'read_later_removed', 'Removed from Read later') }
      : { message: translate(messages, 'toast_error', 'Action failed. Try again.'), error: true });
    return removed;
  }

  function readLinkTitle(url: string, tab: chrome.tabs.Tab | undefined, frameId: number | undefined): Promise<string> {
    const tabId = tab ? tab.id : undefined;
    if (!chromeApi.scripting || typeof tabId !== 'number') return Promise.resolve('');
    return chromeApi.scripting.executeScript({
      target: { tabId, ...(typeof frameId === 'number' ? { frameIds: [frameId] } : {}) },
      func: readLinkText,
      args: [url]
    }).then((results) => {
      const text: unknown = Array.isArray(results) && results[0] ? results[0].result : '';
      return typeof text === 'string' ? text : '';
    }, () => '');
  }

  async function handleMenuClick(info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab | undefined): Promise<ReadLaterSaveResult | null> {
    if (info.menuItemId === PAGE_MENU_ITEM_ID) {
      return save({ url: String((tab && tab.url) || info.pageUrl || ''), title: String((tab && tab.title) || '') }, tab, true, true);
    }
    if (info.menuItemId === LINK_MENU_ITEM_ID) {
      const url = String(info.linkUrl || '');
      return save({ url, title: await readLinkTitle(url, tab, info.frameId) }, tab, false, true);
    }
    return null;
  }

  function followTabs(tabs: typeof chrome.tabs): void {
    const settle = (tabId: number): void => {
      service.settleTab(tabId).catch(() => {});
    };
    tabs.onActivated?.addListener((info) => settle(info.tabId));
    tabs.onUpdated?.addListener((tabId, changeInfo) => {
      if (changeInfo && changeInfo.status === 'complete') settle(tabId);
    });
    tabs.onRemoved?.addListener((tabId) => {
      service.forgetTab(tabId).catch(() => {});
    });
    tabs.onReplaced?.addListener((addedTabId, removedTabId) => {
      service.replaceTab(addedTabId, removedTabId).catch(() => {});
    });
  }

  return {
    start() {
      if (chromeApi.contextMenus) {
        chromeApi.contextMenus.onClicked.addListener((info, tab) => {
          void handleMenuClick(info, tab);
        });
        menuItems.start();
      }
      if (chromeApi.tabs) followTabs(chromeApi.tabs);
      service.prune().catch(() => {});
    },
    saveTab: (tab, showsErrors) => save({ url: String((tab && tab.url) || ''), title: String((tab && tab.title) || '') }, tab, true, showsErrors),
    removeTab,
    handleMenuClick
  };
}

export { LINK_MENU_ITEM_ID, PAGE_MENU_ITEM_ID, createReadLaterController, readLinkText };
export type { ReadLaterController };
