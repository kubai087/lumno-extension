import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { getElement } from '../../fakes/dom';
import { searchPrefill, siteSearchSpaceTriggerEnabled } from '../../../src/domain/settings';
import { SURFACES, openSearchSurface, type SearchSurface, type SurfaceName, type SurfaceOptions } from './surfaces';

// With its setting on, Space right after a typed trigger enters its site
// search or local scope in place of Tab; Backspace straight after takes it back.

const SPACE = siteSearchSpaceTriggerEnabled.key;
const YOUTUBE_TOP_SITE = { type: 'topSite', title: 'YouTube', url: 'https://www.youtube.com/', isTopSite: true };

async function open(name: SurfaceName, options: SurfaceOptions & { on?: boolean } = {}): Promise<SearchSurface> {
  const { on = true, settings, ...rest } = options;
  const surface = await openSearchSurface(name, { ...rest, settings: { [SPACE]: on, ...settings } });
  await surface.settle(200);
  return surface;
}

// Answers searches with a top site the typed text may start the name of.
const respondWithYouTube: SurfaceOptions['respond'] = (message) => (
  message.action === 'getSearchSuggestions' ? { suggestions: [YOUTUBE_TOP_SITE] } : undefined
);

// A Space as the browser runs it: typed unless something used the key.
async function space(surface: SearchSurface, init: KeyboardEventInit = {}): Promise<boolean> {
  const event = surface.press(' ', { code: 'Space', keyCode: 32, ...init });
  if (!event.defaultPrevented) {
    insert(surface, ' ');
  }
  surface.keyup(' ', { code: 'Space', keyCode: 32 });
  await surface.settle(150);
  return event.defaultPrevented;
}

function insert(surface: SearchSurface, text: string): void {
  const input = surface.input();
  act(() => {
    input.setRangeText(text, input.selectionStart || 0, input.selectionEnd || 0, 'end');
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  });
}

async function backspace(surface: SearchSurface): Promise<boolean> {
  const event = surface.press('Backspace');
  await surface.settle(150);
  return event.defaultPrevented;
}

const tagShown = (surface: SearchSurface) => (
  getElement(surface.root(), '[data-search-input-mode-prefix]').style.display !== 'none' && surface.scopeLabel() !== ''
);

function hint(surface: SearchSurface): string {
  const element = getElement(surface.root(), '[data-search-input-mode-tab-hint]');
  return element.style.display === 'none' ? '' : String(getElement(element, '[data-search-input-mode-tab-key]').textContent);
}

