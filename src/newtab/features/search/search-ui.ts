// The search box and what drives it: typing, composition and history, the
// suggestions and their navigation, Enter, Tab and the mode controller,
// site search, the mode commands, the notices and hints shown with the box,
// the box's controls, and the search settings it follows.
import * as LumnoImeKeyGuard from '../../../domain/search/ime-key-guard';
import * as SEARCH_INPUT_HISTORY from '../../../domain/search/search-input-history';
import * as SUGGESTION_NAVIGATION from '../../../shared/search/suggestion-navigation';
import * as NEWTAB_INPUT_FOCUS from '../../input-focus';
import * as NEWTAB_MODE_COMMANDS from '../../mode-commands';
import * as NEWTAB_PAGE_NOTICES from '../../page-notices';
import * as NEWTAB_SEARCH_BOX_CONTROLS from '../../search/search-box-controls';
import * as NEWTAB_SEARCH_BOX from '../../search/search-box';
import { createSearchFocusPress } from '../../search/focus-press';
import * as NEWTAB_SEARCH_INPUT_COMPOSITION from '../../search/search-input-composition';
import * as NEWTAB_SEARCH_MODE_CONTROLLER from '../../search/search-mode-controller';
import * as NEWTAB_SEARCH_NAVIGATION from '../../search/search-navigation';
import { prefillSearchEngine } from '../../../shared/search-panel/search-prefill';
import * as NEWTAB_SEARCH_SETTINGS_SYNC from '../../search/search-settings-sync';
import * as NEWTAB_SITE_SEARCH_RUNTIME from '../../search/site-search-runtime';
import * as NEWTAB_SUGGESTIONS_CONTROLLER from '../../search/suggestions-controller';
import { defaultAccentColor } from '../../../shared/favicon/favicon-theme';
import { getBrandAccentForUrl } from '../../../domain/favicon/brand-accents';
import { parseCssColor, rgbToCss } from '../../../domain/color';
import { numberShortcutInstantEnabled } from '../../../domain/settings';
import type { SuggestionElement } from '../../../shared/react/search/suggestion-list/types';
import { createSearchInput } from '../../../shared/react/search-input';
import { createSettingPort } from '../../../platform/settings-store';
import * as SearchSettings from '../../../domain/settings/search';
import * as BundledIcons from '../../../domain/favicon/shortcut-favicon/bundled-icons';
import { SearchSpaceKey } from '../../../shared/search-panel/space-key';
import { SearchTabKey } from '../../../shared/search-panel/tab-key';
import { createSearchSubmit } from '../../search/search-submit';
import type { PageContext } from '../../app/context';
import type { ServicesPart } from '../shell/services';
import type { BookmarkStorePart } from '../stores/bookmark-store';
import type { ShortcutStorePart } from '../stores/shortcut-store';
import type { NavigationPart } from '../shell/navigation';
import type { BookmarkMenusPart } from '../menus/bookmark-menus';
import type { ShortcutMenusPart } from '../menus/shortcut-menus';
import type { SearchCorePart } from '../sources/search-core';
import type { RecentCorePart } from '../sources/recent-core';
import type { ThemePart } from '../appearance/theme';
import type { LayoutPart } from '../appearance/layout';
import type { TopContentPart } from '../appearance/top-content';
import type { WallpaperPart } from '../appearance/wallpaper';
import type { SectionViewsPart } from '../sections/section-views';

interface SearchUiPartDeps {
  shell: ServicesPart;
  bookmarkStore: BookmarkStorePart;
  shortcutStore: ShortcutStorePart;
  navigation: NavigationPart;
  bookmarkMenus: BookmarkMenusPart;
  shortcutMenus: ShortcutMenusPart;
  searchCore: SearchCorePart;
  recentCore: RecentCorePart;
  theme: ThemePart;
  layout: LayoutPart;
  topContent: TopContentPart;
  wallpaper: WallpaperPart;
  sectionViews: SectionViewsPart;
}

