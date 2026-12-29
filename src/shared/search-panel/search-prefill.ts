// Opens a search panel with a tag already in the search box: that of the site
// search last searched under, when the setting keeps it (last-site-search.ts),
// else the chosen search engine's. It starts that search's mode the way
// choosing it by hand does, so the tag is removed, changed and searched with
// like any other, except that a typed address opens (opensAddressUnderPrefill).
// Both are read once per opening, so a removed tag stays away until the next.
import type { createImeKeyGuard } from '../../domain/search/ime-key-guard';
import { findPrefillProvider } from '../../domain/search/search-prefill';
import { readLocalFilePath } from '../../domain/search/utils/local-file-path';
import type { SiteSearchProvider } from '../../domain/search/types';
import { lastSiteSearch, lastSiteSearchPrefillEnabled, searchPrefill } from '../../domain/settings/search';
import type { SettingsStore } from '../../platform/settings-store';
import type { SearchModeActions } from './mode-actions';
import type { SearchMode } from './search-mode';
import type { SiteSearchCatalog } from './site-search/catalog';

interface SearchPrefillDeps {
  settings: Pick<SettingsStore, 'include' | 'get'>;
  catalog: Pick<SiteSearchCatalog, 'findStored' | 'readStoredProviders'>;
  mode: Pick<SearchMode<unknown>, 'site' | 'local'>;
  actions: Pick<SearchModeActions<SiteSearchProvider>, 'activateSiteSearch' | 'restoreSearchModeQuery'>;
  imeKeyGuard: Pick<ReturnType<typeof createImeKeyGuard>, 'isComposing'>;
  getInput(): HTMLInputElement | null;
  // Keep the rows shown; the surface draws its first ones itself.
  preserveResults?: boolean;
}

// The search to open with; null for none. A last one that was deleted or
// turned off leaves it to the chosen engine.
async function findOpeningProvider({ settings, catalog }: Pick<SearchPrefillDeps, 'settings' | 'catalog'>): Promise<SiteSearchProvider | null> {
  await settings.include([searchPrefill, lastSiteSearchPrefillEnabled, lastSiteSearch]);
  const last = settings.get(lastSiteSearchPrefillEnabled) ? settings.get(lastSiteSearch) : '';
  const lastProvider = last ? await catalog.findStored(last) : null;
  if (lastProvider) {
    return lastProvider;
  }
  const chosen = settings.get(searchPrefill);
  return chosen ? findPrefillProvider(chosen, await catalog.readStoredProviders()) : null;
}

// Settles once the tag is in the box, or there is none to put there; the
// surface waits for it before it shows.
async function prefillSearchEngine(deps: SearchPrefillDeps): Promise<void> {
  const { mode, actions, imeKeyGuard } = deps;
  const provider = await findOpeningProvider(deps);
  if (!provider || mode.site || mode.local) {
    return;
  }
  // Keys typed before the settings were read stay, and are searched with
  // the tag. Text an IME is still composing is left alone: its own end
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
// would without a tag. Text with a space in it is always searched, unless it
// is a file path. A tag chosen in the panel searches addresses too.
function opensAddressUnderPrefill(mode: Pick<SearchMode<unknown>, 'sitePrefilled'>, input: string): boolean {
  return mode.sitePrefilled && (!/\s/.test(input.trim()) || Boolean(readLocalFilePath(input)));
}

export { opensAddressUnderPrefill, prefillSearchEngine };
export type { SearchPrefillDeps };
