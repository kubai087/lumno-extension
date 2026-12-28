// Starting and leaving a site search or a local scope: the mode, the empty
// input, the tag before it and the answers on their way. Both search panels
// run these one set of actions; a surface only says how it themes the tag,
// and clears its rows when told the rows no longer apply.
import { getShownSearchResultSourceTypes } from '../../domain/settings/search';
import type { SettingsStore } from '../../platform/settings-store';
import type { InputModeProvider, InputModeTheme } from '../search/input-mode/types';
import type { InputModeController } from '../search/search-input-mode';
import type { SearchAutocomplete } from './autocomplete';
import { getLocalSearchScopeIconName, getLocalSearchScopeLabel } from './labels';
import type { SearchLocale } from './labels';
import type { ActiveLocalScope, SearchMode } from './search-mode';
import type { SearchQuery } from './search-query';
import type { SuggestionSource } from './suggestion-source';
import { createEventBus } from '../state/events';

type TagOptions = Parameters<InputModeController['setProviderPrefix']>[2];

interface ModeActivationOptions {
  // Keep the rows shown, as when a mode comes back with its results.
  preserveResults?: boolean;
  // Leave the typed text as it is; an IME may be composing it.
  keepInput?: boolean;
  animatePrefix?: boolean;
  // The page opens with this site search, rather than the person choosing it.
  prefilled?: boolean;
}

// What differs per surface.
interface SearchModeSurface<Provider> {
  getInput(): HTMLInputElement | null;
  getModeController(): Pick<InputModeController, 'setProviderPrefix' | 'setPrefixText' | 'clearProviderPrefix' | 'updateLayout'> | null;
  defaultTheme: InputModeTheme;
  // The tag's theme until the provider's own has loaded.
  getImmediateTheme(provider: Provider): InputModeTheme;
  getThemeForProvider(provider: Provider): Promise<InputModeTheme | null | undefined>;
}

interface SearchModeActionsOptions<Provider> {
  settings: Pick<SettingsStore, 'get'>;
  locale: SearchLocale;
  mode: SearchMode<Provider>;
  query: SearchQuery;
  autocomplete: Pick<SearchAutocomplete, 'clear'>;
  // Stops the answers on their way when the mode changes.
  source: Pick<SuggestionSource, 'cancel'>;
  surface: SearchModeSurface<Provider>;
}

class SearchModeActions<Provider extends InputModeProvider> {
  private readonly options: SearchModeActionsOptions<Provider>;
  // `enteringSite`: a site search is about to start (the overlay drops a
  // pending open tabs tag). `resultsCleared`: the new mode's rows replace
  // the ones shown; the surface clears them. `resultsInvalidated`: a mode
  // left while keeping the query, so the shown rows belong to the old mode.
  // `siteSearchCleared`: this site search's tag was taken out of the box.
  readonly events = createEventBus<{ enteringSite: null; resultsCleared: null; resultsInvalidated: null; siteSearchCleared: Provider }>();

  constructor(options: SearchModeActionsOptions<Provider>) {
    this.options = options;
  }

  readonly activateSiteSearch = (provider: Provider | null | undefined, activation?: ModeActivationOptions | null): void => {
    if (!provider) {
      return;
    }
    const { mode, surface } = this.options;
    const config = activation || {};
    this.events.emit('enteringSite', null);
    if (config.preserveResults === true) {
      this.options.source.cancel();
    }
    mode.enterSite(provider, config.prefilled === true);
    if (config.keepInput !== true) {
      this.emptyInput();
    }
    this.setSiteSearchPrefix(provider, surface.getImmediateTheme(provider), { animate: config.animatePrefix !== false });
    void surface.getThemeForProvider(provider).then((theme) => {
      if (mode.site === provider) {
        this.setSiteSearchPrefix(provider, theme);
      }
    });
    if (config.preserveResults !== true) {
      this.events.emit('resultsCleared', null);
    }
  };

  // False when the scope's source is off.
  readonly activateLocalSearchScope = (scope: ActiveLocalScope | null | undefined, activation?: ModeActivationOptions | null): boolean => {
    if (!scope || !getShownSearchResultSourceTypes(this.options.settings).includes(scope.sourceType)) {
      return false;
    }
    this.options.source.cancel();
    this.options.mode.enterLocal(scope);
    this.emptyInput();
    this.setLocalSearchScopePrefix(scope);
    if (!activation || activation.preserveResults !== true) {
      this.events.emit('resultsCleared', null);
    }
    return true;
  };

  readonly clearSiteSearch = (): void => {
    const provider = this.options.mode.site;
    if (!provider) {
      return;
    }
    this.options.mode.leaveSite();
    this.clearSiteSearchPrefix();
    this.options.autocomplete.clear();
    this.events.emit('resultsInvalidated', null);
    this.events.emit('siteSearchCleared', provider);
  };

  // False when no scope was active.
  readonly clearLocalSearchScope = (): boolean => {
    if (!this.options.mode.local) {
      return false;
    }
    this.options.source.cancel();
    this.options.mode.leaveLocal();
    this.clearSiteSearchPrefix();
    this.options.autocomplete.clear();
    this.events.emit('resultsInvalidated', null);
    return true;
  };

  readonly setSiteSearchPrefix = (provider: Provider | null, theme?: InputModeTheme | null, tagOptions?: TagOptions): void => {
    const controller = this.options.surface.getModeController();
    if (controller) {
      controller.setProviderPrefix(provider, theme, tagOptions);
    }
  };

  readonly setLocalSearchScopePrefix = (scope: ActiveLocalScope | null): void => {
    const controller = this.options.surface.getModeController();
    if (!controller || !scope) {
      return;
    }
    controller.setPrefixText(getLocalSearchScopeLabel(this.options.locale, scope), this.options.surface.defaultTheme, {
      animate: true,
      iconName: getLocalSearchScopeIconName(scope.sourceType),
      menuIconName: scope.sourceType === 'topSite' ? 'star' : scope.sourceType,
      modeId: `local:${scope.sourceType}`
    });
  };

  readonly clearSiteSearchPrefix = (): void => {
    const controller = this.options.surface.getModeController();
    if (controller) {
      controller.clearProviderPrefix();
    }
  };

  readonly updateSiteSearchPrefixLayout = (): void => {
    const controller = this.options.surface.getModeController();
    if (controller) {
      controller.updateLayout();
    }
  };

  // Types the query back in, as when a mode comes back with its results.
  readonly restoreSearchModeQuery = (rawQuery: unknown): void => {
    const value = String(rawQuery || '');
    this.options.query.set(value);
    const input = this.options.surface.getInput();
    if (input) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  private emptyInput(): void {
    const input = this.options.surface.getInput();
    if (input) {
      input.value = '';
    }
    this.options.query.clear();
    this.options.autocomplete.clear();
  }
}

export { SearchModeActions };
export type { ModeActivationOptions, SearchModeSurface };
