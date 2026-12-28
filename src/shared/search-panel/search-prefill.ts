// Opens a search panel with the chosen search engine's tag already in the
// search box. It starts that engine's mode the way choosing it by hand does,
// so the tag is removed, changed and searched with like any other, except
// that a typed address opens (opensAddressUnderPrefill). The choice is read
// once per opening, so a removed tag stays away until the next one.
import type { createImeKeyGuard } from '../../domain/search/ime-key-guard';
import { findPrefillProvider } from '../../domain/search/search-prefill';
import type { SiteSearchProvider } from '../../domain/search/types';
import { searchPrefill } from '../../domain/settings/search';
import type { SettingsStore } from '../../platform/settings-store';
import type { SearchModeActions } from './mode-actions';
import type { SearchMode } from './search-mode';
import type { SiteSearchCatalog } from './site-search/catalog';

interface SearchPrefillDeps {
  settings: Pick<SettingsStore, 'include' | 'get'>;
  catalog: Pick<SiteSearchCatalog, 'readStoredProviders'>;
  mode: Pick<SearchMode<unknown>, 'site' | 'local'>;
  actions: Pick<SearchModeActions<SiteSearchProvider>, 'activateSiteSearch' | 'restoreSearchModeQuery'>;
  imeKeyGuard: Pick<ReturnType<typeof createImeKeyGuard>, 'isComposing'>;
  getInput(): HTMLInputElement | null;
  // Keep the rows shown; the surface draws its first ones itself.
  preserveResults?: boolean;
}

// Settles once the tag is in the box, or there is none to put there; the
// surface waits for it before it shows.
async function prefillSearchEngine(deps: SearchPrefillDeps): Promise<void> {
  const { settings, catalog, mode, actions, imeKeyGuard } = deps;
  await settings.include(searchPrefill);
  const chosen = settings.get(searchPrefill);
  if (!chosen) {
    return;
  }
  const provider = findPrefillProvider(chosen, await catalog.readStoredProviders());
  if (!provider || mode.site || mode.local) {
    return;
  }
  // Keys typed before the settings were read stay, and are searched with
  // the engine. Text an IME is still composing is left alone: its own end
  // asks for the results.
  const input = deps.getInput();
  const typed = input ? input.value : '';
  actions.activateSiteSearch(provider, {
    prefilled: true,
    animatePrefix: false,
    keepInput: Boolean(typed) || imeKeyGuard.isComposing(),
    preserveResults: deps.preserveResults === true
  });
  if (typed && !imeKeyGuard.isComposing()) {
    actions.restoreSearchModeQuery(typed);
  }
}

// Whether an address typed now opens rather than being searched: under the
// tag the panel came with, which the person did not choose, it does as it
// would without a tag. Text with a space in it is always searched. A tag
// chosen in the panel searches addresses too.
function opensAddressUnderPrefill(mode: Pick<SearchMode<unknown>, 'sitePrefilled'>, input: string): boolean {
  return mode.sitePrefilled && !/\s/.test(input.trim());
}

export { opensAddressUnderPrefill, prefillSearchEngine };
export type { SearchPrefillDeps };
