// Lumno's items in the browser's page context menu: each follows its own
// setting and the language picked in Lumno.
import type { Setting } from '../domain/settings/define';
import { language } from '../domain/settings/locale';
import type { SettingsStore } from '../platform/settings-store';
import { translate } from './page-toast';
import type { PageToasts } from './page-toast';

interface ContextMenuItem {
  id: string;
  contexts: ['page'] | ['link'];
  title: { key: string; fallback: string };
  // The links a link item shows on; every one without it.
  targetUrlPatterns?: string[];
}

interface ContextMenuItemsOptions {
  chromeApi: typeof chrome;
  settingsStore: SettingsStore;
  toasts: Pick<PageToasts, 'getMessages'>;
  // Whether the items are in the menu.
  enabled: Setting<boolean>;
  items: readonly ContextMenuItem[];
}

interface ContextMenuItems {
  start(): void;
  sync(): Promise<void>;
}

// Lumno saves http and https pages; browser pages never show the items.
const WEB_URL_PATTERNS: readonly string[] = Object.freeze(['http://*/*', 'https://*/*']);

function createContextMenuItems(options: ContextMenuItemsOptions): ContextMenuItems {
  const { chromeApi, settingsStore, toasts, enabled, items } = options;
  let chain: Promise<unknown> = Promise.resolve();

  function getLastError(): chrome.runtime.LastError | null {
    return chromeApi.runtime && chromeApi.runtime.lastError ? chromeApi.runtime.lastError : null;
  }

  // One that is already gone is fine.
  function removeItem(menus: typeof chrome.contextMenus, item: ContextMenuItem): Promise<void> {
    return new Promise((resolve) => {
      menus.remove(item.id, () => {
        getLastError();
        resolve();
      });
    });
  }

  function putItem(menus: typeof chrome.contextMenus, item: ContextMenuItem, title: string): Promise<void> {
    const properties = {
      title,
      contexts: item.contexts,
      documentUrlPatterns: WEB_URL_PATTERNS.slice(),
      ...(item.targetUrlPatterns ? { targetUrlPatterns: item.targetUrlPatterns } : {})
    };
    return new Promise((resolve) => {
      menus.update(item.id, properties, () => {
        if (!getLastError()) {
          resolve();
          return;
        }
        menus.create({ id: item.id, ...properties }, () => {
          const error = getLastError();
          if (error) console.warn('[Lumno] Could not create a page menu item.', item.id, error.message);
          resolve();
        });
      });
    });
  }

  // Context menu items outlive the worker, so this updates each item and
  // creates it only when it is missing, or removes it while the person has
  // turned it off.
  async function syncItems(): Promise<void> {
    const menus = chromeApi.contextMenus;
    if (!menus) return;
    await settingsStore.ready;
    if (!settingsStore.get(enabled)) {
      await Promise.all(items.map((item) => removeItem(menus, item)));
      return;
    }
    const messages = await toasts.getMessages();
    for (const item of items) {
      await putItem(menus, item, translate(messages, item.title.key, item.title.fallback));
    }
  }

  // One sync at a time, so turning the items off and on quickly ends with
  // the menu matching the last value.
  function sync(): Promise<void> {
    const job = chain.catch(() => {}).then(syncItems);
    chain = job;
    return job;
  }

  return {
    start() {
      settingsStore.subscribe([language, enabled], () => {
        sync().catch(() => {});
      });
      sync().catch(() => {});
    },
    sync
  };
}

export { WEB_URL_PATTERNS, createContextMenuItems };
export type { ContextMenuItem, ContextMenuItems };
