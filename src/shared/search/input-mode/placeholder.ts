// The input's placeholder follows the mode: the panel's hint while the mode
// menu is open, the scope hint while a mode tag shows, else the surface's own.
import type { ControllerOptions } from './mode-options';

interface InputPlaceholderParts {
  input: HTMLInputElement;
  tag: HTMLElement;
  isMenuOpen(): boolean;
}

class InputPlaceholder {
  private readonly parts: InputPlaceholderParts;
  private readonly options: Pick<ControllerOptions, 'formatMessage' | 'getDefaultPlaceholder'>;
  private spaceOpensMenu = false;

  constructor(parts: InputPlaceholderParts, options: Pick<ControllerOptions, 'formatMessage' | 'getDefaultPlaceholder'>) {
    this.parts = parts;
    this.options = options;
  }

  // Whether Space opens the menu from the empty input under a mode tag, as
  // Tab does; the scope hint then names Space.
  setSpaceOpensMenu(opens: boolean): void {
    if (this.spaceOpensMenu !== opens) {
      this.spaceOpensMenu = opens;
      this.sync();
    }
  }

  sync(): void {
    const { input, tag, isMenuOpen } = this.parts;
    const { formatMessage } = this.options;
    if (isMenuOpen()) {
      input.placeholder = formatMessage('search_scope_panel_placeholder', 'Search specific site content…');
      return;
    }
    if (tag.style.getPropertyValue('display') === 'none') {
      input.placeholder = this.options.getDefaultPlaceholder();
      return;
    }
    input.placeholder = this.spaceOpensMenu
      ? formatMessage('search_scope_active_space_placeholder', 'Search within this scope; press Space again to open the scope panel…')
      : formatMessage('search_scope_active_placeholder', 'Search within this scope; press Tab again to open the scope panel…');
  }
}

export type { InputPlaceholderParts };
export { InputPlaceholder };
