import { afterEach, describe, expect, it, vi } from 'vitest';
import { createModeParts } from '../../../tests/fakes/search-input-mode';
import type { SiteSearchProvider } from '../../domain/search/types';
import { getDefaultSiteSearchProviders } from '../../domain/search/utils/site-search-providers';
import type { Setting } from '../../domain/settings/define';
import { SearchModeActions } from '../../shared/search-panel/mode-actions';
import { SearchMode } from '../../shared/search-panel/search-mode';
import { SearchQuery } from '../../shared/search-panel/search-query';
import { SearchBoxParts } from './search-box-parts';
import { prefillSearchEngine } from './search-prefill';

// Typing that begins before the settings are read, on the real mode actions
// and a real input. The page itself is in tests/pages/newtab.
function setUp(typed = '', composing = false) {
  const parts = createModeParts();
  parts.input.value = typed;
  const inputs: string[] = [];
  parts.input.addEventListener('input', () => inputs.push(parts.input.value));
  const setValue = vi.spyOn(parts.input, 'value', 'set');
  const searchBox = new SearchBoxParts();
  searchBox.mountInput(parts);
  const searchMode = new SearchMode<SiteSearchProvider>();
  const settings = {
    include: async () => {},
    get: <T>(setting: Setting<T>): T => setting.parse('builtin:bi')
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
    siteSearchCatalog: { readStoredProviders: async () => getDefaultSiteSearchProviders() },
    searchMode,
    modeActions,
    imeKeyGuard: { isComposing: () => composing },
    searchBox
  });
  return { prefill, searchMode, modeActions, input: parts.input, inputs, setValue };
}

afterEach(() => {
  document.documentElement.removeAttribute('data-nt-focus-resume');
});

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

  it('leaves the search shortcut\'s reload to bring back its own search', async () => {
    document.documentElement.setAttribute('data-nt-focus-resume', 'true');
    const { prefill, searchMode } = setUp();
    await prefill();
    expect(searchMode.site).toBeNull();
  });
});
