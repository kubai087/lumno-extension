import { describe, expect } from 'vitest';
import { OVERLAY_HOST_ID, TAB_SWITCHER_HOST_ID, defineFlows, dispatchCommand, focusTab, openOverlay, type ElementReader } from './flow';

const flow = defineFlows();

const LUMNO_ICON = 'assets/images/lumno.png';

// An image's address once it has loaded, or '' until then.
const loadedSource: ElementReader = function loadedSource() {
  return this instanceof HTMLImageElement && this.complete && this.naturalWidth > 0 ? this.src : '';
};

const isLumnoIcon = (source: unknown): boolean => String(source).endsWith(`/${LUMNO_ICON}`);

describe('sites that look for installed extensions', () => {
  // Douyin requests lumno.png at the extension's id and stops the page when
  // it loads (#173).
  flow('cannot load Lumno\'s images by its extension id', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/page.html'));
    const requests = [LUMNO_ICON, 'assets/images/lumno-wordmark-mask.svg', 'assets/images/site-search/tile-gg.png']
      .map((file) => browser.extensionUrl(file));
    // The failed loads are the page's own; they are what this flow is about.
    const before = browser.failures.length;
    const results = await web.evaluate(`Promise.all(${JSON.stringify(requests)}.map((url) =>
      fetch(url, { mode: 'no-cors', cache: 'no-store' }).then(() => 'loaded', () => 'failed')))`);
    expect(results).toEqual(requests.map(() => 'failed'));
    browser.failures.splice(before);
  });

  flow('still get Lumno\'s own icon in the overlay and the tab switcher', async ({ browser, fixtures }) => {
    const options = await browser.openPage(browser.extensionUrl('src/options/options.html'));
    const web = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, options);
    await focusTab(browser, web);
    await openOverlay(browser, web);
    await web.waitForShadow(OVERLAY_HOST_ID, '.x-ov-suggestion-item img', loadedSource, (sources) => sources.some(isLumnoIcon),
      { message: 'the overlay did not show the icon of the open Lumno tab' });
    await web.press('Escape');
    await web.waitFor(`!document.getElementById('${OVERLAY_HOST_ID}')`, { message: 'Escape did not close the overlay' });
    await dispatchCommand(browser, 'show-tab-switcher');
    await web.waitForShadow(TAB_SWITCHER_HOST_ID, 'img', loadedSource, (sources) => sources.some(isLumnoIcon),
      { message: 'the tab switcher did not show the icon of the open Lumno tab' });
  });
});
