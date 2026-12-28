import { expect, it, vi } from 'vitest';
import { installCanvasFake } from '../../../tests/fakes/canvas';
import { getDynamicWallpaper, isRetiredDynamicWallpaper } from './dynamic-wallpapers';
import { createTidelineController, isCoveredByEffect } from './tideline-motion';
import { createTidelineFrame, getTidelineConditions } from './tideline-scene';
import { renderDynamicWallpaper } from './dynamic-wallpaper-art';

it('keeps the new scene distinct from the retired tide and supplies a first-paint still', () => {
  expect(getDynamicWallpaper('tidal-shore')).toBeNull();
  expect(isRetiredDynamicWallpaper('tidal-shore')).toBe(true);
  expect(getDynamicWallpaper('tideline')).not.toBeNull();
  expect(renderDynamicWallpaper('tideline', 375, 1920, 1080)).toEqual(createTidelineFrame(375, 1920, 1080));
  const portrait = createTidelineFrame(740, 900, 1440);
  const midnight = createTidelineFrame(0, 900, 1440);
  expect(portrait.background).toContain(portrait.sampleUrl);
  expect(portrait.sampleUrl).not.toBe(midnight.sampleUrl);
});

it('keeps gulls out of deep night and increases crab activity on the ebb', () => {
  expect(getTidelineConditions(0).gullRate).toBe(0);
  expect(getTidelineConditions(1215).gullRate).toBe(0);
  expect(getTidelineConditions(375).gullRate).toBeGreaterThan(getTidelineConditions(740).gullRate);
  expect(getTidelineConditions(1060).gullRate).toBeGreaterThan(getTidelineConditions(740).gullRate);
  expect(getTidelineConditions(540).crabRate).toBeGreaterThan(getTidelineConditions(900).crabRate);
});

it('falls back when WebGL is missing and retries only after leaving the scene', () => {
  installCanvasFake();
  const getContext = HTMLCanvasElement.prototype.getContext;
  const contexts = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type) {
    return type === '2d' ? getContext.call(this, type) : null;
  });
  const controller = createTidelineController(document, window);
  try {
    controller.update(getTidelineConditions(600));
    expect(document.querySelector('.x-nt-wallpaper-tideline')).toBeNull();
    expect(controller.capture()).toBe('');
    controller.update(getTidelineConditions(700));
    expect(contexts.mock.calls.filter(([type]) => type === 'webgl')).toHaveLength(1);
    controller.update();
    controller.update(getTidelineConditions(700));
    expect(contexts.mock.calls.filter(([type]) => type === 'webgl')).toHaveLength(2);
  } finally {
    controller.update();
    contexts.mockRestore();
  }
});

it('rests the animation only under an effect that hides the whole scene', () => {
  expect(isCoveredByEffect(null)).toBe(false);
  const body = document.createElement('body');
  expect(isCoveredByEffect(body)).toBe(false);
  for (const effect of ['none', 'blur', 'grain', 'blocks', 'halftone', 'dither', 'ascii']) {
    body.setAttribute('data-wallpaper-effect', effect);
    expect(isCoveredByEffect(body)).toBe(false);
  }
  body.setAttribute('data-wallpaper-effect', 'crt');
  expect(isCoveredByEffect(body)).toBe(true);
});
