import { act } from 'react';
import { describe, expect, it, onTestFinished } from 'vitest';
import * as settings from '../../../src/domain/settings';
import { newtabFocusResume } from '../../../src/domain/settings/page-cache';
import { createBrowserFake } from '../../fakes/browser';
import { getElement, getTag } from '../../fakes/dom';
import { bootReadyNewtab, settle } from './boot';
import { openSearchPage, pause } from './search-page';

// The New Tab opens with the chosen search engine's tag in the search box,
// the same tag that choosing the engine by hand gives.
const PREFILL = settings.newtabSearchPrefill.key;
const INPUT = '#_x_extension_newtab_search_input_2024_unique_';
const BING = { [PREFILL]: 'builtin:bi' };
const INTRANET = { id: 'source-1', key: 'in', name: 'Intranet', template: 'https://intranet.example.com/?q={query}' };

const tag = () => getElement(document, '[data-search-input-mode-prefix]');
// The engine whose tag shows; '' without one.
const taggedMode = () => (tag().style.display === 'none' ? '' : tag().getAttribute('data-mode-id'));
const tagText = () => (tag().querySelector('[data-search-input-mode-prefix-text]')?.textContent || '').trim();
const input = () => getTag(document, INPUT, 'input');

function openedUrls(browser: ReturnType<typeof createBrowserFake>): string {
  return JSON.stringify([browser.tabs.update.mock.calls, browser.tabs.create.mock.calls, browser.runtime.sendMessage.mock.calls]);
}

// The page runs in a tab, which it navigates to the results.
function openInTab(browser: ReturnType<typeof createBrowserFake>): void {
  Object.assign(browser.tabs, { getCurrent: (callback: (tab: { id: number }) => void) => callback({ id: 1 }) });
}