function createSearchUiPart(ctx: PageContext, deps: SearchUiPartDeps) {
  const { formatMessage, locale, preview, root, settings, t } = ctx;
  const bookmarkSection = ctx.structure.bookmark.section;
  const recentSection = ctx.structure.recent.section;
  const searchLayer = ctx.structure.searchLayer;
  const suggestionsContainer = ctx.structure.suggestions.container;
  const {
    appliedTheme,
    bindCursorTooltip,
    bindSearchInputCursorTooltip,
    bookmarkCursorTooltipController,
    copySearchResultUrl,
    filterBlacklistedSuggestions,
    getBrowserPageFaviconUrl,
    getChromeFaviconUrl,
    getPageFaviconCandidateUrl,
    getPageFaviconRenderCandidates,
    getPageFaviconUrlResolver,
    getUrlDisplay,
    hideCursorTooltip,
    hideSearchInputCursorTooltip,
    hideShortcutTooltip,
    hideToast,
    hideTopActionTooltip,
    isLocalNetworkHost,
    limitSuggestionsForDisplay,
    sanitizeDisplayText,
    searchBox,
    shouldBlockFaviconForHost,
    showToast,
    showTopActionTooltip,
    webAppearance
  } = deps.shell;
  const { bookmarkCards, bookmarkParts } = deps.bookmarkStore;
  const { closeShortcutDialog } = deps.shortcutStore;
  const {
    closeFeedbackPopover,
    getFeedbackControl,
    getFeedbackLinks,
    getFeedbackWebLocale,
    getOpenDisposition,
    isFeedbackPopoverOpen,
    navigateToQuery,
    openCommunityQrDialog,
    openFeedbackExternalUrl,
    searchEngine
  } = deps.navigation;
  const { closeBookmarkCascadeMenu, isFolderColorPickerOpen } = deps.bookmarkMenus;
  const { closeShortcutContextMenu } = deps.shortcutMenus;
  const {
    applyMarkVariables,
    applyThemeVariables,
    buildCommandSuggestion,
    buildModeSuggestion,
    buildThemeFromAccent,
    buildPageModeSuggestion,
    commandCatalog,
    createAggregateSearchScopeProvider,
    defaultTheme,
    getCommandMatch,
    getCommandMatches,
    getHostFromUrl,
    getHoverColors,
    getImmediateThemeForSuggestion,
    getNeutralHoverActionColors,
    getNextThemeMode,
    getProviderFaviconPageUrl,
    getProviderIcon,
    getProviderThemeHost,
    getThemeForMode,
    getThemeForProvider,
    getThemeForSuggestion,
    getThemeHostForSuggestion,
    isModeCommand,
    isNewtabDarkMode,
    isSlashCommandInput,
    getPageModeCommand,
    menuOrder,
    modeActions,
    modeMenu,
    openTabs,
    resultActivation,
    searchAutocomplete,
    searchMatching,
    searchMode,
    searchQuery,
    searchResults,
    shouldUseUrlFallbackThemeForSuggestion,
    siteSearchCatalog,
    siteSearchIconCache,
    siteSearchRunner,
    suggestionInputPreview,
    suggestionModifiers,
    suggestionSource,
    urlHighlightTheme
  } = deps.searchCore;
  const { closeRecentContextMenu } = deps.recentCore;
  const {
    applyFallbackIcon,
    applyFaviconOpticalAlignment,
    applyFaviconOpticalShift,
    applyThemeMode,
    attachFaviconData,
    attachFaviconWithFallbacks,
    getScopedThemeMode,
    notices,
    preloadIcon,
    refreshThemeAwareFavicons,
    setFaviconSrcWithAnimation,
    setVisibleThemeMode,
    warmIconCache
  } = deps.theme;
  const {
    applyNewtabShortcutsVisibility,
    initialNewtabInputAutoFocusReadyTask,
    newtabEntryAnimationReadyPromise,
    setSuggestionsVisible,
    syncSearchModeMenuResultOffset,
    updateBookmarkSectionPosition,
    updateSearchEntryLayout
  } = deps.layout;
  const { applyNewtabTopContentVisibility } = deps.topContent;
  const { interruptNewtabEntry, wallpaperRuntime } = deps.wallpaper;
  const {
    bottomDock,
    markRecentDataDirty,
    scheduleBookmarkReloadIfVisible,
    scheduleRecentReloadIfVisible
  } = deps.sectionViews;

  const pageSearchParams = new URLSearchParams(window.location.search || '');
  const suggestionItems: SuggestionElement[] = [];
  const imeKeyGuard = LumnoImeKeyGuard.createImeKeyGuard();
  const searchInputHistoryController =
    SEARCH_INPUT_HISTORY.createSearchInputHistoryController({
      storage: createSettingPort(settings, SearchSettings.searchInputHistory)
    });
  function isImeCompositionEvent(event: KeyboardEvent): boolean {
    return imeKeyGuard.shouldIgnoreKeydown(event);
  }

  suggestionsContainer.addEventListener('wheel', function(event) {
    SUGGESTION_NAVIGATION.preventNumberShortcutWheel(event, suggestionsContainer);
  }, { passive: false });
  document.addEventListener('pointerdown', function() {
    SUGGESTION_NAVIGATION.cancelNumberShortcuts(suggestionsContainer);
  }, true);
  const numberShortcutOptions = {
    onHoldStart: function() {
      showToast(t(
        'search_number_jump_release_hint',
        'Release to show numbers'
      ), false, { duration: 0 });
    },
    onHoldEnd: hideToast,
    instantActive: () => settings.get(numberShortcutInstantEnabled)
  };

  const attachInputModeFaviconData =
    BundledIcons.createSiteSearchProviderIconHydrator(attachFaviconData);

  const tabKey = new SearchTabKey({
    settings,
    query: searchQuery,
    mode: searchMode,
    results: searchResults,
    autocomplete: searchAutocomplete,
    matching: searchMatching,
    catalog: siteSearchCatalog,
    actions: modeActions,
    modeMenu,
    preview: suggestionInputPreview,
    surface: {
      getInput: () => (searchBox.inputParts ? searchBox.inputParts.input : null),
      getModeController: () => searchBox.modeController,
      getSelectedRow: () => (searchResults.selectedIndex >= 0 ? searchResults.rows[searchResults.selectedIndex] || null : null)
    }
  });
  const spaceKey = new SearchSpaceKey({
    settings,
    mode: searchMode,
    results: searchResults,
    autocomplete: searchAutocomplete,
    preview: suggestionInputPreview,
    catalog: siteSearchCatalog,
    actions: modeActions,
    tabKey,
    surface: {
      getInput: () => (searchBox.inputParts ? searchBox.inputParts.input : null),
      getModeController: () => searchBox.modeController,
      isComposing: imeKeyGuard.isComposing,
      isImeSpace: imeKeyGuard.shouldIgnoreSpace
    }
  });

  const { getNextSuggestionIndex } = NEWTAB_SEARCH_NAVIGATION;
  const {
    quickNavigation,
    getDirectUrlSuggestion,
    getPrefilledDirectUrlSuggestion,
    getMatchedOpenTabIdForSuggestion,
    shouldSwitchMatchedTabSuggestion,
    refreshTabsForSearchContext
  } = NEWTAB_SEARCH_NAVIGATION.createSearchNavigation({
    openTabs,
    searchMode,
    searchBox,
    settings,
    formatMessage,
    getPageFaviconCandidateUrl
  });

  const {
    getAutoHighlightIndex,
    activateRenderedSuggestion,
    deleteRenderedHistorySuggestion,
    scrollSelectedSuggestionIntoView,
    refreshTabsIfIdle,
    clearSearchSuggestions,
    dismissSearchSuggestionsFromBackground,
    restoreDismissedSearchSuggestions,
    forgetSuggestionsDismissal,
    renderSuggestions,
    renderPendingSuggestions,
    showSuggestionSnapshot,
    directNavigationSettleController,
    requestSuggestions
  } = NEWTAB_SUGGESTIONS_CONTROLLER.createSuggestionsController({
    appliedTheme,
    openTabs,
    searchBox,
    suggestionSource,
    siteSearchRunner,
    modeActions,
    searchMatching,
    locale,
    searchResults,
    searchMode,
    searchAutocomplete,
    searchQuery,
    settings,
    getPageFaviconCandidateUrl,
    setVisibleThemeMode,
    webAppearance,
    shouldSwitchMatchedTabSuggestion,
    resultActivation,
    navigateToQuery,
    suggestionsContainer,
    suggestionItems,
    refreshTabsForSearchContext,
    isSlashCommandInput,
    isModeCommand,
    getPageModeCommand,
    getScopedThemeMode,
    applyThemeMode,
    getCommandMatches,
    buildModeSuggestion,
    buildPageModeSuggestion,
    buildCommandSuggestion,
    getDirectUrlSuggestion,
    getPrefilledDirectUrlSuggestion,
    quickNavigation,
    siteSearchCatalog,
    searchEngine,
    getProviderIcon,
    formatMessage,
    getMatchedOpenTabIdForSuggestion,
    filterBlacklistedSuggestions,
    getUrlDisplay,
    limitSuggestionsForDisplay,
    t,
    warmIconCache,
    setSuggestionsVisible,
    openCommunityQrDialog
  });

  const { submitSearchQuery } = createSearchSubmit({
    getPrefilledDirectUrlSuggestion,
    quickNavigation,
    shouldSwitchMatchedTabSuggestion,
    siteSearchRunner,
    modeActions,
    searchResults,
    searchMode,
    searchAutocomplete,
    suggestionInputPreview,
    searchQuery,
    settings,
    resultActivation,
    suggestionItems,
    renderSuggestions,
    isSlashCommandInput,
    getCommandMatch,
    isModeCommand,
    getPageModeCommand,
    getNextThemeMode,
    setVisibleThemeMode,
    webAppearance,
    openCommunityQrDialog,
    navigateToQuery,
    searchBox,
    appliedTheme
  });

  const { focusResume } = NEWTAB_SITE_SEARCH_RUNTIME.createSiteSearchRuntime({
    searchBox,
    modeActions,
    searchResults,
    searchMode,
    searchQuery,
    siteSearchCatalog,
    createAggregateSearchScopeProvider,
    showSuggestionSnapshot,
    requestSuggestions,
    settings,
    defaultTheme
  });

  const focusPress = createSearchFocusPress({
    root,
    getInput: () => (searchBox.inputParts ? searchBox.inputParts.input : null)
  });

  const {
    refreshFallbackShortcut,
    handleGlobalTypingFocus
  } = NEWTAB_INPUT_FOCUS.createInputFocus({
    isFolderColorPickerOpen,
    searchBox,
    focusPress,
    settings,
    focusResume,
    refreshTabsIfIdle,
    initialNewtabInputAutoFocusReadyTask,
    isImeCompositionEvent
  });

  const {
    updateModeBadge,
    followPageModes
  } = NEWTAB_MODE_COMMANDS.createModeCommands({
    catalog: commandCatalog,
    webAppearance,
    locale,
    bookmarkParts,
    appliedTheme,
    searchBox,
    preview,
    settings,
    t,
    renderSuggestions,
    applyNewtabTopContentVisibility,
    applyNewtabShortcutsVisibility,
    bookmarkSection,
    recentSection,
    bookmarkCards,
    closeBookmarkCascadeMenu,
    closeShortcutContextMenu,
    closeRecentContextMenu,
    closeShortcutDialog,
    closeWallpaperPanel: wallpaperRuntime.closePanel,
    closeFeedbackPopover,
    hideTopActionTooltip,
    hideShortcutTooltip,
    hideCursorTooltip,
    updateBookmarkSectionPosition,
    updateSearchEntryLayout
  });

  const {
    inputParts,
    searchInput,
    rightIcon,
    setSearchScopeIconEnabled
  } = NEWTAB_SEARCH_BOX.createSearchBox({
    focusPress,
    searchLayer,
    suggestionsContainer,
    suggestionInputPreview,
    searchBox,
    suggestionSource,
    suggestionModifiers,
    modeActions,
    searchResults,
    searchMode,
    searchAutocomplete,
    searchQuery,
    locale,
    settings,
    suggestionItems,
    t,
    formatMessage,
    sanitizeDisplayText,
    shouldBlockFaviconForHost,
    isLocalNetworkHost,
    getHostFromUrl,
    getUrlDisplay,
    getThemeHostForSuggestion,
    getImmediateThemeForSuggestion,
    getThemeForSuggestion,
    shouldUseUrlFallbackThemeForSuggestion,
    getThemeForMode,
    getHoverColors,
    getNeutralHoverActionColors,
    applyThemeVariables,
    applyMarkVariables,
    applyFaviconOpticalAlignment,
    applyFaviconOpticalShift,
    applyFallbackIcon,
    setFaviconSrcWithAnimation,
    attachFaviconWithFallbacks,
    preloadIcon,
    getChromeFaviconUrl,
    getBrowserPageFaviconUrl,
    getPageFaviconRenderCandidates,
    setSuggestionsVisible,
    resultActivation,
    activateRenderedSuggestion,
    deleteRenderedHistorySuggestion,
    copySearchResultUrl,
    showTopActionTooltip,
    hideTopActionTooltip,
    bindCursorTooltip,
    getSearchActionLabel: () => t('action_search', '搜索'),
    getDefaultSearchEngineThemeUrl: () => searchEngine.themeUrl(),
    getBrandAccentForUrl,
    buildThemeFromAccent,
    shouldSwitchMatchedTabSuggestion,
    defaultTheme,
    urlHighlightTheme,
    createSearchInput,
    searchInputHistoryController,
    updateModeBadge,
    imeKeyGuard,
    clearSearchSuggestions,
    isSlashCommandInput,
    renderSuggestions,
    getDirectUrlSuggestion,
    renderPendingSuggestions,
    requestSuggestions,
    isImeCompositionEvent,
    getNextSuggestionIndex,
    getAutoHighlightIndex,
    scrollSelectedSuggestionIntoView,
    submitSearchQuery,
    root,
    dismissSearchSuggestionsFromBackground,
    interruptNewtabEntry,
    handleGlobalTypingFocus,
    refreshFallbackShortcut,
    restoreDismissedSearchSuggestions,
    forgetSuggestionsDismissal,
    handleSearchTabKey: tabKey.handle,
    spaceKey,
    hideSearchInputCursorTooltip,
    modeMenu,
    bindSearchInputCursorTooltip
  });

  const {
    maybeShowFileAccessNotice,
    createNewtabGraphicsNoticeController,
    createNewtabEngagementNoticeController,
    helpCenterAskHintSettled,
    dismissHelpCenterAskHint,
    dismissWebdavFeatureHint
  } = NEWTAB_PAGE_NOTICES.createPageNotices({
    openCommunityQrDialog,
    getFeedbackLinks,
    notices,
    searchBox,
    modeActions,
    locale,
    settings,
    pageSearchParams,
    bottomDock,
    t,
    getOpenDisposition,
    getFeedbackWebLocale,
    isFeedbackPopoverOpen,
    openFeedbackExternalUrl,
    newtabEntryAnimationReadyPromise,
    root,
    siteSearchCatalog
  });

  const {
    followNewtabActionButtonVisibility
  } = NEWTAB_SEARCH_BOX_CONTROLS.createSearchBoxControls({
    getWallpaperControl: wallpaperRuntime.getControlElement,
    getFeedbackControl,
    notices,
    searchBox,
    searchMode,
    settings,
    locale,
    dismissHelpCenterAskHint,
    rightIcon,
    formatMessage,
    dismissWebdavFeatureHint,
    helpCenterAskHintSettled,
    t,
    getOpenDisposition,
    searchInput,
    closeFeedbackPopover,
    closeWallpaperPanel: wallpaperRuntime.closePanel
  });

  NEWTAB_SEARCH_MODE_CONTROLLER.createSearchModeController({
    suggestionsContainer,
    searchBox,
    modeMenu,
    modeActions,
    menuOrder,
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
    showToast,
    t,
    hideToast,
    setSearchScopeIconEnabled,
    syncSearchModeMenuResultOffset,
    siteSearchIconCache
  });

  NEWTAB_SEARCH_INPUT_COMPOSITION.createSearchInputComposition({
    searchBox,
    suggestionSource,
    searchAutocomplete,
    searchResults,
    suggestionInputPreview,
    searchQuery,
    directNavigationSettleController,
    imeKeyGuard,
    clearSearchSuggestions,
    getDirectUrlSuggestion,
    renderPendingSuggestions,
    requestSuggestions
  });

  spaceKey.follow(inputParts.container);
  settings.subscribe(SearchSettings.siteSearchSpaceTriggerEnabled, spaceKey.syncHint);

  // The search shortcut's focus reload brings back the search as it was,
  // with or without a tag.
  const searchPrefillReady = document.documentElement.getAttribute('data-nt-focus-resume') === 'true'
    ? Promise.resolve()
    : prefillSearchEngine({
      settings,
      catalog: siteSearchCatalog,
      mode: searchMode,
      actions: modeActions,
      imeKeyGuard,
      getInput: () => (searchBox.inputParts ? searchBox.inputParts.input : null)
    });

  NEWTAB_SEARCH_SETTINGS_SYNC.createSearchSettingsSync({
    suggestionsContainer,
    searchBox,
    modeActions,
    searchResults,
    searchMode,
    searchQuery,
    settings,
    searchEngine,
    renderSuggestions,
    requestSuggestions,
    markRecentDataDirty,
    scheduleRecentReloadIfVisible,
    scheduleBookmarkReloadIfVisible,
    refreshThemeAwareFavicons,
    getImmediateThemeForSuggestion
  });

  return {
    createNewtabEngagementNoticeController,
    createNewtabGraphicsNoticeController,
    followNewtabActionButtonVisibility,
    followPageModes,
    inputParts,
    maybeShowFileAccessNotice,
    numberShortcutOptions,
    searchPrefillReady,
    suggestionItems,
    tabKey
  };
}

type SearchUiPart = ReturnType<typeof createSearchUiPart>;

export { createSearchUiPart };
export type { SearchUiPart };
