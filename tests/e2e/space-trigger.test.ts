import { describe } from 'vitest';
import {
  NEWTAB_INPUT_ID,
  OVERLAY_HOST_ID,
  OVERLAY_INPUT,
  defineFlows,
  delay,
  focusNewtabSearch,
  focusTab,
  openOverlay,
  type Browser,
  type ElementReader,
  type FlowContext,
  type PageSession
} from './flow';

// Space right after a typed site search trigger, on New Tab and in the
// overlay, with real key presses.
const flow = defineFlows();

const SPACE_KEY = '_x_extension_site_search_space_trigger_enabled_2026_unique_';

const isShown: ElementReader = function isShown() {
  return this.checkVisibility();
};
const readShownText: ElementReader = function readShownText() {
  return this.checkVisibility() ? (this.textContent || '').trim() : '';
};
const readCaret: ElementReader = function readCaret() {
  return this instanceof HTMLInputElement ? `${this.value.slice(0, this.selectionStart || 0)}|${this.value.slice(this.selectionEnd || 0)}` : null;
};

const readMenuOpen: ElementReader = function readMenuOpen() {
  return this.getAttribute('data-menu-open') === 'true';
};

interface SearchState {
  tag: unknown;
  // The keys the hint names.
  hint: unknown;
  // The typed text around the caret; a completion shown is left out.
  text: unknown;
  // Whether the scope menu is open.
  menu: unknown;
}

interface SearchPanel {
  page: PageSession;
  browser: Browser;
  read(): Promise<SearchState>;
  waitFor(expected: Partial<SearchState>, message: string): Promise<void>;
}

function createPanel(browser: Browser, page: PageSession, hostId: string, input: string): SearchPanel {
  const readAll = async (selector: string, read: ElementReader): Promise<unknown> => {
    if (hostId) {
      return (await page.inShadow(hostId, selector, read))?.[0];
    }
    return page.evaluate(`(() => {
      const read = ${read.toString()};
      const element = document.querySelector(${JSON.stringify(selector)});
      return element && read.call(element);
    })()`);
  };
  const read = async (): Promise<SearchState> => ({
    tag: await readAll('[data-search-input-mode-prefix]', isShown) && await readAll('[data-search-input-mode-prefix-text]', readShownText),
    hint: await readAll('[data-search-input-mode-tab-key]', readShownText),
    text: await readAll(input, readCaret),
    menu: await readAll('[data-search-input-mode-prefix]', readMenuOpen)
  });
  return {
    page,
    browser,
    read,
    async waitFor(expected, message) {
      const deadline = Date.now() + 5000;
      for (;;) {
        const state = await read();
        if (Object.entries(expected).every(([key, value]) => Reflect.get(state, key) === value)) return;
        if (Date.now() > deadline) throw new Error(`${message}: ${JSON.stringify(state)}`);
        await delay(100);
      }
    }
  };
}

const SURFACES: Record<string, (context: FlowContext) => Promise<SearchPanel>> = {
  async 'New Tab'({ browser }) {
    const page = await browser.openPage(browser.extensionUrl('newtab.html'));
    await focusTab(browser, page);
    await focusNewtabSearch(page);
    return createPanel(browser, page, '', `#${NEWTAB_INPUT_ID}`);
  },
  async overlay({ browser, fixtures }) {
    const page = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, page);
    await openOverlay(browser, page);
    return createPanel(browser, page, OVERLAY_HOST_ID, OVERLAY_INPUT);
  }
};