describe('New Tab search engine prefill', () => {
  it('is off by default', async () => {
    const browser = createBrowserFake();
    await bootReadyNewtab(browser);
    expect(taggedMode()).toBe('');
    expect(PREFILL in browser.storage.sync.values).toBe(false);
  });

  it('shows the tag by the time the page shows, with an empty box and no results', async () => {
    let shownWith: string | null = null;
    const observer = new MutationObserver(() => {
      if (shownWith === null && document.body.getAttribute('data-nt-ready') === '1') shownWith = taggedMode();
    });
    observer.observe(document.body, { attributes: true });
    await bootReadyNewtab(createBrowserFake({ sync: BING }));
    observer.disconnect();
    expect(shownWith).toBe('provider:bi');
    expect(tagText()).toBe('Bing');
    expect(input().value).toBe('');
    expect(document.querySelectorAll('.x-nt-suggestion-item')).toHaveLength(0);
    expect(document.body.getAttribute('data-nt-suggestions-open')).not.toBe('true');
    expect(tag().getAttribute('data-menu-open')).not.toBe('true');
  });

  it('searches with the engine on Enter', async () => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.type('lumno');
    await search.press('Enter');
    expect(openedUrls(browser)).toContain('https://www.bing.com/search?q=lumno');
    expect(browser.search.query).not.toHaveBeenCalled();
  });

  it.each(['Backspace', 'Escape'])('drops the tag on %s in the empty box, and searches as usual from then on', async (key) => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.press(key);
    expect(taggedMode()).toBe('');
    expect(search.input.placeholder).toBe('Search or type a URL…');
    // Later storage changes do not bring it back to this page.
    await act(async () => {
      browser.storage.sync.externalSet({ [PREFILL]: 'builtin:gg' });
    });
    await settle();
    expect(taggedMode()).toBe('');
    await search.type('lumno');
    await search.press('Enter');
    expect(openedUrls(browser)).not.toContain('bing.com');
    expect(browser.storage.sync.values[PREFILL]).toBe('builtin:gg');
  });

  // The address opens the same way with the tag and without one.
  describe.each([['under the tag', BING], ['without a tag', {}]])('typing an address %s', (_name, sync) => {
    it.each([
      ['https://example.com/a?b=c#d', 'https://example.com/a?b=c#d'],
      ['github.com', 'https://github.com'],
      ['github.com/a/b', 'https://github.com/a/b'],
      ['localhost:3000', 'https://localhost:3000']
    ])('opens %s on Enter, before its rows are in and with them', async (typed, url) => {
      const browser = createBrowserFake({ sync });
      openInTab(browser);
      const search = await openSearchPage(browser);
      await search.type(typed);
      for (const wait of [0, 500]) {
        browser.tabs.update.mockClear();
        await pause(wait);
        await search.press('Enter');
        expect(JSON.stringify(browser.tabs.update.mock.calls)).toContain(JSON.stringify({ url }));
      }
      expect(openedUrls(browser)).not.toContain('bing.com');
    });
  });

  it('lists the address first and the engine second, and searches when that is chosen', async () => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.type('github.com/a/b');
    await search.waitForRows((rows) => rows.length === 2, 'the address and the search are not both listed');
    expect(search.types()).toEqual(['directUrl', 'siteSearch']);
    expect(search.rows()[1].textContent).toContain('Bing');
    await search.press('ArrowDown');
    await search.press('Enter');
    expect(openedUrls(browser)).toContain('https://www.bing.com/search?q=github.com%2Fa%2Fb');
  });

  it.each(['lumno', 'github.com issues', 'localhost:3000 port', '10 20'])('searches for %j with the engine', async (typed) => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.type(typed);
    await search.waitForRows();
    expect(search.types()).toEqual(['siteSearch']);
    await search.press('Enter');
    expect(openedUrls(browser)).toContain(`https://www.bing.com/search?q=${encodeURIComponent(typed)}`);
  });

  it('searches for an address under a tag chosen by hand, the same engine or another', async () => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.press('Backspace');
    await search.type('bi');
    await search.waitForRows();
    await search.press('Tab');
    expect(taggedMode()).toBe('provider:bi');
    await search.type('github.com');
    await search.waitForRows();
    expect(search.types()).toEqual(['siteSearch']);
    await search.press('Enter');
    expect(openedUrls(browser)).toContain('https://www.bing.com/search?q=github.com');
  });

  it('opens an address as usual once the tag is dropped', async () => {
    const browser = createBrowserFake({ sync: BING });
    openInTab(browser);
    const search = await openSearchPage(browser);
    await search.press('Backspace');
    await search.type('github.com');
    await search.waitForRows((rows) => rows.length > 1);
    expect(search.types().slice(0, 2)).toEqual(['directUrl', 'newtab']);
    await search.press('Enter');
    expect(openedUrls(browser)).toContain('https://github.com');
    expect(openedUrls(browser)).not.toContain('bing.com');
  });

  it('opens with a custom engine', async () => {
    await bootReadyNewtab(createBrowserFake({ sync: { [settings.siteSearchCustom.key]: [INTRANET], [PREFILL]: 'custom:source-1' } }));
    expect([taggedMode(), tagText()]).toEqual(['provider:in', 'Intranet']);
  });

  it.each([
    ['was turned off', { ...BING, [settings.siteSearchDisabled.key]: ['bi'] }],
    ['was deleted', { [PREFILL]: 'custom:source-1' }],
    ['is unreadable', { [PREFILL]: { key: 'bi' } }]
  ])('opens as usual when the chosen engine %s', async (_name, sync) => {
    await bootReadyNewtab(createBrowserFake({ sync }));
    expect(taggedMode()).toBe('');
  });

  it('brings back the search shortcut\'s reload as it was, without the tag that was removed', async () => {
    window.history.replaceState(null, '', '?focus=1');
    onTestFinished(() => window.history.replaceState(null, '', window.location.pathname));
    window.sessionStorage.setItem(newtabFocusResume.key, JSON.stringify({
      savedAt: Date.now(), rawQuery: '', siteSearchId: '', localSourceType: '', suggestions: [], selectedIndex: -1
    }));
    await bootReadyNewtab(createBrowserFake({ sync: BING }));
    expect(taggedMode()).toBe('');
  });
});
