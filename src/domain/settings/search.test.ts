import { describe, expect, it } from 'vitest';
import {
  aggregateSearchAutoGroupEnabled,
  faviconEnhancedFetchEnabled,
  lastSiteSearchPrefillEnabled,
  macosCtrlSuggestionNavigationEnabled,
  numberShortcutInstantEnabled,
  searchFuzzyPinyinEnabled,
  searchPrefill,
  searchResultDisplayLimit,
  searchResultPriority,
  getShownSearchResultSourceTypes,
  searchResultSourceTypes,
  siteSearchSpaceTriggerEnabled,
  tabRankScoreDebug
} from './search';
import { newtabPresentationMode } from './newtab-page';
import type { Setting } from './define';

describe('search settings', () => {
  it('groups aggregate search tabs unless turned off', () => {
    expect([undefined, false, true].map((value) => aggregateSearchAutoGroupEnabled.parse(value))).toEqual([true, false, true]);
  });

  it('keeps instant number shortcuts, fuzzy pinyin, Control navigation on macOS, entering a site search with Space, opening with the last site search and rank debugging off unless turned on', () => {
    [
      numberShortcutInstantEnabled,
      searchFuzzyPinyinEnabled,
      macosCtrlSuggestionNavigationEnabled,
      siteSearchSpaceTriggerEnabled,
      lastSiteSearchPrefillEnabled,
      tabRankScoreDebug
    ].forEach((setting) => {
      expect([true, false, undefined, 'true'].map((value) => setting.parse(value))).toEqual([true, false, false, false]);
    });
    expect(macosCtrlSuggestionNavigationEnabled.key).toBe('_x_extension_macos_ctrl_suggestion_navigation_enabled_2026_unique_');
  });

  it('opens the search box without an engine unless one is chosen', () => {
    expect([undefined, 'builtin:bi', { key: 'bi' }, null].map((value) => searchPrefill.parse(value))).toEqual(['', 'builtin:bi', '', '']);
  });

  it('fetches favicons the enhanced way unless turned off', () => {
    expect([false, true, undefined, 'false'].map((value) => faviconEnhancedFetchEnabled.parse(value))).toEqual([false, true, true, true]);
  });

  it('puts autocomplete first unless search comes first', () => {
    expect(['search', 'autocomplete', 'other'].map((value) => searchResultPriority.parse(value))).toEqual(['search', 'autocomplete', 'autocomplete']);
  });

  it('shows five to ten results, ten otherwise', () => {
    expect([5, '8', 10, 4, 11, 7.5, undefined].map((value) => searchResultDisplayLimit.parse(value))).toEqual([5, 8, 10, 10, 10, 10, 10]);
  });

  it('reads the result sources under their current and old names, once each, none when all were turned off', () => {
    expect(searchResultSourceTypes.parse(['topSite', 'bookmark'])).toEqual(['topSite', 'bookmark']);
    expect(searchResultSourceTypes.parse(['frequent', 'bookmarks', 'history', 'history'])).toEqual(['topSite', 'bookmark', 'history']);
    expect(searchResultSourceTypes.parse([])).toEqual([]);
    expect([undefined, '', ['unknown']].map((value) => searchResultSourceTypes.parse(value))).toEqual([
      ['topSite', 'bookmark', 'history'],
      ['topSite', 'bookmark', 'history'],
      ['topSite', 'bookmark', 'history']
    ]);
  });

  it('shows no browser content in presentation mode, whatever sources are chosen', () => {
    const reader = (values: Map<Setting<unknown>, unknown>) => ({
      get: <T>(setting: Setting<T>): T => setting.parse(values.get(setting))
    });
    expect(getShownSearchResultSourceTypes(reader(new Map([[searchResultSourceTypes, ['history']]])))).toEqual(['history']);
    expect(getShownSearchResultSourceTypes(reader(new Map<Setting<unknown>, unknown>([
      [searchResultSourceTypes, ['history']],
      [newtabPresentationMode, true]
    ])))).toEqual([]);
  });
});
