import { expect } from 'vitest';
import { newtabDynamicWallpaperTime, newtabWallpaper, newtabWallpaperEffect, newtabWallpaperPreload } from '../../src/domain/settings/newtab-wallpaper';
import { themeMode } from '../../src/domain/settings/appearance';
import { language } from '../../src/domain/settings/locale';
import { createSolarGradient } from '../../src/newtab/wallpaper/solar-gradients';
import { defineFlows } from './flow';
import { numberAt, recordAt, stringAt } from './driver/cdp';

const flow = defineFlows();
const BACKGROUND = "document.documentElement.style.getPropertyValue('--x-nt-wallpaper-image')";
const BASE_COLOR = "document.body.style.getPropertyValue('--x-nt-wallpaper-base-color')";
const PANEL = '.x-nt-wallpaper-button';
const OPEN_ROW = '.x-nt-dynamic-time-preview[data-open="true"]';
const SLIDER = '#x-nt-wallpaper-time-preview-time';
const TILE = '[data-wallpaper-id="solar-gradients"]';
const MOUNTAINS_TILE = '[data-wallpaper-id="distant-mountains"]';
const AUTO = `${OPEN_ROW} input[role="switch"]`;
const DYNAMIC_TAB = '[data-wallpaper-tab="dynamic"]';
const BUILT_IN_TAB = '[data-wallpaper-tab="built-in"]';
const CANVAS = 'canvas.x-nt-wallpaper-effect-canvas:not(.x-nt-wallpaper-effect-resize-snapshot)';

// Fix local hours and minutes before the head preload runs, leaving elapsed time alone.
const FIX_LOCAL_TIME = `(() => {
  const original = Date;
  let minute = 7;
  window.setSolarTestTime = (value) => { minute = value; window.dispatchEvent(new Event('focus')); };
  window.Date = new Proxy(original, {
    construct(target, args, newTarget) {
      return Reflect.construct(target, args.length ? args : [2026, 11, 4, 0, minute], newTarget);
    }
  });
  new MutationObserver((records, observer) => {
    const image = ${BACKGROUND};
    if (image) {
      window.firstSolarBackground = image;
      observer.disconnect();
    }
  }).observe(document, { attributes: true, attributeFilter: ['style'], subtree: true });
})()`;