describe.each(SURFACES)('%s Space after a trigger', (name) => {
  it('types a space while the setting is off, and leaves the hint and Tab as they were', async () => {
    const surface = await open(name, { on: false });
    await surface.type('yt');
    await surface.settle(150);
    expect(hint(surface)).toBe('Tab');
    expect(await space(surface)).toBe(false);
    expect([tagShown(surface), surface.input().value]).toEqual([false, 'yt ']);
    await surface.type('yt');
    surface.press('Tab');
    await surface.settle(80);
    expect(surface.scopeLabel()).toBe('YouTube');
    expect(await backspace(surface)).toBe(false);
    expect([tagShown(surface), surface.input().value]).toEqual([false, '']);
  });

  it.each([['yt', 'YouTube'], ['YouTube', 'YouTube'], ['history', 'History']])('enters the search %s names, and says so in the hint', async (typed, label) => {
    const surface = await open(name);
    await surface.type(typed);
    await surface.settle(150);
    expect(hint(surface)).toBe('Space');
    expect(await space(surface)).toBe(true);
    expect([surface.scopeLabel(), surface.input().value, hint(surface)]).toEqual([label, '', '']);
  });

  it('enters on the start of a site name, as Tab does, without taking the completion shown', async () => {
    const surface = await open(name, { respond: respondWithYouTube });
    await surface.type('youtu');
    await surface.settle(200);
    expect(surface.input().value).toBe('youtube.com');
    expect(hint(surface)).toBe('Space');
    expect(await space(surface)).toBe(true);
    expect([surface.scopeLabel(), surface.input().value]).toEqual(['YouTube', '']);
    await backspace(surface);
    expect(surface.input().value).toBe('youtu ');
  });

  it.each(['weather', 'yt cats', 'my yt'])('types a space after %s', async (typed) => {
    const surface = await open(name);
    await surface.type(typed);
    await surface.settle(150);
    expect(hint(surface)).not.toBe('Space');
    expect(await space(surface)).toBe(false);
    expect([tagShown(surface), surface.input().value]).toEqual([false, `${typed} `]);
  });

  it.each<[string, KeyboardEventInit]>([
    ['Shift', { shiftKey: true }],
    ['Control', { ctrlKey: true }],
    ['Alt', { altKey: true }],
    ['Command', { metaKey: true }],
    ['a held key', { repeat: true }]
  ])('leaves Space alone with %s', async (_label, init) => {
    const surface = await open(name);
    await surface.type('yt');
    const event = surface.press(' ', init);
    await surface.settle(100);
    expect([event.defaultPrevented, tagShown(surface)]).toEqual([false, false]);
  });

  it('leaves Space alone while the caret is inside the text or some of it is selected', async () => {
    const surface = await open(name);
    for (const [start, end] of [[0, 0], [1, 1], [0, 2]]) {
      await surface.type('yt');
      await surface.settle(150);
      act(() => {
        surface.input().setSelectionRange(start, end);
        surface.input().dispatchEvent(new Event('selectionchange', { bubbles: true }));
      });
      expect(hint(surface)).toBe('');
      const event = surface.press(' ');
      expect([event.defaultPrevented, tagShown(surface)]).toEqual([false, false]);
    }
  });

  it('enters nothing on a pasted trigger that ends with a space', async () => {
    const surface = await open(name);
    act(() => surface.input().focus());
    act(() => {
      surface.input().value = 'yt ';
      surface.input().dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    });
    await surface.settle(150);
    expect([tagShown(surface), surface.input().value]).toEqual([false, 'yt ']);
  });

  it('keeps a Space that belongs to an IME, and takes the next one', async () => {
    const surface = await open(name);
    const input = surface.input();
    const compose = (type: string) => surface.trusted(input, new CompositionEvent(type, { bubbles: true, composed: true, data: 'yt' }));
    compose('compositionstart');
    act(() => {
      input.value = 'yt';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(surface.press(' ', { isComposing: true, keyCode: 229 }).defaultPrevented).toBe(false);
    expect(surface.press(' ').defaultPrevented).toBe(false);
    compose('compositionend');
    // The Space that picked the candidate, told after the composition ended.
    expect(surface.press(' ').defaultPrevented).toBe(false);
    expect(tagShown(surface)).toBe(false);
    surface.keyup(' ');
    await surface.settle(150);
    expect(await space(surface)).toBe(true);
    expect(surface.scopeLabel()).toBe('YouTube');
  });

  it.each([['yt', 'YouTube'], ['history', 'History']])('gives %s back on Backspace, and does not enter it again', async (typed, label) => {
    const surface = await open(name);
    await surface.type(typed);
    await space(surface);
    expect(surface.scopeLabel()).toBe(label);
    expect(await backspace(surface)).toBe(true);
    const input = surface.input();
    expect([tagShown(surface), input.value, input.selectionStart, input.selectionEnd])
      .toEqual([false, `${typed} `, typed.length + 1, typed.length + 1]);
    expect(surface.root().activeElement ?? document.activeElement).toBe(input);
    expect(surface.suggestions().length).toBeGreaterThan(0);

    insert(surface, 'cats');
    expect(await space(surface)).toBe(false);
    expect([tagShown(surface), input.value]).toEqual([false, `${typed} cats `]);

    // The same text with its space deleted stays declined until it changes.
    await surface.type(typed);
    expect(hint(surface)).toBe('');
    expect(await space(surface)).toBe(false);
    await surface.type('');
    await surface.type(typed);
    expect(await space(surface)).toBe(true);
  });

  it('only removes the tag on Backspace once something was typed in the mode', async () => {
    const surface = await open(name);
    await surface.type('yt');
    await space(surface);
    await surface.type('c');
    await surface.type('');
    expect(await backspace(surface)).toBe(false);
    expect([tagShown(surface), surface.input().value]).toEqual([false, '']);
  });

  it('leaves the trigger to Space alone: Tab stays in the input and only takes a completion', async () => {
    const surface = await open(name, { respond: respondWithYouTube });
    await surface.type('yt');
    expect(surface.press('Tab').defaultPrevented).toBe(true);
    await surface.settle(150);
    expect([tagShown(surface), surface.input().value]).toEqual([false, 'yt']);
    await surface.type('youtu');
    await surface.settle(200);
    surface.press('Tab');
    await surface.settle(150);
    const input = surface.input();
    expect([tagShown(surface), input.value, input.selectionStart]).toEqual([false, 'youtube.com', 'youtube.com'.length]);
  });

  it('types a space while the arrows have a row selected', async () => {
    const surface = await open(name, { respond: respondWithYouTube });
    await surface.type('youtube');
    await surface.settle(200);
    surface.press('ArrowDown');
    surface.press('ArrowDown');
    await surface.settle(30);
    expect(hint(surface)).not.toBe('Space');
    expect(surface.press(' ').defaultPrevented).toBe(false);
    expect(tagShown(surface)).toBe(false);
  });

  it('opens the scope menu on a second Space while the input is empty, and says so in the placeholder', async () => {
    const surface = await open(name);
    await surface.type('yt');
    await space(surface);
    expect(surface.input().placeholder).toBe('Search within this scope; press Space again to open the scope panel…');
    expect(await space(surface)).toBe(true);
    await surface.waitFor(() => surface.scopeMenuOpen(), 'Space did not open the scope menu');
    expect([surface.scopeLabel(), surface.input().value]).toEqual(['YouTube', '']);
  });

  it('types a space under a tag once there is text, where Tab still opens the scope menu', async () => {
    const surface = await open(name);
    await surface.type('yt');
    await space(surface);
    await surface.type('cats');
    expect(await space(surface)).toBe(false);
    expect([surface.scopeMenuOpen(), surface.input().value]).toEqual([false, 'cats ']);
    surface.press('Tab');
    await surface.waitFor(() => surface.scopeMenuOpen(), 'Tab did not open the scope menu');
  });

  it('leaves Space and the placeholder under a tag alone while the setting is off', async () => {
    const surface = await open(name, { on: false });
    await surface.type('yt');
    surface.press('Tab');
    await surface.settle(80);
    const tabPlaceholder = 'Search within this scope; press Tab again to open the scope panel…';
    expect(surface.input().placeholder).toBe(tabPlaceholder);
    surface.changeSetting(SPACE, true);
    await surface.settle(50);
    expect(surface.input().placeholder).toContain('press Space again');
    surface.changeSetting(SPACE, false);
    await surface.settle(50);
    expect(surface.input().placeholder).toBe(tabPlaceholder);
    expect(await space(surface)).toBe(false);
    expect([surface.scopeMenuOpen(), surface.input().value]).toEqual([false, ' ']);
  });

  it('follows the setting while open', async () => {
    const surface = await open(name, { on: false });
    await surface.type('yt');
    await surface.settle(150);
    surface.changeSetting(SPACE, true);
    await surface.settle(50);
    expect(hint(surface)).toBe('Space');
    surface.changeSetting(SPACE, false);
    await surface.settle(50);
    expect(hint(surface)).toBe('Tab');
    expect(await space(surface)).toBe(false);
  });
});

describe.each(SURFACES)('%s Backspace with Space as the trigger', (name) => {
  it('removes a prefilled tag as it does without the setting', async () => {
    const surface = await open(name, { settings: { [searchPrefill.key]: 'builtin:bi' } });
    await surface.waitFor(() => tagShown(surface), 'the search box was not prefilled');
    expect(await backspace(surface)).toBe(false);
    expect([tagShown(surface), surface.input().value]).toEqual([false, '']);
  });
});
