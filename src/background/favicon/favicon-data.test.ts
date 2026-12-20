import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBrowserFake } from '../../../tests/fakes/browser';

// What the worker reads as favicon data URLs.

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('favicon data URLs', () => {
  it('does not fetch the browser\'s chrome:// favicon pages', async () => {
    const fetchSpy = vi.fn(async () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('chrome', createBrowserFake());
    vi.stubGlobal('fetch', fetchSpy);
    vi.resetModules();
    const { fetchFaviconDataUrl } = await import('./favicon-data');
    expect(await fetchFaviconDataUrl('chrome://favicon2/?pageUrl=chrome%3A%2F%2Fwelcome%2F&size=32')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
