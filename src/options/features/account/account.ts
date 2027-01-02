// The Account tab's two cards, browser sync and WebDAV, and its reset row.
// Each card keeps its own state and hands over its model; this owns the
// models the tab draws, and redraws them when the language or what they
// report on changes.
import { BROWSER_SYNC_KEYS, BROWSER_SYNC_SETTINGS, syncMeta, webdavStatus } from '../../../domain/settings';
import { newtabShortcutsLocalOverflow } from '../../../domain/settings/newtab-shortcuts';
import type { ProviderStorageRuntime } from '../../../platform/settings-storage';
import type { SettingsStore } from '../../../platform/settings-store';
import { createStore } from '../../../shared/state/store';
import type { Store } from '../../../shared/state/store';
import { refreshSyncNowTooltip } from '../../dom/sync-now-tooltip';
import { createSyncSection, type SyncSectionOptions } from '../../options-sync-section';
import type { GetMessage } from '../../options-types';
import type { AccountTabHandlers, BrowserSyncCardModel, SettingsResetRowModel, WebDavCardModel } from '../../react/account-tab';
import { createController as createWebDavController, type WebDavControllerOptions } from '../../webdav-options';
import type { SurfaceLocale } from '../../../shared/i18n/surface-locale';

interface AccountState {
  // Null until each card has reported its first model.
  browserSync: BrowserSyncCardModel | null;
  webdav: WebDavCardModel | null;
  reset: SettingsResetRowModel;
}

interface AccountDeps {
  sync: Omit<SyncSectionOptions, 'onRender' | 'refreshSyncNowTooltip'>;
  webdav: Omit<WebDavControllerOptions, 'onRender'>;
  settingsStore: Pick<SettingsStore, 'subscribe'>;
  locale: Pick<SurfaceLocale, 'store'>;
  // Puts every setting back to its default.
  resetSettings(): Promise<void>;
  // Refreshes an element's floating tooltip while it shows.
  showTooltipFor(target: HTMLElement): void;
}

function getResetModel(getMessage: GetMessage): SettingsResetRowModel {
  return {
    title: getMessage('settings_reset_title', 'Reset settings'),
    description: getMessage('settings_reset_desc', 'Puts every setting back to its default. What you added stays, such as shortcuts, site searches, wallpapers and read later pages.'),
    actionLabel: getMessage('settings_reset_action', 'Reset'),
    confirmCopy: {
      message: getMessage('settings_reset_confirm', 'Reset every setting? This can’t be undone, and devices that sync with this one are reset too. To keep a copy, export your settings first.'),
      messageKey: 'settings_reset_confirm',
      confirmLabel: getMessage('settings_reset_action', 'Reset'),
      confirmLabelKey: 'settings_reset_action',
      cancelLabel: getMessage('confirm_cancel', 'Cancel')
    }
  };
}

class Account {
  readonly store: Store<AccountState>;
  readonly handlers: AccountTabHandlers;
  private readonly syncSection: ReturnType<typeof createSyncSection>;
  private readonly webdav: ReturnType<typeof createWebDavController>;

  constructor(deps: AccountDeps) {
    const { getMessage, showToast } = deps.sync;
    this.store = createStore<AccountState>({ browserSync: null, webdav: null, reset: getResetModel(getMessage) });
    this.syncSection = createSyncSection({
      ...deps.sync,
      onRender: (browserSync) => this.store.setState({ browserSync }),
      refreshSyncNowTooltip: () => refreshSyncNowTooltip(document, deps.showTooltipFor)
    });
    this.webdav = createWebDavController({
      ...deps.webdav,
      onRender: (webdav) => this.store.setState({ webdav })
    });
    this.handlers = {
      browserSync: this.syncSection.handlers,
      webdav: { onAction: this.webdav.onAction },
      onReset: () => deps.resetSettings().then(
        () => showToast(getMessage('settings_reset_done', 'Settings reset'), false),
        (error: unknown) => {
          console.warn('[Lumno] Could not reset settings.', error);
          showToast(getMessage('toast_error', 'Something went wrong. Please try again.'), true);
        }
      )
    };
    const refreshSync = () => this.syncSection.refreshSyncStatus();
    deps.settingsStore.subscribe(webdavStatus, refreshSync);
    deps.settingsStore.subscribe([syncMeta, ...BROWSER_SYNC_SETTINGS], refreshSync);
    deps.settingsStore.subscribe(newtabShortcutsLocalOverflow, () => this.syncSection.refreshShortcutSyncSummary());
    deps.locale.store.subscribe(() => {
      this.store.setState({ reset: getResetModel(getMessage) });
      this.webdav.render();
      refreshSync();
    });
  }

  // Once the provider area is known: settings older versions kept only on
  // this device move into browser sync, and the status reads them.
  start(providerStorage: Pick<ProviderStorageRuntime, 'ready'>): void {
    void providerStorage.ready.then(() => {
      this.syncSection.migrateStorageIfNeeded(BROWSER_SYNC_KEYS.slice());
      this.syncSection.refreshSyncStatus();
    });
  }
}

export { Account };
export type { AccountState };
