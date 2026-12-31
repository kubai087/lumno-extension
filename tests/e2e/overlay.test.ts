import { describe, expect } from 'vitest';
import * as SETTINGS from '../../src/domain/settings';
import {
  OVERLAY_HOST_ID,
  OVERLAY_INPUT,
  defineFlows,
  delay,
  dispatchCommand,
  focusTab,
  getText,
  openOverlay,
  strings,
  type ElementReader
} from './flow';

const flow = defineFlows();

const inputValue: ElementReader = function value() {
  return 'value' in this ? this.value : null;
};

// Stands in for keyboard extensions such as Surfingkeys: a window capture
// listener added before the overlay's that takes single keys unless their
// target is editable, blurs an editable that takes focus before any click,
// and keeps the Escape keydown that blurs an editable.
const KEY_GRABBER = `(() => {
  window.grabbedKeys = [];
  const isEditable = (element) => Boolean(element) && (element.isContentEditable ||
    ['input', 'textarea', 'select'].includes(element.localName));
  addEventListener('focus', (event) => {
    if (isEditable(event.target)) event.target.blur();
  }, true);
  addEventListener('keydown', (event) => {
    if (isEditable(event.target) && event.key === 'Escape') {
      event.target.blur();
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (!isEditable(event.target) && event.key.length === 1) {
      window.grabbedKeys.push(event.key);
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
})()`;

