// Keeps the tag last searched under, for the next search panel to open with
// (search-prefill.ts), while the setting asks for it. Taking that tag out of
// the box forgets it, so the next panel opens without it.
import { getSiteSearchRef } from '../../domain/search/search-prefill';
import type { SiteSearchProvider } from '../../domain/search/types';
import { lastSiteSearch, lastSiteSearchPrefillEnabled } from '../../domain/settings/search';
import type { SettingsStore } from '../../platform/settings-store';
import type { SearchMode } from './search-mode';

class LastSiteSearch {
  private readonly settings: Pick<SettingsStore, 'get' | 'set'>;
  private readonly mode: Pick<SearchMode<SiteSearchProvider>, 'site' | 'sitePrefilled'>;

  constructor(settings: Pick<SettingsStore, 'get' | 'set'>, mode: Pick<SearchMode<SiteSearchProvider>, 'site' | 'sitePrefilled'>) {
    this.settings = settings;
    this.mode = mode;
  }

  // A query runs. Under a tag the panel came with there is nothing new to
  // keep: it is the kept one already, or the engine chosen in Settings.
  readonly remember = (): void => {
    const { site, sitePrefilled } = this.mode;
    if (site && !sitePrefilled && this.settings.get(lastSiteSearchPrefillEnabled)) {
      this.save(getSiteSearchRef(site));
    }
  };

  readonly forget = (provider: SiteSearchProvider): void => {
    const kept = this.settings.get(lastSiteSearch);
    if (kept && kept === getSiteSearchRef(provider)) {
      this.save('');
    }
  };

  private save(ref: string): void {
    if (ref !== this.settings.get(lastSiteSearch)) {
      // Best effort: a tag that is not kept never holds up the search.
      this.settings.set(lastSiteSearch, ref).catch(() => {});
    }
  }
}

export { LastSiteSearch };
