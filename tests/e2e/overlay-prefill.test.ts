import { createServer } from 'node:http';
import { describe, expect, onTestFinished } from 'vitest';
import { OVERLAY_HOST_ID, OVERLAY_INPUT, defineFlows, delay, dispatchCommand, focusTab, isFocused, openOverlay, type Browser, type ElementReader, type PageSession } from './flow';

// The overlay opening with a search engine's tag in its search box.
const flow = defineFlows();

const PREFILL = {
  _x_extension_newtab_search_prefill_2026_unique_: 'builtin:bi',
  _x_extension_language_2024_unique_: 'en'
};
const PREFIX = '[data-search-input-mode-prefix]';
const ROWS = '.x-ov-suggestion-item';

const readTag: ElementReader = function readTag() {
  return this instanceof HTMLElement && this.checkVisibility() ? this.innerText.trim() : '';
};
const readValue: ElementReader = function readValue() {
  return this instanceof HTMLInputElement ? this.value : null;
};
const readRowText: ElementReader = function readRowText() {
  return (this.textContent || '').trim();
};
// Notes the tag in each frame from the first one that shows the input.
const noteFrames: ElementReader = function noteFrames() {
  const root = this.getRootNode();
  if (!(root instanceof ShadowRoot)) return false;
  const frames: string[] = [];
  Reflect.set(window, '__prefillFrames', frames);
  const note = () => {
    const input = root.querySelector('input');
    const tag = root.querySelector('[data-search-input-mode-prefix]');
    if (input && tag instanceof HTMLElement && input.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      const shown = tag.checkVisibility();
      frames.push(JSON.stringify({ text: shown ? tag.innerText.trim() : '', width: shown ? tag.offsetWidth : 0, indent: getComputedStyle(input).paddingLeft }));
    }
    if (frames.length < 60) requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
  return true;
};

async function open(browser: Browser, url: string, settings: object = {}): Promise<PageSession> {
  await browser.worker.evaluate(`chrome.storage.sync.set(${JSON.stringify({ ...PREFILL, ...settings })})`);
  const page = await browser.openPage(url);
  await focusTab(browser, page);
  return page;
}

const waitForTag = (page: PageSession, text: string) => page.waitForShadow(OVERLAY_HOST_ID, PREFIX, readTag,
  (tags) => tags.length === 1 && tags[0] === text, { message: `the tag is not ${JSON.stringify(text)}` });
const waitForRow = (page: PageSession, text: string) => page.waitForShadow(OVERLAY_HOST_ID, ROWS, readRowText,
  (rows) => rows.some((row) => String(row).includes(text)), { message: `no row says ${text}` });

// The address the overlay asks the worker to open.
async function openedUrl(browser: Browser): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const url = String(await browser.worker.evaluate('globalThis.__openedUrl || ""'));
    if (url) return url;
    await delay(100);
  }
  return '';
}
// Opens it again, past the time in which the worker takes a second shortcut
// for a repeat of the first.
async function reopenOverlay(browser: Browser, page: PageSession): Promise<void> {
  await delay(700);
  await openOverlay(browser, page);
}
// Notes new tabs in place of opening them, so none leaves the machine.
const holdTabs = (browser: Browser) => browser.worker.evaluate(`(() => {
  chrome.tabs.create = (options, callback) => { globalThis.__openedUrl = options.url; callback?.({ id: -1 }); return Promise.resolve({ id: -1 }); };
})()`);

