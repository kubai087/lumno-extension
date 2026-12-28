// The search input's mode controller: site search and local scope
// prefixes, the tab hint for site search, the placeholder and caret color
// per mode, and the cached provider icons the prefixes show.
import { siteThemeEvents } from '../../shared/favicon/theme-caches';
import type { SiteSearchProvider } from '../../domain/search/types';
import type { Suggestion } from '../../shared/react/search/suggestion-list/types';
import * as SEARCH_INPUT_MODE from '../../shared/search/search-input-mode';
import type { InputModeConfig } from '../../shared/search/input-mode/controller-types';
import type { InputModeTheme } from '../../shared/search/input-mode/types';
import type { FormatMessage, ShowToast, Translate } from '../newtab-types';
import type { RenderSuggestions } from './search-types';
import type { FaviconUrlResolver } from '../../domain/favicon/resolver';
import type { SiteSearchIconCache } from '../../shared/search/site-search-icon-cache';
import { searchResultDisplayLimit, searchResultPriority, searchResultSourceTypes, siteSearchIconCache as siteSearchIconCacheSetting } from '../../domain/settings/search';
import { newtabOpenInNewTab } from '../../domain/settings/newtab-page';
import { overlayTabPriority } from '../../domain/settings/overlay-panel';
import type { SettingsStore } from '../../platform/settings-store';
import type { SuggestionsController } from './suggestions-controller';
import type { SearchQuery } from '../../shared/search-panel/search-query';
import type { SearchMode } from '../../shared/search-panel/search-mode';
import type { SearchResults } from '../../shared/search-panel/search-results';
import { getSiteSearchDisplayName, getSiteSearchPrefixText } from '../../shared/search-panel/labels';
import type { SurfaceLocale } from '../../shared/i18n/surface-locale';
import type { SearchModeMenuOrder } from '../../shared/search-panel/mode-menu-order';
import type { SearchModeActions } from '../../shared/search-panel/mode-actions';
import type { SearchModeMenu } from '../../shared/search-panel/mode-menu';
import type { SearchBoxParts } from './search-box-parts';

// Width the clear button adds left of the close-other-tabs button: 30px button + 6px gap.
const SEARCH_CLEAR_BUTTON_INSET = 36;

// An option the input mode controller is handed as it is.
type ModeOption<K extends keyof InputModeConfig> = NonNullable<InputModeConfig[K]>;


interface SearchModeControllerDeps {
  modeActions: SearchModeActions<SiteSearchProvider>;
  locale: Pick<SurfaceLocale, 'store' | 't' | 'formatMessage'>;
  searchResults: SearchResults<Suggestion>;
  searchMode: SearchMode<SiteSearchProvider>;
  searchQuery: SearchQuery;
  settings: Pick<SettingsStore, 'getStored' | 'include' | 'subscribe'>;
  requestSuggestions: SuggestionsController['requestSuggestions'];
  renderSuggestions: RenderSuggestions;
  searchInput: HTMLInputElement;
  getThemeForMode: ModeOption<'getThemeForMode'>;
  defaultTheme: ModeOption<'defaultTheme'>;
  defaultAccentColor: ModeOption<'defaultAccentColor'>;
  parseCssColor: ModeOption<'parseCssColor'>;
  rgbToCss: ModeOption<'rgbToCss'>;
  isNewtabDarkMode: ModeOption<'isDarkMode'>;
  getProviderIcon: ModeOption<'getProviderIcon'>;
  getPageFaviconUrlResolver(): Pick<FaviconUrlResolver, 'getProviderFaviconUrl'>;
  getProviderFaviconPageUrl(provider: SiteSearchProvider | null | undefined): string;
  getProviderThemeHost: ModeOption<'getProviderThemeHost'>;
  // The theme a provider's icon gives its prefix, once worked out.
  getThemeForProvider(provider: SiteSearchProvider): Promise<InputModeTheme | null | undefined>;
  attachInputModeFaviconData: ModeOption<'attachFaviconData'>;
  formatMessage: FormatMessage;
  bookmarkCursorTooltipController: ModeOption<'modeMenuCursorTooltipController'>;
  modeMenu: SearchModeMenu;
  menuOrder: SearchModeMenuOrder;
  showToast: ShowToast;
  t: Translate;
  hideToast(): void;
  setSearchScopeIconEnabled(enabled: boolean): void;
  syncSearchModeMenuResultOffset(): void;
  siteSearchIconCache: Pick<SiteSearchIconCache, 'applyStored' | 'load'>;
  searchBox: Pick<SearchBoxParts, 'inputParts' | 'mountModeController'>;
  suggestionsContainer: HTMLElement;
}