async function store(browser: Browser, on: boolean): Promise<void> {
  await browser.worker.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [SPACE_KEY]: on, _x_extension_language_2024_unique_: 'en' })})`);
}

// Makes the browser's top sites hold YouTube, so its name's start matches.
async function addTopSite(browser: Browser): Promise<void> {
  await browser.worker.evaluate(`(() => {
    const get = () => Promise.resolve([{ title: 'YouTube', url: 'https://www.youtube.com/' }]);
    chrome.topSites.get = (callback) => callback ? void get().then(callback) : get();
  })()`);
}

async function clearInput({ page }: SearchPanel): Promise<void> {
  for (let press = 0; press < 12; press += 1) await page.press('Backspace');
}

describe.each(Object.keys(SURFACES))('Space after a trigger on %s', (name) => {
  const open = SURFACES[name];

  flow('types a space while off, and enters the site search once on', async (context) => {
    await store(context.browser, false);
    const panel = await open(context);
    const { page } = panel;
    await page.typeKeys('yt');
    await panel.waitFor({ hint: 'Tab' }, 'no Tab hint');
    await page.press(' ');
    await panel.waitFor({ tag: false, text: 'yt |' }, 'Space did not type a space while off');
    await page.press('Backspace');
    await page.press('Tab');
    await panel.waitFor({ tag: 'YouTube', text: '|' }, 'Tab did not enter');
    await page.press('Backspace');
    await panel.waitFor({ tag: false, text: '|' }, 'Backspace on a tag from Tab');

    await store(context.browser, true);
    await delay(200);
    await page.typeKeys('yt');
    await panel.waitFor({ hint: 'Space' }, 'the hint does not name Space');
    await page.press('Tab');
    await delay(300);
    await panel.waitFor({ tag: false, text: 'yt|' }, 'Tab entered while Space does');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube', text: '|' }, 'Space did not enter');
    await page.typeKeys('cats');
    await panel.waitFor({ tag: 'YouTube', text: 'cats|' }, 'typing in the mode');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube', text: 'cats |', menu: false }, 'Space with text under the tag');
    for (let press = 0; press < 5; press += 1) await page.press('Backspace');
    await panel.waitFor({ tag: 'YouTube', text: '|' }, 'the emptied input under the tag');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube', text: '|', menu: true }, 'Space in the empty input did not open the scope menu');
  });

  flow('enters on the start of a site name, and Backspace gives the text back for good', async (context) => {
    await store(context.browser, true);
    await addTopSite(context.browser);
    const panel = await open(context);
    const { page } = panel;
    await page.typeKeys('youtu');
    await panel.waitFor({ hint: 'Space' }, 'the hint does not name Space for the start of a name');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube', text: '|' }, 'Space did not enter');
    await page.press('Backspace');
    await panel.waitFor({ tag: false, text: 'youtu |' }, 'Backspace did not give the text back');
    await page.typeKeys('be');
    await page.press(' ');
    await panel.waitFor({ tag: false, text: 'youtu be |' }, 'typing on after Backspace');
    await clearInput(panel);
    // Deleting only the space leaves the text declined.
    await page.typeKeys('yt');
    await panel.waitFor({ hint: 'Space' }, 'no hint for a new trigger');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube' }, 'Space did not enter again');
    await page.press('Backspace');
    await page.press('Backspace');
    await panel.waitFor({ tag: false, text: 'yt|', hint: '' }, 'the declined text');
    await page.press(' ');
    await panel.waitFor({ tag: false, text: 'yt |' }, 'Space entered declined text');
  });

  flow('types a space after text that names no search, inside a trigger, and for an IME', async (context) => {
    await store(context.browser, true);
    const panel = await open(context);
    const { page, browser } = panel;
    await page.typeKeys('weather');
    await delay(500);
    await page.press(' ');
    await panel.waitFor({ tag: false, text: 'weather |' }, 'Space after no trigger');
    await clearInput(panel);

    await page.typeKeys('yt');
    await panel.waitFor({ hint: 'Space' }, 'no hint');
    await page.press('ArrowLeft');
    await panel.waitFor({ hint: '', text: 'y|t' }, 'the hint shows with the caret inside the text');
    await page.press(' ');
    await panel.waitFor({ tag: false, text: 'y |t' }, 'Space inside the text');
    await clearInput(panel);
    await page.press('ArrowRight');
    await clearInput(panel);

    // The Space that picks a candidate reaches the page as the IME's key.
    await browser.cdp.send('Input.imeSetComposition', { text: 'yt', selectionStart: 2, selectionEnd: 2 }, page.sessionId);
    const process = { key: 'Process', code: 'Space', windowsVirtualKeyCode: 229 };
    await browser.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...process }, page.sessionId);
    await panel.waitFor({ tag: false, text: 'yt|' }, 'Space entered during the composition');
    await page.type('yt');
    await browser.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...process }, page.sessionId);
    await panel.waitFor({ tag: false, text: 'yt|', hint: 'Space' }, 'the committed trigger');
    await page.press(' ');
    await panel.waitFor({ tag: 'YouTube', text: '|' }, 'Space after the composition');
  });
});
