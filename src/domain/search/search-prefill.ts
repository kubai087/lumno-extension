// The search New Tab and the overlay open with: which search engines can be
// chosen, and the chosen one, or the one last searched with, looked up again.
// Both are stored as a source reference, as aggregate searches store theirs,
// so an edited built-in or a renamed custom engine is still found.
import { buildProviderRefMap, createScopeProvider, getProviderSourceRef, isAggregateSearchProvider } from './aggregate-search-store';
import type { AggregateSearch } from './aggregate-search-store';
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

const AGGREGATE_REF_PREFIX = 'aggregate:';

// Any site search's or aggregate search's reference; '' when it has none.
function getSiteSearchRef(provider: Partial<SiteSearchProvider> & { aggregateId?: unknown }): string {
  if (isAggregateSearchProvider(provider)) {
    return provider.aggregateId ? `${AGGREGATE_REF_PREFIX}${String(provider.aggregateId)}` : '';
  }
  return getProviderSourceRef(provider);
}

// The search a reference names among those that can run now; null when it was
// deleted or turned off.
function findSiteSearchByRef(
  ref: string,
  providers: readonly SiteSearchProvider[],
  aggregates: readonly AggregateSearch[]
): SiteSearchProvider | null {
  if (ref.startsWith(AGGREGATE_REF_PREFIX)) {
    return createScopeProvider(aggregates.find((item) => `${AGGREGATE_REF_PREFIX}${item.id}` === ref));
  }
  return (ref && buildProviderRefMap(providers).get(ref)) || null;
}

export { findPrefillProvider, findSiteSearchByRef, getProviderSourceRef as getPrefillRef, getSiteSearchRef, listPrefillProviders };