flow('Solar Gradients preloads the local sky and syncs the time it holds', async ({ browser, fixtures }) => {
  const newtabUrl = browser.extensionUrl('newtab.html');
  const page = await browser.openPage(newtabUrl);
  const artRequests: string[] = [];
  browser.cdp.onEvent(({ sessionId, method, params }) => {
    if (sessionId !== page.sessionId || method !== 'Network.requestWillBeSent') return;
    const url = stringAt(recordAt(params, 'request'), 'url');
    if (url === browser.extensionUrl('build/dynamic-wallpaper-art.js')) artRequests.push(url);
  });
  await browser.cdp.send('Network.enable', {}, page.sessionId);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  // This flow reads the periods the slider names, so it pins the copy instead of following the
  // browser's language, which is not English on every machine that runs it.
  await page.evaluate(`(async () => {
    const key = ${JSON.stringify(language.key)};
    await chrome.storage.local.set({ [key]: 'en' });
    await chrome.storage.sync.set({ [key]: 'en' });
  })()`);
  await page.goto(newtabUrl);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  const click = (selector: string) => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const centerOf = async (selector: string) => {
    const bounds = await page.evaluate(`(() => {
      const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    const x = numberAt(bounds, 'x');
    const y = numberAt(bounds, 'y');
    if (x === null || y === null) throw new Error(`No screen coordinates for ${selector}`);
    return { x, y };
  };
  const movePointer = (point: { x: number; y: number }) =>
    browser.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }, page.sessionId);
  // A real press, as a person picks a tile.
  const pressAt = async (selector: string) => {
    const point = await centerOf(selector);
    await movePointer(point);
    await browser.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, page.sessionId);
    await browser.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, page.sessionId);
  };
  const expected = (minute: number) => `${BACKGROUND} === ${JSON.stringify(createSolarGradient(minute).background)}`;
  const storedWallpaper = `(async () => (await chrome.storage.sync.get(${JSON.stringify(newtabWallpaper.key)}))[${JSON.stringify(newtabWallpaper.key)}])()`;
  const heldTime = (minute: number | null) => `(async () => {
    const key = ${JSON.stringify(newtabDynamicWallpaperTime.key)};
    const stored = (await chrome.storage.sync.get(key))[key];
    return ${minute === null ? 'stored === undefined' : `stored?.minute === ${minute}`};
  })()`;
  const changePreview = (minute: number) => page.evaluate(`(() => {
    const input = document.querySelector(${JSON.stringify(SLIDER)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${minute});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  await page.waitFor(`document.body.dataset.ntEnter === 'done' &&
    document.querySelector(${JSON.stringify(PANEL)}) && (${BACKGROUND}).includes('monet-coastal-white')`);
  expect(artRequests).toHaveLength(0);
  await click(PANEL);
  expect(await page.evaluate(`document.querySelector('[data-wallpaper-panel="built-in"] ${TILE}') === null`)).toBe(true);
  expect(await page.evaluate(`document.querySelector('[data-wallpaper-ref=overlayControl]').getBoundingClientRect().height > 0 &&
    document.querySelector('[data-wallpaper-ref=effectSelectHost]').getBoundingClientRect().height > 0`)).toBe(true);
  await click(DYNAMIC_TAB);
  await page.waitFor(`document.querySelector(${JSON.stringify(DYNAMIC_TAB)}).getAttribute('aria-selected') === 'true'`);
  await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(TILE)}))`);
  expect(artRequests).toHaveLength(1);
  expect(await page.evaluate(`Array.from(document.querySelectorAll('[data-wallpaper-panel="dynamic"] [data-wallpaper-id]'),
    (tile) => tile.dataset.wallpaperId)`)).toEqual([
    'solar-gradients', 'distant-mountains', 'leaf-shadows', 'tideline'
  ]);
  // The time row stays folded until a dynamic wallpaper is chosen; the tiles carry no other button.
  expect(await page.evaluate(`!document.querySelector(${JSON.stringify(OPEN_ROW)}) &&
    !document.querySelector('[data-wallpaper-action="preview"]')`)).toBe(true);
  await page.evaluate(`document.querySelector(${JSON.stringify(TILE)}).scrollIntoView({ block: 'center' })`);
  await pressAt(TILE);
  // It unfolds below the tile row, across it, with its controls on one center line.
  await page.waitFor(`(() => {
    const row = document.querySelector(${JSON.stringify(`${OPEN_ROW} .x-nt-dynamic-time-controls`)});
    const rect = row?.getBoundingClientRect();
    const tile = document.querySelector(${JSON.stringify(TILE)}).getBoundingClientRect();
    const grid = document.querySelector('.x-nt-wallpaper-grid--dynamic').getBoundingClientRect();
    const middle = (selector) => { const box = row.querySelector(selector).getBoundingClientRect(); return box.top + box.height / 2; };
    const center = rect && rect.top + rect.height / 2;
    return rect && rect.height >= 32 && rect.top > tile.bottom && rect.top - tile.bottom <= 20 &&
      Math.abs(rect.left - grid.left) <= 4 && Math.abs(rect.right - grid.right) <= 4 &&
      ['output', 'input[type=range]', '.x-nt-wallpaper-switch'].every((part) => Math.abs(middle(part) - center) <= 1) &&
      getComputedStyle(row.querySelector('.x-nt-dynamic-time-clock')).fontSize ===
        getComputedStyle(row.querySelector('.x-nt-dynamic-time-period [data-current="true"]')).fontSize;
  })()`);
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(AUTO)}).checked`)).toBe(true);
  await page.waitFor(`(async () => {
    const entry = JSON.parse(localStorage.getItem(${JSON.stringify(newtabWallpaperPreload.key)}));
    const synced = (await chrome.storage.sync.get(${JSON.stringify(newtabWallpaper.key)}))[${JSON.stringify(newtabWallpaper.key)}];
    return entry?.wallpapers.light?.id === 'solar-gradients' && entry?.wallpapers.dark?.id === 'solar-gradients'
      && synced === 'solar-gradients';
  })()`);
  await browser.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FIX_LOCAL_TIME }, page.sessionId);
  await page.goto(newtabUrl);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  await page.waitFor(`document.body.getAttribute('data-nt-wallpaper-ready') === '1' && ${expected(7)}`);
  expect(await page.evaluate('window.firstSolarBackground')).toBe(createSolarGradient(7).background);
  expect(await page.evaluate(`getComputedStyle(document.body).backgroundImage`)).toContain('radial-gradient');

  await page.waitFor(`document.body.getAttribute('data-nt-enter') === 'done'`);
  const nightBaseColor = await page.waitFor(BASE_COLOR);
  await page.evaluate(`chrome.storage.sync.set({ ${JSON.stringify(newtabWallpaperEffect.key)}: { type: 'blocks' } })`);
  await page.waitFor(`document.body.getAttribute('data-wallpaper-effect') === 'blocks'`);
  const pixels = `(() => {
    const canvas = document.querySelector(${JSON.stringify(CANVAS)});
    if (!canvas || Number(getComputedStyle(canvas).opacity) <= 0) return '';
    const color = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
    return color[3] > 200 ? [...color].join(',') : '';
  })()`;
  const night = await page.waitFor(pixels);

  await click(PANEL);
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(DYNAMIC_TAB)}).getAttribute('aria-selected')`)).toBe('true');
  await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(OPEN_ROW)}))`);
  await page.waitFor(`document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext') === '00:07 · Night'`);
  await changePreview(720);
  await page.waitFor(expected(720));
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext')`)).toBe('12:00 · Midday');
  const noon = await page.waitFor(`(value => value && value !== ${JSON.stringify(night)} && value)(${pixels})`);
  const brightness = (pixel: unknown) => String(pixel).split(',').slice(0, 3).reduce((sum, channel) => sum + Number(channel), 0);
  expect(brightness(noon)).toBeGreaterThan(brightness(night) + 100);
  await page.waitFor(`${BASE_COLOR} && ${BASE_COLOR} !== ${JSON.stringify(nightBaseColor)}`);

  // The held time syncs: another tab paints it from its first frame.
  await page.waitFor(heldTime(720));
  const otherTab = await browser.openPage(fixtures.url('/page.html'));
  await browser.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FIX_LOCAL_TIME }, otherTab.sessionId);
  await otherTab.goto(newtabUrl);
  await otherTab.waitFor(expected(720));
  expect(await otherTab.evaluate('window.firstSolarBackground')).toBe(createSolarGradient(720).background);
  await browser.closePage(otherTab);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  expect(await page.evaluate(expected(720))).toBe(true);

  await page.evaluate(`document.querySelector(${JSON.stringify(SLIDER)}).focus()`);
  await page.press('Home');
  await page.waitFor(expected(0));
  // A key step saves at once, so it stays when the page is left right away, and after the reload.
  await page.goto(newtabUrl);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  await page.waitFor(`document.body.dataset.ntEnter === 'done' && ${expected(0)}`);
  expect(await page.evaluate('window.firstSolarBackground')).toBe(createSolarGradient(0).background);
  expect(await page.evaluate(heldTime(0))).toBe(true);
  await click(PANEL);
  await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(OPEN_ROW)})) && !document.querySelector(${JSON.stringify(AUTO)}).checked &&
    document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext') === '00:00 · Night'`);

  await changePreview(720);
  await page.waitFor(`${expected(720)} && !document.querySelector(${JSON.stringify(AUTO)}).checked`);
  // Another dynamic wallpaper keeps the row and its time.
  await page.evaluate(`document.querySelector(${JSON.stringify(TILE)}).scrollIntoView({ block: 'center' })`);
  await pressAt(MOUNTAINS_TILE);
  await page.waitFor(`document.querySelector(${JSON.stringify(MOUNTAINS_TILE)}).getAttribute('aria-pressed') === 'true' &&
    Boolean(document.querySelector(${JSON.stringify(OPEN_ROW)})) &&
    document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext') === '12:00 · Midday'`);
  await pressAt(TILE);
  await page.waitFor(`${expected(720)} && Boolean(document.querySelector(${JSON.stringify(OPEN_ROW)}))`);
  // A time still waiting to save goes out as the page is left.
  await changePreview(600);
  await page.goto(newtabUrl);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  await page.waitFor(`document.body.dataset.ntEnter === 'done' && ${expected(600)}`);
  expect(await page.evaluate(heldTime(600))).toBe(true);
  await click(PANEL);
  await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(OPEN_ROW)})) && !document.querySelector(${JSON.stringify(AUTO)}).checked`);
  // Auto returns to the clock, which keeps moving, and clears the stored time.
  await click(AUTO);
  await page.waitFor(`${expected(7)} && document.querySelector(${JSON.stringify(AUTO)}).checked`);
  await page.waitFor(heldTime(null));
  await page.evaluate('window.setSolarTestTime(8)');
  await page.waitFor(expected(8));

  await click(BUILT_IN_TAB);
  await click('[data-wallpaper-id="monet-coastal-white"]');
  await page.waitFor(`(${BACKGROUND}).includes('monet-coastal-white') && !document.querySelector(${JSON.stringify(SLIDER)})`);
  await page.evaluate('window.setSolarTestTime(720)');
  expect(await page.evaluate(BACKGROUND)).toContain('monet-coastal-white');

  const split = { version: 2, sameForModes: false, light: 'solar-gradients', dark: 'dark-shanshui-moonlit' };
  await page.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [newtabWallpaper.key]: split, [themeMode.key]: 'dark' })})`);
  await page.waitFor(`document.body.dataset.theme === 'dark' && (${BACKGROUND}).includes('dark-shanshui-moonlit')`);
  await page.evaluate(`chrome.storage.sync.set(${JSON.stringify({ [themeMode.key]: 'light' })})`);
  await page.waitFor(`document.body.dataset.theme === 'light' && (${BACKGROUND}).includes('monet-coastal-white')`);
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(DYNAMIC_TAB)}) === null`)).toBe(true);

  await click('[data-wallpaper-mode="light"]');
  await page.evaluate(`document.querySelector('[data-wallpaper-mode="light"]').focus()`);
  await page.press('Home');
  expect(await page.evaluate(`document.activeElement.getAttribute('data-wallpaper-mode')`)).toBe('shared');
  expect(await page.evaluate(`document.querySelector('[data-wallpaper-mode="light"]').getAttribute('aria-pressed')`)).toBe('true');
  await page.press('End');
  expect(await page.evaluate(`document.activeElement.getAttribute('data-wallpaper-mode')`)).toBe('dark');
  await page.press('Enter');
  await page.waitFor(`document.querySelector('[data-wallpaper-mode="dark"]').getAttribute('aria-pressed') === 'true'`);
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(BUILT_IN_TAB)}).getAttribute('aria-selected')`)).toBe('true');
  expect(await page.evaluate(storedWallpaper)).toEqual(split);
  await click('[data-wallpaper-mode="light"]');
  await click('[data-wallpaper-mode="shared"]');
  await page.waitFor(`${expected(720)} && document.querySelector(${JSON.stringify(DYNAMIC_TAB)}).getAttribute('aria-selected') === 'true'`);

  await click('[data-wallpaper-mode="dark"]');
  await page.waitFor(`!document.querySelector(${JSON.stringify(DYNAMIC_TAB)}) && (${BACKGROUND}).includes('monet-coastal-white')`);
  await page.waitFor(`(async () => {
    const synced = await (${storedWallpaper});
    return synced?.sameForModes === false && synced.light === 'solar-gradients' && synced.dark === 'solar-gradients';
  })()`);
  // A cache written by the previous release could have the dynamic ID without its shared-mode flag.
  await page.evaluate(`(() => {
    const key = ${JSON.stringify(newtabWallpaperPreload.key)};
    const old = JSON.parse(localStorage.getItem(key));
    delete old.sameForModes;
    old.wallpapers.light = { id: 'solar-gradients' };
    old.wallpapers.dark = { id: 'solar-gradients' };
    localStorage.setItem(key, JSON.stringify(old));
  })()`);
  await page.goto(newtabUrl);
  await page.waitFor(`(${BACKGROUND}).includes('monet-coastal-white') && document.body.dataset.ntWallpaperReady === '1'`);
  expect(await page.evaluate('window.firstSolarBackground')).toContain('monet-coastal-white');
});
