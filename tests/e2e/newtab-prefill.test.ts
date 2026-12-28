import { describe, expect } from 'vitest';
import { arrayAt, recordAt, stringAt } from './driver/cdp';
import { NEWTAB_INPUT_ID, defineFlows, delay, type Browser, type PageSession } from './flow';

// A New Tab that opens with a search engine's tag in its search box.
const flow = defineFlows();

const PREFIX = '[data-search-input-mode-prefix]';
const ROWS = '.x-nt-suggestion-item';
const INPUT = `document.getElementById('${NEWTAB_INPUT_ID}')`;
// A document that is still loading has neither an input nor an active element,
// so the input has to exist first.
const INPUT_FOCUSED = `Boolean(${INPUT}) && document.activeElement === ${INPUT}`;
const RESULTS_OPEN = `Array.from(document.querySelectorAll('${ROWS}')).some((row) => row.checkVisibility({ opacityProperty: true, visibilityProperty: true }))`;
const ROW_TYPES = `Array.from(document.querySelectorAll('${ROWS}')).map((row) => row._xSuggestion?.type).join()`;
const HAS_TAG = `document.querySelector('${PREFIX}')?.checkVisibility() === true`;

// Notes what the search box shows in each of the page's first frames, from
// the one where the page is no longer transparent.
const NOTE_FRAMES = `(() => {
  const frames = window.__prefillFrames = [];
  const note = () => {
    const input = document.getElementById('${NEWTAB_INPUT_ID}');
    if (input && input.checkVisibility({ opacityProperty: true }) && document.body.dataset.ntReady === '1') {
      const tag = document.querySelector('${PREFIX}');
      const shown = Boolean(tag && tag.checkVisibility());
      const style = shown ? getComputedStyle(tag) : null;
      frames.push(JSON.stringify({
        text: shown ? tag.innerText.trim() : '',
        width: shown ? tag.offsetWidth : 0,
        left: shown ? tag.offsetLeft : 0,
        color: style ? style.color + ' ' + style.backgroundColor : '',
        icon: shown ? Array.from(tag.querySelectorAll('img')).map((image) => image.src.slice(0, 80)).join() : '',
        indent: getComputedStyle(input).paddingLeft,
        placeholder: input.placeholder,
        value: input.value,
        rows: document.querySelectorAll('${ROWS}').length
      }));
    }
    if (frames.length < 60) requestAnimationFrame(note);
  };
  requestAnimationFrame(note);
})();`;

async function store(browser: Browser, items: Record<string, unknown>): Promise<void> {
  await browser.worker.evaluate(`chrome.storage.sync.set(${JSON.stringify(items)})`);
}

const PREFILL_BING = {
  _x_extension_newtab_search_prefill_2026_unique_: 'builtin:bi',
  _x_extension_newtab_input_auto_focus_enabled_2026_unique_: true
};

// Opens a New Tab, focused by its own auto-focus, that notes its frames.
async function openNewtab(browser: Browser): Promise<PageSession> {
  const page = await browser.openPage('about:blank#newtab');
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  await browser.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: NOTE_FRAMES }, page.sessionId);
  await page.goto(browser.extensionUrl('newtab.html'));
  await page.waitFor(INPUT_FOCUSED, { message: 'the search box did not take focus' });
  return page;
}

async function openNewtabUnfocused(browser: Browser): Promise<PageSession> {
  const page = await browser.openPage(browser.extensionUrl('newtab.html'));
  await page.waitFor(`document.body.dataset.ntReady === '1'`, { message: 'New Tab did not show' });
  await delay(300);
  return page;
}

// Answers a page's requests to search engines, so none leaves the machine,
// and lists their addresses.
async function answerSearches(browser: Browser, page: PageSession): Promise<string[]> {
  const urls: string[] = [];
  browser.cdp.onEvent(({ method, params, sessionId }) => {
    if (method !== 'Fetch.requestPaused' || sessionId !== page.sessionId) return;
    urls.push(stringAt(recordAt(params, 'request'), 'url'));
    browser.cdp.send('Fetch.fulfillRequest', {
      requestId: stringAt(params, 'requestId'), responseCode: 200, body: Buffer.from('<title>Results</title>').toString('base64')
    }, sessionId).catch(() => {});
  });
  await browser.cdp.send('Fetch.enable', {
    patterns: ['*://*.bing.com/*', '*://*.google.com/*', '*://example.com/*'].map((urlPattern) => ({ urlPattern, resourceType: 'Document' }))
  }, page.sessionId);
  return urls;
}

async function waitForSearch(urls: string[]): Promise<string> {
  for (let attempt = 0; attempt < 50 && !urls.length; attempt += 1) await delay(100);
  return urls[0] || '';
}

