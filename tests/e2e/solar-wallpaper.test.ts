import { expect } from 'vitest';
import { newtabWallpaper, newtabWallpaperEffect, newtabWallpaperPreload } from '../../src/domain/settings/newtab-wallpaper';
import { themeMode } from '../../src/domain/settings/appearance';
import { language } from '../../src/domain/settings/locale';
import { createSolarGradient } from '../../src/newtab/wallpaper/solar-gradients';
import { defineFlows } from './flow';
import { numberAt, recordAt, stringAt } from './driver/cdp';

const flow = defineFlows();
const BACKGROUND = "document.documentElement.style.getPropertyValue('--x-nt-wallpaper-image')";
const BASE_COLOR = "document.body.style.getPropertyValue('--x-nt-wallpaper-base-color')";
const PANEL = '.x-nt-wallpaper-button';
const OPEN_PREVIEW = '.x-nt-dynamic-time-preview:popover-open';
const EYE = '[aria-controls="x-nt-wallpaper-preview-solar-gradients"]';
const SLIDER = '#x-nt-wallpaper-preview-solar-gradients-time';
const TILE = '[data-wallpaper-id="solar-gradients"]';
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

flow('Solar Gradients preloads the local sky and keeps the time slider on this tab', async ({ browser, fixtures }) => {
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
  const moveAway = () => movePointer({ x: 20, y: 20 });
  const openPreviewWithKeyboard = async () => {
    // The panel fades in, and a control that is still hidden cannot take focus.
    await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).visibility === 'visible'`);
    await page.evaluate(`document.querySelector(${JSON.stringify(EYE)}).focus()`);
    await page.press('Enter');
  };
  const expected = (minute: number) => `${BACKGROUND} === ${JSON.stringify(createSolarGradient(minute).background)}`;
  const storedWallpaper = `(async () => (await chrome.storage.sync.get(${JSON.stringify(newtabWallpaper.key)}))[${JSON.stringify(newtabWallpaper.key)}])()`;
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
  const previousChoice = await page.evaluate(storedWallpaper);
  await page.evaluate(`document.querySelector(${JSON.stringify(TILE)}).scrollIntoView({ block: 'center' })`);
  await moveAway();
  await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).opacity === '0'`);
  await movePointer(await centerOf(TILE));
  await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).opacity === '1'`);
  expect(await page.evaluate(`(() => {
    const eye = document.querySelector(${JSON.stringify(EYE)}).getBoundingClientRect();
    const card = document.querySelector(${JSON.stringify(TILE)}).getBoundingClientRect();
    return Math.abs(eye.left - card.left - 5) < 2 && Math.abs(eye.top - card.top - 5) < 2 && eye.width <= 24;
  })()`)).toBe(true);
  await click(EYE);
  await page.waitFor(`Boolean(document.querySelector(${JSON.stringify(OPEN_PREVIEW)})) && (${BACKGROUND}).includes('radial-gradient')`);
  await page.waitFor(`(() => {
    const rect = document.querySelector(${JSON.stringify(OPEN_PREVIEW)}).getBoundingClientRect();
    const tile = document.querySelector(${JSON.stringify(TILE)}).getBoundingClientRect();
    const gap = Math.max(rect.top - tile.bottom, tile.top - rect.bottom);
    return gap >= 5 && gap <= 10 && rect.right > tile.left && rect.left < tile.right &&
      rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight;
  })()`);
  await page.evaluate(`document.querySelector(${JSON.stringify(`${OPEN_PREVIEW} button`)}).focus()`);
  expect(await page.evaluate(`Boolean(document.querySelector(${JSON.stringify(OPEN_PREVIEW)}))`)).toBe(true);
  await page.evaluate(`document.querySelector(${JSON.stringify(DYNAMIC_TAB)}).focus()`);
  await page.waitFor(`!document.querySelector(${JSON.stringify(OPEN_PREVIEW)}) && (${BACKGROUND}).includes('monet-coastal-white')`);
  expect(await page.evaluate(storedWallpaper)).toEqual(previousChoice);
  expect(await page.evaluate(`document.activeElement.matches(${JSON.stringify(DYNAMIC_TAB)})`)).toBe(true);
  await moveAway();
  await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).opacity === '0'`);
  await page.evaluate(`document.querySelector(${JSON.stringify(TILE)}).focus()`);
  await page.waitFor(`getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).opacity === '1'`);
  await page.press('Tab');
  expect(await page.evaluate(`document.activeElement.matches(${JSON.stringify(EYE)})`)).toBe(true);
  await openPreviewWithKeyboard();
  await page.waitFor(`document.activeElement.matches(${JSON.stringify(SLIDER)})`);
  await page.press('Escape');
  await page.waitFor(`!document.querySelector(${JSON.stringify(OPEN_PREVIEW)})`);
  await browser.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 }, page.sessionId);
  await page.evaluate('document.activeElement.blur()');
  await page.waitFor(`matchMedia('(pointer: coarse)').matches &&
    getComputedStyle(document.querySelector(${JSON.stringify(EYE)})).opacity === '1'`);
  await browser.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await centerOf(EYE)] }, page.sessionId);
  await browser.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, page.sessionId);
  await page.waitFor(`document.querySelector(${JSON.stringify(OPEN_PREVIEW)}) && (${BACKGROUND}).includes('radial-gradient')`);
  await browser.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }, page.sessionId);
  await page.press('Escape');
  await page.waitFor(`!document.querySelector(${JSON.stringify(OPEN_PREVIEW)}) && (${BACKGROUND}).includes('monet-coastal-white')`);
  expect(await page.evaluate(storedWallpaper)).toEqual(previousChoice);

  await click(TILE);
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
  await openPreviewWithKeyboard();
  await page.waitFor(`document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext') === '00:07 · Night'`);
  await changePreview(720);
  await page.waitFor(expected(720));
  expect(await page.evaluate(`document.querySelector(${JSON.stringify(SLIDER)}).getAttribute('aria-valuetext')`)).toBe('12:00 · Midday');
  const noon = await page.waitFor(`(value => value && value !== ${JSON.stringify(night)} && value)(${pixels})`);
  const brightness = (pixel: unknown) => String(pixel).split(',').slice(0, 3).reduce((sum, channel) => sum + Number(channel), 0);
  expect(brightness(noon)).toBeGreaterThan(brightness(night) + 100);
  await page.waitFor(`${BASE_COLOR} && ${BASE_COLOR} !== ${JSON.stringify(nightBaseColor)}`);

  const otherTab = await browser.openPage(fixtures.url('/page.html'));
  await browser.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FIX_LOCAL_TIME }, otherTab.sessionId);
  await otherTab.goto(newtabUrl);
  await otherTab.waitFor(expected(7));
  await browser.closePage(otherTab);
  await browser.cdp.send('Page.bringToFront', {}, page.sessionId);
  expect(await page.evaluate(expected(720))).toBe(true);

  await page.evaluate(`document.querySelector(${JSON.stringify(SLIDER)}).focus()`);
  await page.press('Home');
  await page.waitFor(expected(0));
  await page.press('Escape');
  await page.waitFor(`${expected(7)} && !document.querySelector(${JSON.stringify(OPEN_PREVIEW)})`);
  expect(await page.evaluate(`document.activeElement.matches(${JSON.stringify(EYE)}) &&
    document.body.dataset.wallpaperPanelOpen === 'true'`)).toBe(true);

  await openPreviewWithKeyboard();
  await changePreview(720);
  await page.waitFor(expected(720));
  await click(`${OPEN_PREVIEW} button`);
  await page.waitFor(expected(7));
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
