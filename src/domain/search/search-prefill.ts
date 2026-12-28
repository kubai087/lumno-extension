// The search engine New Tab and the overlay open with: which site searches can be
// chosen, and the chosen one looked up again. The choice is stored as a
// source reference, as aggregate searches store theirs, so an edited
// built-in or a renamed custom engine stays chosen.
import { buildProviderRefMap, getProviderSourceRef } from './aggregate-search-store';
import type { SiteSearchProvider } from './types';
import { isSearchEngineSiteSearchProvider } from './utils/site-search-providers';

// The built-in search engines and every custom one, in the list's order.
function listPrefillProviders(providers: readonly SiteSearchProvider[]): SiteSearchProvider[] {
  return providers.filter((provider) => provider._xIsCustom === true || isSearchEngineSiteSearchProvider(provider));
}

// The chosen engine; null when none is chosen, or the chosen one was
// deleted or turned off.
function findPrefillProvider(ref: string, providers: readonly SiteSearchProvider[]): SiteSearchProvider | null {
  return (ref && buildProviderRefMap(listPrefillProviders(providers)).get(ref)) || null;
}

export { findPrefillProvider, getProviderSourceRef as getPrefillRef, listPrefillProviders };
