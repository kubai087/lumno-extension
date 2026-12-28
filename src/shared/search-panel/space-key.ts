// Space in the search input, when its setting is on: right after a typed
// trigger it enters the trigger's site search or local scope, in place of
// Tab. The hint asks the same check, so it shows only while Space would
// enter. A trigger may be part of a word,
// so Backspace before anything is typed in the mode takes the entry back:
// the typed text returns with its space, and Space leaves that text alone.
// Under a mode tag, Space in the empty input opens the mode menu, as Tab
// does, and the placeholder says so; with text in the input only Tab does.
import type { SuggestionInputPreview } from '../../domain/search/suggestion-input-preview';
import type { SiteSearchProvider } from '../../domain/search/types';
import { siteSearchSpaceTriggerEnabled } from '../../domain/settings/search';
import type { SettingsStore } from '../../platform/settings-store';
import type { InputModeController } from '../search/search-input-mode';
import type { Store } from '../state/store';
import type { SearchAutocomplete } from './autocomplete';
import type { SearchModeActions } from './mode-actions';
import type { SearchMode } from './search-mode';
import type { SiteSearchCatalog } from './site-search/catalog';
import type { SearchTabKey, SearchTrigger } from './tab-key';

// What differs per surface.
interface SearchSpaceKeySurface {
  getInput(): HTMLInputElement | null;
  getModeController(): Pick<InputModeController,
    'setTabHintKey' | 'setSpaceOpensModeMenu' | 'shouldOpenModeMenuForActiveModeOnSpace' | 'openModeMenu'> | null;
  isComposing(): boolean;
  // Whether the Space belongs to an IME.
  isImeSpace(event: KeyboardEvent): boolean;
}

interface SearchSpaceKeyOptions {
  settings: Pick<SettingsStore, 'get'>;
  mode: SearchMode<SiteSearchProvider>;
  results: { readonly selectedIndex: number; readonly store: Pick<Store<object>, 'subscribe'> };
  autocomplete: Pick<SearchAutocomplete, 'state'>;
  preview: Pick<SuggestionInputPreview, 'isActive'>;
  catalog: Pick<SiteSearchCatalog, 'loadedProviders' | 'store'>;
  actions: Pick<SearchModeActions<SiteSearchProvider>, 'restoreSearchModeQuery'>;
  tabKey: Pick<SearchTabKey, 'findTrigger' | 'enterTrigger'>;
  surface: SearchSpaceKeySurface;
}

// The mode Space entered, and the text it took.
interface SpaceEntry {
  typed: string;
  site: SiteSearchProvider | null;
  local: unknown;
}

// The text typed before the caret, without the completion shown after it;
// null when the caret is elsewhere or text is selected.
function readTypedText(input: HTMLInputElement, autocomplete: Pick<SearchAutocomplete, 'state'>): string | null {
  const { value, selectionStart, selectionEnd } = input;
  const shown = autocomplete.state;
  const typed = shown && shown.displayText === value ? shown.rawQuery : value;
  return selectionStart === typed.length && selectionEnd === value.length ? typed : null;
}

class SearchSpaceKey {
  private readonly options: SearchSpaceKeyOptions;
  private entry: SpaceEntry | null = null;
  // Text whose entry was taken back.
  private declined = '';

  constructor(options: SearchSpaceKeyOptions) {
    this.options = options;
  }

  // True when Space entered a mode or opened the menu; otherwise it types a
  // space.
  readonly handle = (event: KeyboardEvent): boolean => {
    if (event.key !== ' ' || event.defaultPrevented || event.repeat ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey ||
        this.options.surface.isImeSpace(event)) {
      return false;
    }
    const { settings, surface } = this.options;
    const controller = surface.getModeController();
    if (controller && settings.get(siteSearchSpaceTriggerEnabled) && controller.shouldOpenModeMenuForActiveModeOnSpace(event)) {
      void controller.openModeMenu('none');
      return true;
    }
    const found = this.find();
    if (!found || !this.options.tabKey.enterTrigger(found.trigger)) {
      return false;
    }
    event.preventDefault();
    const { mode } = this.options;
    this.entry = { typed: found.typed, site: mode.site, local: mode.local };
    return true;
  };

  // Backspace on the mode's tag: leaves the mode, and gives back the text
  // Space took when nothing was typed in the mode.
  readonly leaveMode = (event: KeyboardEvent, clearMode: () => void): void => {
    const entry = this.entry;
    clearMode();
    this.entry = null;
    if (!entry) {
      return;
    }
    event.preventDefault();
    this.declined = entry.typed;
    const text = `${entry.typed} `;
    this.options.actions.restoreSearchModeQuery(text);
    this.options.surface.getInput()?.setSelectionRange(text.length, text.length);
  };

  // Names Space in the hint while it would enter, and in the mode tag's
  // placeholder; Tab while the setting is off.
  readonly syncHint = (): void => {
    const { settings, surface } = this.options;
    const controller = surface.getModeController();
    const enabled = settings.get(siteSearchSpaceTriggerEnabled);
    const spaceKey = this.find() ? 'space' : 'none';
    controller?.setTabHintKey(enabled ? spaceKey : 'tab');
    controller?.setSpaceOpensModeMenu(enabled);
  };

  // Follows the input inside `container`, the mode, the rows and the lists
  // until the returned function stops it.
  follow(container: HTMLElement): () => void {
    const { mode, results, catalog } = this.options;
    const doc = container.ownerDocument;
    const stops = [
      mode.store.subscribe(this.followMode),
      results.store.subscribe(this.syncHint),
      catalog.store.subscribe(this.syncHint)
    ];
    container.addEventListener('input', this.followInput);
    // The caret's moves are told on the input or, in older browsers, on the
    // document.
    container.addEventListener('selectionchange', this.syncHint);
    doc.addEventListener('selectionchange', this.syncHint);
    return () => {
      stops.forEach((stop) => stop());
      container.removeEventListener('input', this.followInput);
      container.removeEventListener('selectionchange', this.syncHint);
      doc.removeEventListener('selectionchange', this.syncHint);
    };
  }

  // What Space would enter now.
  private find(): { typed: string; trigger: SearchTrigger } | null {
    const { settings, mode, results, autocomplete, preview, catalog, tabKey, surface } = this.options;
    if (!settings.get(siteSearchSpaceTriggerEnabled)) {
      return null;
    }
    const input = surface.getInput();
    if (!input || mode.site || mode.local || mode.openTabs || !catalog.loadedProviders ||
        preview.isActive() || results.selectedIndex >= 0 || surface.isComposing()) {
      return null;
    }
    const typed = readTypedText(input, autocomplete);
    if (!typed || typed !== typed.trim() || typed === this.declined) {
      return null;
    }
    const trigger = tabKey.findTrigger(typed);
    return trigger ? { typed, trigger } : null;
  }

  private readonly followMode = (): void => {
    const { mode } = this.options;
    if (this.entry && (this.entry.site !== mode.site || this.entry.local !== mode.local)) {
      this.entry = null;
    }
    if (mode.site || mode.local || mode.openTabs) {
      this.declined = '';
    }
    this.syncHint();
  };

  private readonly followInput = (): void => {
    const input = this.options.surface.getInput();
    const value = input ? input.value : '';
    if (value) {
      this.entry = null;
    }
    if (!value.startsWith(this.declined)) {
      this.declined = '';
    }
    this.syncHint();
  };
}

export { SearchSpaceKey };
