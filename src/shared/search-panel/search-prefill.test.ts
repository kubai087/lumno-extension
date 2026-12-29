import { describe, expect, it, vi } from 'vitest';
import { createModeParts } from '../../../tests/fakes/search-input-mode';
import type { SiteSearchProvider } from '../../domain/search/types';
import { getDefaultSiteSearchProviders } from '../../domain/search/utils/site-search-providers';
import type { Setting } from '../../domain/settings/define';
import { searchPrefill } from '../../domain/settings/search';
import { SearchModeActions } from './mode-actions';
import { SearchMode } from './search-mode';
import { opensAddressUnderPrefill, prefillSearchEngine } from './search-prefill';
import { SearchQuery } from './search-query';

// Typing that begins before the settings are read, on the real mode actions
// and a real input. The surfaces themselves are in tests/pages/newtab and
// tests/pages/overlay.
function setUp(typed = '', composing = false) {
  const parts = createModeParts();
  parts.input.value = typed;
  const inputs: string[] = [];
  parts.input.addEventListener('input', () => inputs.push(parts.input.value));
  const setValue = vi.spyOn(parts.input, 'value', 'set');
  const searchMode = new SearchMode<SiteSearchProvider>();
  const settings = {
    include: async () => {},
    get: <T>(setting: Setting<T>): T => setting.parse(setting.key === searchPrefill.key ? 'builtin:bi' : undefined)
  };
  const modeActions = new SearchModeActions<SiteSearchProvider>({
    settings,
    locale: { t: (_key, fallback) => fallback, formatMessage: (_key, fallback) => fallback },
    mode: searchMode,
    query: new SearchQuery(),
    autocomplete: { clear() {} },
    source: { cancel() {} },
    surface: {
      getInput: () => parts.input,
      getModeController: () => null,
      defaultTheme: {},
      getImmediateTheme: () => ({}),
      getThemeForProvider: async () => null
    }
  });
  const prefill = () => prefillSearchEngine({
    settings,
    catalog: { findStored: async () => null, readStoredProviders: async () => getDefaultSiteSearchProviders() },
    mode: searchMode,
    actions: modeActions,
    imeKeyGuard: { isComposing: () => composing },
    getInput: () => parts.input
  });
  return { prefill, searchMode, modeActions, input: parts.input, inputs, setValue };
}

describe('prefilling the search engine', () => {
  it('keeps early text and searches it again with the engine', async () => {
    const { prefill, searchMode, input, inputs } = setUp('lum');
    await prefill();
    expect(searchMode.site?.key).toBe('bi');
    expect([input.value, inputs]).toEqual(['lum', ['lum']]);
  });

  it('marks the engine as prefilled until it is chosen again, changed or left', async () => {
    const { prefill, searchMode, modeActions } = setUp();
    await prefill();
    const engine = searchMode.site;
    expect(searchMode.sitePrefilled).toBe(true);
    modeActions.activateSiteSearch(engine);
    expect(searchMode.sitePrefilled).toBe(false);
    for (const leave of [() => modeActions.clearSiteSearch(), () => searchMode.enterLocal({ sourceType: 'bookmark' }), () => searchMode.enterOpenTabs()]) {
      modeActions.activateSiteSearch(engine, { prefilled: true });
      expect(searchMode.sitePrefilled).toBe(true);
      leave();
      expect(searchMode.sitePrefilled).toBe(false);
    }
  });

  it.each(['', 'ni hao'])('never writes to the input while an IME composes %j', async (typed) => {
    const { prefill, searchMode, input, setValue, inputs } = setUp(typed, true);
    await prefill();
    expect(searchMode.site?.key).toBe('bi');
    expect(input.value).toBe(typed);
    expect(setValue).not.toHaveBeenCalled();
    expect(inputs).toEqual([]);
  });

  it('leaves a search that was started meanwhile alone', async () => {
    const { prefill, searchMode } = setUp();
    searchMode.enterLocal({ sourceType: 'bookmark' });
    await prefill();
    expect([searchMode.site, searchMode.local?.sourceType]).toEqual([null, 'bookmark']);
  });

  it('opens a typed address only under the tag the panel came with', () => {
    expect(opensAddressUnderPrefill({ sitePrefilled: true }, ' example.com ')).toBe(true);
    expect(opensAddressUnderPrefill({ sitePrefilled: true }, 'example.com docs')).toBe(false);
    expect(opensAddressUnderPrefill({ sitePrefilled: true }, '/Users/me/My Files/a.pdf')).toBe(true);
    expect(opensAddressUnderPrefill({ sitePrefilled: false }, 'example.com')).toBe(false);
  });
});
