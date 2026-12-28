// The read later list's entry: the page the browser's side panel shows, and
// the same page in a tab where there is no side panel. It reads the stored
// list, the language and the tab in front together, then draws once.
import { createElement } from 'react';
import { readLocaleMessages } from '../../domain/locale-messages';
import * as AppearanceSettings from '../../domain/settings/appearance';
import * as PageCacheSettings from '../../domain/settings/page-cache';
import { localeToHtmlLang } from '../../domain/settings/locale';
import { readLaterBookmarkFolder, readLaterPages, readLaterTabs } from '../../domain/settings/read-later';
import { requestBackground } from '../../platform/messaging';
import { getContextSettingsStore } from '../../platform/settings-store';
import { isHtmlElement } from '../../shared/dom-guards';
import { TopToast } from '../../shared/dom/top-toast';
import { SurfaceLocale } from '../../shared/i18n/surface-locale';
import type { LocaleMessages } from '../../shared/i18n/surface-locale';
import { followTheme } from '../../shared/page-theme';
import { PortalHost } from '../../shared/react/portal-host';
import { ensureEmptyStateArtStyles } from '../../shared/ui/empty-state-art';
import * as LumnoTooltip from '../../shared/ui/tooltip';
import '../../shared/icon-style-preload';
import { ReadLaterActions } from '../actions';
import { followActiveTab } from '../active-tab';
import { BookmarkEditor } from '../bookmark-editor';
import { ReadLaterApp } from './root';

const TOAST_MS = 2200;

function createLocale(chromeApi: typeof chrome, settingsStore: ReturnType<typeof getContextSettingsStore>): SurfaceLocale {
  const loadMessages = (name: string): Promise<LocaleMessages> => fetch(chromeApi.runtime.getURL(`_locales/${name}/messages.json`))
    .then((response) => response.json())
    .then((value: unknown) => readLocaleMessages(value));
  const locale = new SurfaceLocale(settingsStore, loadMessages);
  const applyLang = (): void => {
    document.documentElement.lang = localeToHtmlLang(locale.store.getSnapshot().locale);
  };
  locale.store.subscribe(applyLang);
  locale.follow();
  applyLang();
  return locale;
}

// The browser's own icon for a page; Firefox offers none.
function createIconUrl(chromeApi: typeof chrome): (url: string) => string {
  const { permissions } = chromeApi.runtime.getManifest();
  return Array.isArray(permissions) && permissions.includes('favicon')
    ? (url) => chromeApi.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`)
    : () => '';
}

async function start(chromeApi: typeof chrome, host: HTMLElement): Promise<void> {
  const settingsStore = getContextSettingsStore(chromeApi, globalThis);
  const locale = createLocale(chromeApi, settingsStore);
  const [activeTab] = await Promise.all([
    followActiveTab(chromeApi),
    locale.ready,
    settingsStore.include([readLaterPages, readLaterTabs, readLaterBookmarkFolder, AppearanceSettings.themeMode, PageCacheSettings.optionsThemePreload])
  ]);
  followTheme(settingsStore, document, window);
  ensureEmptyStateArtStyles(host);
  const portals = new PortalHost(host);
  const toast = new TopToast(document, window);
  const tooltip = LumnoTooltip.createController({
    portals,
    documentObj: document,
    windowObj: window,
    id: 'x-lumno-read-later-tooltip',
    appendTo: document.body,
    maxWidth: 240
  });
  const showToast = (message: string, options?: { error?: boolean }): void => toast.show(message, TOAST_MS, options);
  const actions = new ReadLaterActions({
    sendMessage: (payload) => requestBackground(chromeApi.runtime, payload),
    getPages: () => settingsStore.get(readLaterPages),
    getWindowId: () => activeTab.getSnapshot().windowId,
    showToast
  }, locale.formatMessage);
  const bookmarks = new BookmarkEditor({
    find: (url) => chromeApi.bookmarks.search({ url }),
    getTree: () => chromeApi.bookmarks.getTree(),
    create: (bookmark) => chromeApi.bookmarks.create(bookmark),
    rename: (id, title) => chromeApi.bookmarks.update(id, { title }),
    move: (id, parentId) => chromeApi.bookmarks.move(id, { parentId }),
    remove: (id) => chromeApi.bookmarks.remove(id),
    getLastFolderId: () => settingsStore.get(readLaterBookmarkFolder),
    setLastFolderId: (id) => settingsStore.set(readLaterBookmarkFolder, id),
    showToast
  }, locale.formatMessage);
  portals.show(host, createElement(ReadLaterApp, {
    settingsStore,
    locale,
    activeTab,
    actions,
    bookmarks,
    tooltips: {
      onShowTooltip: (target: HTMLElement, text: string) => tooltip.show(target, text, { placement: 'top' }),
      onHideTooltip: () => tooltip.hide()
    },
    getIconUrl: createIconUrl(chromeApi)
  }));
}

const chromeApi = globalThis.chrome;
const host = document.getElementById('x-lumno-read-later-root');
if (chromeApi && isHtmlElement(host)) {
  start(chromeApi, host).catch((error) => {
    console.error('[Lumno] The read later list failed to start.', error);
  });
}
