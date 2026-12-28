import { describe, expect, it } from 'vitest';
import { MAX_BOOKMARK_ICON_BYTES, getBookmarkIconKey, normalizeBookmarkIcon, normalizeBookmarkIconMap } from './bookmark-icons';

const png = (bytes: number | string) => `data:image/png;base64,${Buffer.from(typeof bytes === 'number' ? 'x'.repeat(bytes) : bytes).toString('base64')}`;

describe('icons chosen for bookmarks', () => {
  it('are named by the address, however it is written', () => {
    const key = getBookmarkIconKey('https://example.com/');

    expect(key).toMatch(/^[a-f0-9]{16}$/);
    expect(getBookmarkIconKey(' https://EXAMPLE.com ')).toBe(key);
    expect(getBookmarkIconKey('https://example.com/other')).not.toBe(key);
    expect(getBookmarkIconKey('')).toBe('');
  });

  it('keep an image unless the icon comes with the extension', () => {
    expect(normalizeBookmarkIcon({ source: 'custom', dataUrl: png('mine'), extra: 1 })).toEqual({ source: 'custom', dataUrl: png('mine') });
    expect(normalizeBookmarkIcon({ source: 'builtin', dataUrl: png('mine') })).toEqual({ source: 'builtin' });
    expect(normalizeBookmarkIcon({ source: 'service' })).toBeNull();
    expect(normalizeBookmarkIcon({ source: 'cache', dataUrl: png('mine') })).toBeNull();
    expect(normalizeBookmarkIcon({ source: 'custom', dataUrl: png(MAX_BOOKMARK_ICON_BYTES + 1) })).toBeNull();
  });

  it('are read without the entries that are not icons', () => {
    const key = getBookmarkIconKey('https://example.com/');

    expect(normalizeBookmarkIconMap({ [key]: { source: 'builtin' }, 12: { source: 'builtin' }, ['a'.repeat(16)]: null })).toEqual({ [key]: { source: 'builtin' } });
    expect(normalizeBookmarkIconMap([1])).toEqual({});
  });
});
