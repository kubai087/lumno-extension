import { describe, expect, it } from 'vitest';
import * as settings from '../../../src/domain/settings';
import { getElement, required } from '../../fakes/dom';
import { bootOverlayPage, bundledSiteSearchProviders, settle, suggestionOf, waitFor, type OverlayPage, type OverlayPageOptions } from './boot';

// The overlay opens with the chosen search engine's tag in its search box,
// as a New Tab does, and still lists the open tabs under it.
const BING = { [settings.searchPrefill.key]: 'builtin:bi' };
const OPEN_TABS = { [settings.overlayOpenTabsDefaultVisible.key]: true };
const TABS = [
  { id: 1, title: 'Alpha docs', url: 'https://alpha.example.test/', favIconUrl: '' },
  { id: 2, title: 'Beta mail', url: 'https://beta.example.test/', favIconUrl: '' }
];

// The engine whose tag shows; '' without one.
function taggedMode(page: OverlayPage): string {
  const tag = getElement(required(page.root(), 'the overlay'), '[data-search-input-mode-prefix]');
  return tag.style.display === 'none' ? '' : String(tag.getAttribute('data-mode-id'));
}
const shows = (page: OverlayPage, text: string) => (page.root()?.textContent || '').includes(text);
const rowTypes = (page: OverlayPage) => page.suggestions().map((row) => suggestionOf(row).type);
const opened = (page: OverlayPage) => page.messages.filter((message) => message.action === 'createTab').map((message) => message.url);

async function open(options: OverlayPageOptions = {}, context: Record<string, unknown> = {}): Promise<OverlayPage> {
  const page = await bootOverlayPage({
    stylesheetsLoad: 5,
    respond: (message) => (message.action === 'getTabsForOverlay' ? { tabs: TABS, currentTabId: 1 } : undefined),
    ...options
  });
  await page.open({ siteSearchProviders: bundledSiteSearchProviders(), ...context });
  await settle(100);
  return page;
}

describe('Overlay search engine prefill', () => {
  it('is off by default', async () => {
    expect(taggedMode(await open())).toBe('');
  });

  it('searches with the engine, and opens a full address', async () => {
    const page = await open({ settings: BING });
    expect(taggedMode(page)).toBe('provider:bi');
    await page.type('lumno');
    await settle(100);
    expect(rowTypes(page)).toEqual(['siteSearch']);
    await page.type('example.com');
    await settle(100);
    expect(rowTypes(page)).toEqual(['directUrl', 'siteSearch']);
    page.press('Enter');
    await settle(100);
    expect(opened(page)).toEqual(['https://example.com']);
  });

  it('opens an address on Enter before its rows are drawn', async () => {
    const page = await open({ settings: BING });
    const input = required(page.input(), 'the overlay input');
    input.value = 'example.com';
    page.press('Enter');
    await settle(100);
    expect(opened(page)).toEqual(['https://example.com']);
  });

  it('lists the open tabs under the tag, asks for them once, and brings them back with an empty input', async () => {
    const page = await open({ settings: { ...BING, ...OPEN_TABS } });
    expect(taggedMode(page)).toBe('provider:bi');
    await waitFor(() => shows(page, 'Beta mail'), 'the open tabs did not show under the tag');
    expect(page.messages.filter((message) => message.action === 'getTabsForOverlay')).toHaveLength(1);
    await page.type('lumno');
    await waitFor(() => !shows(page, 'Beta mail'), 'the open tabs stayed under a query');
    await page.type('');
    await waitFor(() => shows(page, 'Beta mail'), 'the open tabs did not come back');
    page.press('ArrowDown');
    page.press('Enter');
    await settle(50);
    expect(page.messages).toContainEqual(expect.objectContaining({ action: 'switchToTab', tabId: 2 }));
  });

  it('keeps the open tabs when Backspace removes the tag, and closes on one Escape while it is there', async () => {
    const page = await open({ settings: { ...BING, ...OPEN_TABS } });
    page.press('Backspace');
    await settle(200);
    expect(taggedMode(page)).toBe('');
    expect(shows(page, 'Beta mail')).toBe(true);
    page.press('Escape');
    await settle(100);
    expect(page.host()).toBeNull();
    // The next opening has it again.
    await page.open({ siteSearchProviders: bundledSiteSearchProviders() });
    expect(taggedMode(page)).toBe('provider:bi');
    page.press('Escape');
    await settle(100);
    expect(page.host()).toBeNull();
  });

  it('goes without the tag when it opens with the page\'s address', async () => {
    const page = await open({ settings: BING }, { prefillQuery: 'https://alpha.example.test/' });
    expect([taggedMode(page), page.input()?.value]).toEqual(['', 'https://alpha.example.test/']);
  });

  it.each([true, false])('comes back over a page that loaded with the draft, and the tag only if it was there (%s)', async (sitePrefilled) => {
    const page = await open({ settings: BING }, {
      loadingSessionTracked: true,
      loadingSession: { inputValue: 'draft', selectionStart: 5, selectionEnd: 5, selectionDirection: 'none', focused: true, sitePrefilled }
    });
    expect([taggedMode(page), page.input()?.value]).toEqual([sitePrefilled ? 'provider:bi' : '', 'draft']);
    // Restoring reports no draft of its own that would replace the kept one.
    const drafts = () => page.messages.filter((message) => message.action === 'updateOverlayLoadingSession').map((message) => message.session);
    drafts().forEach((session) => expect(session).toMatchObject({ inputValue: 'draft', sitePrefilled }));
  });

  it('tells the worker when the tag is removed while the page loads', async () => {
    const page = await open({
      settings: BING,
      respond: (message) => (message.action === 'updateOverlayLoadingSession' ? { ok: true, tracked: true } : undefined)
    }, { loadingSessionTracked: true });
    const before = page.messages.length;
    page.press('Backspace');
    await settle(50);
    const reports = page.messages.slice(before).filter((message) => message.action === 'updateOverlayLoadingSession');
    expect(reports.at(-1)?.session).toMatchObject({ inputValue: '', sitePrefilled: false });
  });
});