describe('Overlay search engine prefill', () => {
  flow('has the tag from its first visible frame, over the list of open tabs', async ({ browser, fixtures }) => {
    await browser.openPage(fixtures.url('/target.html'));
    const page = await open(browser, fixtures.url('/page.html'));
    await dispatchCommand(browser, 'show-search');
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if ((await page.inShadow(OVERLAY_HOST_ID, OVERLAY_INPUT, noteFrames).catch(() => null))?.[0]) break;
      await delay(5);
    }
    const frames = await page.waitFor('window.__prefillFrames?.length >= 60 && window.__prefillFrames');
    expect([...new Set(Array.isArray(frames) ? frames : [])]).toHaveLength(1);
    await waitForTag(page, 'Bing');
    await waitForRow(page, 'Lumno target page');
  });

  flow('searches with the engine, opens a typed address, and closes on one Escape', async ({ browser, fixtures }) => {
    const page = await open(browser, fixtures.url('/page.html'));
    await holdTabs(browser);
    await openOverlay(browser, page);
    await waitForTag(page, 'Bing');
    await page.press('Escape');
    await page.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'Escape left the overlay open' });

    await reopenOverlay(browser, page);
    await page.typeKeys('example.com/a');
    await waitForRow(page, 'example.com/a');
    await page.press('Enter');
    expect(await openedUrl(browser)).toBe('https://example.com/a');

    await browser.worker.evaluate('globalThis.__openedUrl = ""');
    await reopenOverlay(browser, page);
    await page.typeKeys('lumno');
    await waitForRow(page, 'lumno');
    await page.press('Enter');
    expect(await openedUrl(browser)).toMatch(/^https:\/\/www\.bing\.com\/search\?q=lumno/);
  });

  flow('opens with the last site search on another page and in a new tab, until its tag is removed', async ({ browser, fixtures }) => {
    const page = await open(browser, fixtures.url('/page.html'), {
      _x_extension_newtab_search_prefill_2026_unique_: '',
      _x_extension_last_site_search_prefill_enabled_2026_unique_: true
    });
    await holdTabs(browser);
    await openOverlay(browser, page);
    await waitForTag(page, '');
    await page.typeKeys('yt');
    await delay(300);
    await page.press('Tab');
    await waitForTag(page, 'YouTube');
    await page.typeKeys('lumno');
    await waitForRow(page, 'lumno');
    await page.press('Enter');
    expect(await openedUrl(browser)).toMatch(/^https:\/\/www\.youtube\.com\/results\?search_query=lumno/);

    const newtab = await browser.openPage(browser.extensionUrl('newtab.html'));
    await newtab.waitFor(`document.body.dataset.ntReady === '1' && document.querySelector('${PREFIX}')?.innerText.trim() === 'YouTube'`,
      { message: 'the new tab has no YouTube tag' });

    const other = await browser.openPage(fixtures.url('/target.html'));
    await focusTab(browser, other);
    await delay(700);
    await openOverlay(browser, other);
    await waitForTag(other, 'YouTube');
    await other.press('Backspace');
    await waitForTag(other, '');
    await other.press('Escape');
    await other.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'Escape left the overlay open' });
    await reopenOverlay(browser, other);
    await waitForTag(other, '');
  });

  for (const removed of [false, true]) {
    flow(`comes back over a page that loads meanwhile ${removed ? 'without the tag that was removed' : 'with its tag'}`, async ({ browser, fixtures }) => {
      const server = createServer((_request, response) => {
        setTimeout(() => {
          response.setHeader('content-type', 'text/html');
          response.end('<!doctype html><title>Slow page</title><h1>Slow page</h1>');
        }, 2500);
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      onTestFinished(() => void server.close());
      const address = server.address();
      const slow = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
      const page = await open(browser, fixtures.url('/page.html'));
      await page.evaluate(`void setTimeout(() => { location.href = ${JSON.stringify(slow)}; }, 0)`);
      await delay(200);
      await openOverlay(browser, page);
      await waitForTag(page, 'Bing');
      if (removed) {
        await page.press('Backspace');
        await waitForTag(page, '');
      }
      await page.typeKeys('lum');
      await page.waitFor(`document.title === 'Slow page'`, { message: 'the slow page did not load' });
      await page.waitForShadow(OVERLAY_HOST_ID, OVERLAY_INPUT, readValue, (values) => values[0] === 'lum', { message: 'the draft did not come back' });
      await page.waitForShadow(OVERLAY_HOST_ID, OVERLAY_INPUT, isFocused, (values) => values[0] === true);
      await waitForTag(page, removed ? '' : 'Bing');
    });
  }
});