describe('New Tab search engine prefill', () => {
  flow('has the tag from its first frame, and searches with it as soon as text is typed', async ({ browser }) => {
    await store(browser, PREFILL_BING);
    // The first New Tab of a profile and the next one, which reads its
    // settings ahead.
    await openNewtab(browser);
    const page = await openNewtab(browser);
    const urls = await answerSearches(browser, page);
    const frames = arrayAt({ frames: await page.waitFor('window.__prefillFrames.length >= 60 && window.__prefillFrames') }, 'frames').map(String);
    expect([...new Set(frames)]).toHaveLength(1);
    expect(JSON.parse(frames[0])).toMatchObject({ text: 'Bing', value: '', rows: 0 });

    await page.typeKeys('lumno');
    expect(await page.evaluate(`${INPUT}.value`)).toBe('lumno');
    await page.press('Enter');
    expect(await waitForSearch(urls)).toMatch(/^https:\/\/www\.bing\.com\/search\?q=lumno/);
  });

  flow('drops the tag on Backspace for this page only', async ({ browser }) => {
    await store(browser, PREFILL_BING);
    const page = await openNewtab(browser);
    const urls = await answerSearches(browser, page);
    await page.waitFor(HAS_TAG, { message: 'no tag' });
    await page.press('Backspace');
    await page.waitFor(`!(${HAS_TAG})`, { message: 'Backspace left the tag' });
    await page.typeKeys('lumno');
    await page.press('Enter');
    expect(await waitForSearch(urls)).toMatch(/^https:\/\/www\.google\.com\/search\?/);

    const next = await openNewtab(browser);
    await next.waitFor(HAS_TAG, { message: 'the next New Tab has no tag' });
  });

  flow('opens a typed address under the tag, and offers to search for it', async ({ browser }) => {
    await store(browser, PREFILL_BING);
    const open = async (keys: string[]): Promise<string> => {
      const page = await openNewtab(browser);
      const urls = await answerSearches(browser, page);
      await page.waitFor(HAS_TAG, { message: 'no tag' });
      await page.typeKeys('example.com/a');
      await page.waitFor(`${ROW_TYPES} === 'directUrl,siteSearch'`, { message: 'the address and the search are not listed' });
      for (const key of keys) await page.press(key);
      return waitForSearch(urls);
    };
    expect(await open(['Enter'])).toBe('https://example.com/a');
    expect(await open(['ArrowDown', 'Enter'])).toMatch(/^https:\/\/www\.bing\.com\/search\?q=example\.com%2Fa/);
  });

  flow('searches for a typed address under a tag chosen by hand', async ({ browser }) => {
    await store(browser, PREFILL_BING);
    const page = await openNewtab(browser);
    const urls = await answerSearches(browser, page);
    await page.waitFor(HAS_TAG, { message: 'no tag' });
    await page.press('Backspace');
    await page.waitFor(`!(${HAS_TAG})`, { message: 'Backspace left the tag' });
    await page.typeKeys('bi');
    await page.waitFor(`document.querySelectorAll('${ROWS}').length > 0`, { message: 'typing listed nothing' });
    await page.press('Tab');
    await page.waitFor(HAS_TAG, { message: 'Tab did not take the keyword' });
    await page.typeKeys('example.com/a');
    await page.waitFor(`${ROW_TYPES} === 'siteSearch'`, { message: 'the search is not the only row' });
    await page.press('Enter');
    expect(await waitForSearch(urls)).toMatch(/^https:\/\/www\.bing\.com\/search\?q=example\.com%2Fa/);
  });

  flow('keeps the page around the box working, with no results opened', async ({ browser }) => {
    await store(browser, PREFILL_BING);
    const page = await openNewtab(browser);
    await page.waitFor(HAS_TAG, { message: 'no tag' });
    await delay(500);
    expect(await page.evaluate(`document.querySelectorAll('${ROWS}').length`)).toBe(0);
    // A click on the page's empty space focuses the box while it is empty,
    // and puts the results away once there are some.
    await page.evaluate(`${INPUT}.blur()`);
    await page.click(12, 400);
    await page.waitFor(INPUT_FOCUSED, { message: 'a click on the page did not focus the box' });
    expect(await page.evaluate(`document.querySelectorAll('${ROWS}').length`)).toBe(0);
    await page.typeKeys('lumno');
    await page.waitFor(RESULTS_OPEN, { message: 'typing listed nothing' });
    await delay(500);
    await page.click(12, 400);
    await page.waitFor(`!(${RESULTS_OPEN})`, { message: 'a click on the page left the results open' });
    expect(await page.evaluate(`${HAS_TAG} && ${INPUT}.value`)).toBe('lumno');
  });

  flow('opens as before while off, or once the engine is turned off', async ({ browser }) => {
    const off = await openNewtabUnfocused(browser);
    expect(await off.evaluate(HAS_TAG)).toBe(false);
    await store(browser, { ...PREFILL_BING, _x_extension_site_search_disabled_2024_unique_: ['bi'] });
    const disabled = await openNewtab(browser);
    await disabled.waitFor('window.__prefillFrames.length >= 60');
    expect(await disabled.evaluate(HAS_TAG)).toBe(false);
  });
});