describe('search overlay', () => {
  flow('opens on a web page with its input focused, lists open tabs and closes on Escape', async ({ browser, fixtures }) => {
    await browser.openPage(fixtures.url('/fixture.html'));
    const web = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, web);
    await openOverlay(browser, web);
    await web.type('Lumno fixture');
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-ov-suggestion-item', getText,
      (texts) => strings(texts).some((text) => text.includes('Lumno fixture page')),
      { message: 'the overlay did not list the open fixture tab' });
    await web.press('Escape');
    await web.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'Escape did not close the overlay' });
  });

  // The page's policy applies to what the overlay's styles load from data:
  // URLs, but not to files of the extension.
  flow('draws its icons on a page whose Content Security Policy allows nothing', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/strict-csp.html'));
    await web.evaluate(`(() => {
      window.blockedLoads = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        window.blockedLoads.push(event.effectiveDirective + ' ' + event.blockedURI);
      });
    })()`);
    await focusTab(browser, web);
    await openOverlay(browser, web);
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-lumno-search-input__icon .ri-icon', function mask() {
      return getComputedStyle(this, '::before').maskImage;
    }, (masks) => strings(masks).some((mask) => mask.includes('/assets/kubai-icons/line/search-line.svg')),
    { message: 'the search icon is not drawn from its file' });
    // Tab twice opens the site search menu, whose tiles have masks too.
    await web.press('Tab');
    await web.press('Tab');
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-lumno-search-input-mode__menu-icon', function mask() {
      return getComputedStyle(this).maskImage;
    }, (masks) => strings(masks).some((mask) => mask.includes('/assets/smooth-masks/outer.svg')),
    { message: 'the site search tiles are not masked from their file' });
    await delay(500);
    expect(await web.evaluate('window.blockedLoads'), 'the page blocked what the overlay loads').toEqual([]);
  });

  flow('lists other open tabs by recency and omits the current page', async ({ browser, fixtures }) => {
    const older = await browser.openPage(fixtures.url('/fixture.html'));
    const web = await browser.openPage(fixtures.url('/page.html'));
    // The worker coalesces repeat switches to the same tab within 450 ms.
    await focusTab(browser, older);
    await focusTab(browser, web);
    await delay(500);
    await focusTab(browser, older);
    const recent = await browser.openPage(fixtures.url('/target.html'));
    await focusTab(browser, recent);
    await focusTab(browser, web);

    await openOverlay(browser, web);
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-ov-suggestion-item', getText, (texts) => {
      const rows = strings(texts);
      const recentIndex = rows.findIndex((row) => row.includes('Lumno target page'));
      const olderIndex = rows.findIndex((row) => row.includes('Lumno fixture page'));
      return recentIndex === 0 && olderIndex > recentIndex && !rows.some((row) => row.includes('Lumno web page'));
    }, { message: 'the current page was listed or the recent tab did not come first' });
  });

  flow('lists the current page second when the open tabs are ordered by frequency', async ({ browser, fixtures }) => {
    await browser.worker.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [SETTINGS.overlayOpenTabsOrder.key]: 'frequent' })})`);
    const other = await browser.openPage(fixtures.url('/fixture.html'));
    const web = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, other);
    await delay(500);
    await focusTab(browser, web);

    await openOverlay(browser, web);
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-ov-suggestion-item', getText, (texts) => {
      const rows = strings(texts);
      return rows.length >= 2 && rows[1].includes('Lumno web page') && !rows[0].includes('Lumno web page');
    }, { message: 'the current page was not listed second' });
  });

  // The overlay keeps its focus and its typed keys under a page's key
  // grabber, and one Escape still closes it (#127).
  flow('keeps its focus and typed keys under a page key grabber, and closes on one Escape', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/page.html'));
    await web.evaluate(KEY_GRABBER);
    await focusTab(browser, web);
    await openOverlay(browser, web);
    await web.typeKeys('jk');
    await web.waitForShadow(OVERLAY_HOST_ID, OVERLAY_INPUT, inputValue, (values) => values[0] === 'jk',
      { message: 'the overlay input did not receive the typed keys' });
    expect(await web.evaluate('window.grabbedKeys'), 'the page took keys typed into the overlay').toEqual([]);
    await web.press('Escape');
    await web.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'Escape did not close the overlay' });
  });

  // Keys typed right after the shortcut, before the overlay has loaded and
  // taken focus, go to the overlay and not to the field the page had
  // focused (#140, a Google Sheets cell). Pressed in the page, the shortcut
  // reaches the shortcut observer, as on browsers whose command does not.
  flow('keeps keys typed while it opens from the field the page had focused', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, web);
    await web.evaluate(`(() => {
      const field = document.createElement('input');
      field.id = 'page-field';
      document.body.prepend(field);
      field.focus();
    })()`);
    // The observer learns the configured shortcut from the worker at start.
    await delay(500);
    await web.press('K', { modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control', 'Shift'] });
    await web.typeKeys('abc');
    await web.waitForShadow(OVERLAY_HOST_ID, OVERLAY_INPUT, inputValue, (values) => values[0] === 'abc',
      { message: 'the overlay input did not receive the keys typed while it opened' });
    expect(await web.evaluate(`document.getElementById('page-field').value`), 'the page field took keys typed for the overlay').toBe('');
  });

  // With the overlay set to open results in the current tab, Enter loads a
  // typed address in the page's own tab and Option/Alt+Enter opens a new
  // one; a pinned tab is kept and Enter opens a new tab instead.
  flow('opens typed addresses in the current tab, a new one with Alt+Enter, and a new one from a pinned tab', async ({ browser, fixtures }) => {
    // The page opens first, so the worker is running before it is asked.
    const web = await browser.openPage(fixtures.url('/page.html'));
    const key = JSON.stringify(SETTINGS.overlayOpenInCurrentTab.key);
    await browser.worker.evaluate(`Promise.all([
      chrome.storage.sync.set({ ${key}: true }),
      chrome.storage.local.set({ ${key}: true })
    ])`);
    const tabCount = async () => Number(await browser.worker.evaluate('chrome.tabs.query({}).then((tabs) => tabs.length)'));
    const openOverlayAndType = async (text: string) => {
      await focusTab(browser, web);
      await openOverlay(browser, web);
      await web.type(text);
      await delay(800);
    };
    const before = await tabCount();
    const target = fixtures.url('/target.html');
    await openOverlayAndType(target);
    await web.press('Enter');
    await web.waitFor(`location.href === ${JSON.stringify(target)}`, { message: 'Enter did not load the address in the current tab' });
    expect(await tabCount(), 'Enter opened a tab').toBe(before);

    const fixture = fixtures.url('/fixture.html');
    await openOverlayAndType(fixture);
    await web.press('Enter', { modifiers: ['Alt'] });
    await browser.worker.waitFor(`chrome.tabs.query({}).then((tabs) => tabs.some((tab) => tab.url === ${JSON.stringify(fixture)}))`,
      { message: 'Option/Alt+Enter did not open the address in a new tab' });
    expect(await web.evaluate('location.href'), 'Option/Alt+Enter navigated the current tab').toBe(target);
    expect(await tabCount()).toBe(before + 1);

    // A pinned tab is kept: Enter opens a new tab there.
    await browser.worker.evaluate(`chrome.tabs.query({}).then((tabs) => {
      const tab = tabs.find((candidate) => candidate.url === ${JSON.stringify(target)});
      return chrome.tabs.update(tab.id, { pinned: true });
    })`);
    const pinnedTarget = fixtures.url('/page.html');
    await openOverlayAndType(pinnedTarget);
    await web.press('Enter');
    await browser.worker.waitFor(`chrome.tabs.query({}).then((tabs) => tabs.some((tab) => tab.url === ${JSON.stringify(pinnedTarget)}))`,
      { message: 'Enter on a pinned tab did not open a new tab' });
    expect(await web.evaluate('location.href'), 'Enter navigated the pinned tab').toBe(target);
    expect(await tabCount()).toBe(before + 2);
  });

  // Issue #161: Ctrl/Command+Enter opened the result in two background tabs.
  flow('opens a result once in the background with Ctrl or Command+Enter', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/page.html'));
    const countTabs = (url: string) => browser.worker.evaluate(
      `chrome.tabs.query({}).then((tabs) => tabs.filter((tab) => (tab.pendingUrl || tab.url) === ${JSON.stringify(url)}).length)`);
    for (const modifier of ['Control', 'Meta'] as const) {
      const target = fixtures.url(`/target.html?${modifier}`);
      await focusTab(browser, web);
      await openOverlay(browser, web);
      await web.type(target);
      await delay(800);
      await web.press('Enter', { modifiers: [modifier] });
      await browser.worker.waitFor(`chrome.tabs.query({}).then((tabs) => tabs.some((tab) => (tab.pendingUrl || tab.url) === ${JSON.stringify(target)}))`,
        { message: `${modifier}+Enter did not open the result in a background tab` });
      await delay(600);
      expect(await countTabs(target), `${modifier}+Enter opened the result more than once`).toBe(1);
      await web.press('Escape');
    }
  });

  // The onboarding page's demo overlay is the overlay the worker injects
  // into web pages: the search shortcut on the onboarding page imports it
  // there and opens it.
  flow('opens as the onboarding demo from the search shortcut', async ({ browser }) => {
    const onboarding = await browser.openPage(browser.extensionUrl('src/onboarding/onboarding.html'));
    await focusTab(browser, onboarding);
    await onboarding.waitFor(`Boolean(document.getElementById('onboarding-root'))`, { message: 'onboarding did not render' });
    await dispatchCommand(browser, 'show-search');
    await onboarding.waitFor(`Boolean(document.getElementById('${OVERLAY_HOST_ID}'))`, {
      timeout: 5000,
      message: 'the search shortcut did not open the demo overlay'
    });
  });
});
