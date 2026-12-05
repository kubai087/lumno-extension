import { describe, expect, it } from 'vitest';
import { installCanvasFake, solidPixels } from '../../../tests/fakes/canvas';
import { FaviconReveal } from './favicon-reveal';
import { applyFaviconTone, readArtworkTone } from './favicon-pixels';
import type { FaviconImage } from './favicon-pixels';

function createImage(): FaviconImage {
  const image = document.createElement('img');
  Object.defineProperty(image, 'complete', { configurable: true, value: true });
  Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 16 });
  Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 16 });
  return image;
}

function createReveal() {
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

describe('favicon artwork tone', () => {
  it('reads white and near-white artwork as light, weighted by alpha', () => {
    expect(readArtworkTone(solidPixels([255, 255, 255, 255])(16, 16))).toBe('light');
    expect(readArtworkTone(solidPixels([238, 238, 238, 255])(16, 16))).toBe('light');
    // Transparent pixels weigh nothing, so a white glyph on transparency stays light.
    const clearAroundGlyph = solidPixels([255, 255, 255, 255])(16, 16);
    for (let i = 3; i < clearAroundGlyph.length; i += 8) {
      clearAroundGlyph[i] = 0;
    }
    expect(readArtworkTone(clearAroundGlyph)).toBe('light');
  });

  it('reads colorful, gray and empty artwork as not light', () => {
    expect(readArtworkTone(solidPixels([20, 20, 20, 255])(16, 16))).toBe('dark');
    expect(readArtworkTone(solidPixels([230, 230, 230, 255])(16, 16))).toBe('dark');
    expect(readArtworkTone(solidPixels([0, 0, 255, 255])(16, 16))).toBe('dark');
    expect(readArtworkTone(solidPixels([255, 255, 255, 0])(16, 16))).toBe('dark');
    expect(readArtworkTone(null)).toBe('dark');
  });

  it('marks the image after its pixels are read, and clears a stale mark', () => {
    installCanvasFake({ readPixels: solidPixels([255, 255, 255, 255]) });
    const image = createImage();
    applyFaviconTone(document, image);
    expect(image.getAttribute('data-favicon-tone')).toBe('light');
  });

  it('leaves a dark icon unmarked', () => {
    installCanvasFake({ readPixels: solidPixels([18, 52, 86, 255]) });
    const image = createImage();
    image.setAttribute('data-favicon-tone', 'light');
    applyFaviconTone(document, image);
    expect(image.getAttribute('data-favicon-tone')).toBe(null);
  });

  it('marks the image when a reveal finishes loading it', () => {
    installCanvasFake({ readPixels: solidPixels([250, 250, 250, 255]) });
    const image = createImage();
    createReveal().setSrc(image, 'https://example.test/favicon.ico');
    expect(image.getAttribute('data-favicon-tone')).toBe('light');
  });
});