function createSearchModeController(deps: SearchModeControllerDeps): void {
  const {
    suggestionsContainer,
    searchBox,
    modeActions,
    locale,
    searchResults,
    searchMode,
    searchQuery,
    requestSuggestions,
    settings,
    renderSuggestions,
    searchInput,
    getThemeForMode,
    defaultTheme,
    defaultAccentColor,
    parseCssColor,
    rgbToCss,
    isNewtabDarkMode,
    getProviderIcon,
    getPageFaviconUrlResolver,
    getProviderFaviconPageUrl,
    getProviderThemeHost,
    getThemeForProvider,
    attachInputModeFaviconData,
    formatMessage,
    bookmarkCursorTooltipController,
    modeMenu,
    menuOrder,
    showToast,
    t,
    hideToast,
    setSearchScopeIconEnabled,
    syncSearchModeMenuResultOffset,
    siteSearchIconCache
  } = deps;


  // The search box exists before this module is created.
  const inputParts = searchBox.inputParts;
  if (!inputParts) {
    throw new Error('Search input unavailable');
  }

  void settings.include([searchResultPriority, searchResultSourceTypes, searchResultDisplayLimit, overlayTabPriority, newtabOpenInNewTab])
    .then(() => {
      if (searchQuery.text) {
        renderSuggestions(searchResults.lastResponse, searchQuery.text);
      }
    });
  const defaultPlaceholder = searchInput.placeholder;
  const defaultCaretColor = searchInput.style.caretColor || '#7DB7FF';
  const inputModePrefixTransition = 'opacity 140ms cubic-bezier(0.22, 1, 0.36, 1), transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, color 140ms ease';
  const modeController = SEARCH_INPUT_MODE.createInputModeController(inputParts, {
    surface: 'newtab',
    prefixTransition: inputModePrefixTransition,
    getDefaultPlaceholder: () => t('search_placeholder', defaultPlaceholder),
    defaultCaretColor,
    modeBadgeElement: inputParts.modeBadge,
    rightReserveBase: 100,
    rightAnchorOffset: 88,
    getExtraRightInset: () => (inputParts.syncClearAction() ? SEARCH_CLEAR_BUTTON_INSET : 0),
    baseInputPaddingLeft: 44,
    getThemeForMode,
    defaultTheme,
    defaultAccentColor,
    parseCssColor,
    rgbToCss,
    isDarkMode: isNewtabDarkMode,
    getProviderIcon,
    resolveProviderIconUrl: (provider, iconUrl) => getPageFaviconUrlResolver().getProviderFaviconUrl(
      getProviderFaviconPageUrl(provider), iconUrl
    ),
    getProviderThemeHost,
    getThemeForProvider,
    getSiteSearchPrefixText: (provider) => getSiteSearchPrefixText(locale, provider),
    getSiteSearchDisplayName: (provider) => getSiteSearchDisplayName(locale, provider),
    attachFaviconData: attachInputModeFaviconData,
    formatMessage,
    modeMenuCursorTooltipController: bookmarkCursorTooltipController,
    getModeMenuItems: modeMenu.getItems,
    onModeMenuSelect: modeMenu.select,
    onModeMenuReorder: menuOrder.reorder,
    onModeMenuGroupMove: menuOrder.moveGroup,
    onModeMenuHistory: menuOrder.step,
    onModeTagRemovalConfirmation: () => {
      showToast(t(
        'search_scope_remove_confirmation',
        'Press Backspace again to remove the scope.'
      ));
    },
    onModeTagRemovalConfirmationReset: hideToast,
    onModeTagActiveChange: (active) => {
      setSearchScopeIconEnabled(!active);
    },
    onModeMenuLayoutChange: syncSearchModeMenuResultOffset,
    isTabHintSuppressed: () => Boolean(searchMode.site || searchMode.local)
  });
  searchBox.mountModeController(modeController);
  syncSearchModeMenuResultOffset();
  if (typeof window.ResizeObserver === 'function') {
    const searchModeMenuResultResizeObserver = new window.ResizeObserver(
      syncSearchModeMenuResultOffset
    );
    searchModeMenuResultResizeObserver.observe(suggestionsContainer);
  }
  // Draws the active site search's prefix again, once its icon is read or its
  // name changes with the language.
  function redrawActiveProviderPrefix(): void {
    if (!searchMode.site) {
      return;
    }
    const activeProvider = searchMode.site;
    modeActions.setSiteSearchPrefix(activeProvider, defaultTheme);
    getThemeForProvider(activeProvider).then((theme) => {
      if (searchMode.site === activeProvider) {
        modeActions.setSiteSearchPrefix(activeProvider, theme);
      }
    }).catch(() => {});
  }
  void siteSearchIconCache.load().then(redrawActiveProviderPrefix);
  // Icons another page stored redraw the prefix, the mode menu and the
  // suggestions.
  settings.subscribe(siteSearchIconCacheSetting, () => {
    siteSearchIconCache.applyStored(settings.getStored(siteSearchIconCacheSetting));
    redrawActiveProviderPrefix();
    modeController.refreshModeMenu();
    if (searchQuery.text) {
      requestSuggestions(searchQuery.text, { immediate: true });
    }
  });

  // The tag may be there before the page's language is.
  locale.store.subscribe(redrawActiveProviderPrefix);

  // The site search tag takes its site's theme when that theme changes.
  siteThemeEvents.on('changed', ({ host, theme }) => {
    if (searchMode.site && getProviderThemeHost(searchMode.site) === host) {
      modeActions.setSiteSearchPrefix(searchMode.site, theme);
    }
  });
}


export { createSearchModeController };
export type { SearchModeControllerDeps };
