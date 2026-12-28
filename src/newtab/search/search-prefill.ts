// Opens the New Tab with the chosen search engine's tag already in the
// search box. It starts that engine's mode the way choosing it by hand does,
// so the tag is removed, changed and searched with like any other, except
// that a typed address opens (getPrefilledDirectUrlSuggestion). The choice
// is read once per page, so a removed tag stays away until the next New Tab.
import { findPrefillProvider } from '../../domain/search/search-prefill';
import type { createImeKeyGuard } from '../../domain/search/ime-key-guard';
import type { SiteSearchProvider } from '../../domain/search/types';
import { newtabSearchPrefill } from '../../domain/settings/newtab-page';
import type { SettingsStore } from '../../platform/settings-store';
import type { SearchModeActions } from '../../shared/search-panel/mode-actions';
import type { SearchMode } from '../../shared/search-panel/search-mode';
import type { SiteSearchCatalog } from '../../shared/search-panel/site-search/catalog';
import type { SearchBoxParts } from './search-box-parts';

interface SearchPrefillDeps {
  settings: Pick<SettingsStore, 'include' | 'get'>;
  siteSearchCatalog: Pick<SiteSearchCatalog, 'readStoredProviders'>;
  searchMode: Pick<SearchMode<SiteSearchProvider>, 'site' | 'local'>;
  modeActions: Pick<SearchModeActions<SiteSearchProvider>, 'activateSiteSearch' | 'restoreSearchModeQuery'>;
  imeKeyGuard: Pick<ReturnType<typeof createImeKeyGuard>, 'isComposing'>;
  searchBox: Pick<SearchBoxParts, 'inputParts'>;
}

// Settles once the tag is in the box, or there is none to put there; the
// page waits for it before it shows.
async function prefillSearchEngine(deps: SearchPrefillDeps): Promise<void> {
  const { settings, siteSearchCatalog, searchMode, modeActions, imeKeyGuard, searchBox } = deps;
  // The search shortcut's focus reload brings back the search as it was,
  // with or without a tag.
  if (document.documentElement.getAttribute('data-nt-focus-resume') === 'true') {
    return;
  }
  await settings.include(newtabSearchPrefill);
  const chosen = settings.get(newtabSearchPrefill);
  if (!chosen) {
    return;
  }
  const provider = findPrefillProvider(chosen, await siteSearchCatalog.readStoredProviders());
  if (!provider || searchMode.site || searchMode.local) {
    return;
  }
  // Keys typed before the settings were read stay, and are searched with
  // the engine. Text an IME is still composing is left alone: its own end
  // asks for the results.
  const input = searchBox.inputParts ? searchBox.inputParts.input : null;
  const typed = input ? input.value : '';
  modeActions.activateSiteSearch(provider, {
    prefilled: true,
    animatePrefix: false,
    keepInput: Boolean(typed) || imeKeyGuard.isComposing()
  });
  if (typed && !imeKeyGuard.isComposing()) {
    modeActions.restoreSearchModeQuery(typed);
  }
}

export { prefillSearchEngine };
export type { SearchPrefillDeps };
