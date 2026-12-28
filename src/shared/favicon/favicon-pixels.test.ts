import { describe, expect, it } from 'vitest';
import { installCanvasFake, solidPixels } from '../../../tests/fakes/canvas';
import { FaviconReveal } from './favicon-reveal';
import { applyFaviconOpticalShift, isLightInk } from './favicon-pixels';
import type { FaviconImage } from './favicon-pixels';

// 16 x 16 RGBA pixels: `count` of them in the given color, the rest clear.
function pixels(fills: Array<[number, [number, number, number, number]]>): Uint8ClampedArray {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  let offset = 0;
  for (const [count, rgba] of fills) {
    for (let index = 0; index < count; index += 1, offset += 4) {
      data.set(rgba, offset);
    }
  }
  return data;
}

describe('isLightInk', () => {
  it('finds a white logo on a clear ground', () => {
    expect(isLightInk(pixels([[60, [255, 255, 255, 255]], [8, [240, 240, 240, 120]]]))).toBe(true);
  });

  it('leaves dark, colored and mixed icons on the tile', () => {
    expect(isLightInk(pixels([[60, [24, 23, 23, 255]]]))).toBe(false);
    expect(isLightInk(pixels([[60, [77, 107, 254, 255]]]))).toBe(false);
    expect(isLightInk(pixels([[40, [255, 255, 255, 255]], [20, [20, 20, 20, 255]]]))).toBe(false);
  });

  it('reads nothing into a blank image', () => {
    expect(isLightInk(pixels([]))).toBe(false);
  });
});

function createLoadedImage(): FaviconImage {
  const image = document.createElement('img');
  Object.defineProperty(image, 'complete', { configurable: true, value: true });
  Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 16 });
  Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 16 });
  return image;
}

function createReveal(): FaviconReveal {
  return new FaviconReveal(document, {
    showResolvedFavicon() {},
    showPendingFallbackIcon() {},
    getPersistCacheKey: () => '',
    setPersistedFaviconUrl() {},
    setPersistedFaviconData() {},
    shouldPersistFaviconUrl: () => false,
    isBlockedUrl: () => false,
    requestFrame: (callback) => callback()
  }, false);
}

describe('light ink mark', () => {
  it('marks a white icon once its pixels are read', () => {
    installCanvasFake({ readPixels: solidPixels([255, 255, 255, 255]) });
    const image = createLoadedImage();
    applyFaviconOpticalShift(document, image);
    expect(image.getAttribute('data-favicon-ink')).toBe('light');
  });

  it('clears a stale mark when the icon is no longer light', () => {
    installCanvasFake({ readPixels: solidPixels([18, 52, 86, 255]) });
    const image = createLoadedImage();
    image.setAttribute('data-favicon-ink', 'light');
    applyFaviconOpticalShift(document, image);
    expect(image.hasAttribute('data-favicon-ink')).toBe(false);
  });

  it('marks the icon when a reveal finishes loading it', () => {
    installCanvasFake({ readPixels: solidPixels([250, 250, 250, 255]) });
    const image = createLoadedImage();
    createReveal().setSrc(image, 'https://example.test/favicon.ico');
    expect(image.getAttribute('data-favicon-ink')).toBe('light');
  });
});
