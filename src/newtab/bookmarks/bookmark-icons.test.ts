import { describe, expect, it, vi } from 'vitest';
import { MAX_BOOKMARK_ICONS, getBookmarkIconKey } from '../../domain/bookmark-icons';
import type { BookmarkIconMap } from '../../domain/bookmark-icons';
import { bookmarkIcons } from '../../domain/settings/bookmarks';
import { createSettingsStore } from '../../platform/settings-store';
import type { ShortcutLink } from '../../domain/shortcuts/types';
import { createBrowserFake } from '../../../tests/fakes/browser';
import { createBookmarkIcons } from './bookmark-icons';
import type { BookmarkNode } from './bookmarks-store';

const KEY = bookmarkIcons.key;
const SITE = 'https://site.example/';
const OTHER = 'https://other.example/';
const png = (text: string) => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;

async function setup(saved: BookmarkIconMap, urls: string[], page: { shortcuts?: string[]; loaded?: boolean } = {}) {
  const browser = createBrowserFake({ local: { [KEY]: saved } });
  const nodeMap = new Map<string, BookmarkNode>(urls.map((url, index) => [String(index), { id: String(index), title: url, url, syncing: false }]));
  const items = (page.shortcuts || []).map((url): ShortcutLink => ({ id: url, title: url, url, host: new URL(url).host }));
  const fitImage = vi.fn(async (_image: string, size: number) => png(`fitted to ${size}`));
  const icons = createBookmarkIcons({
    settings: createSettingsStore({ chromeApi: browser, settings: [] }),
    bookmarksRuntime: { getSnapshot: () => Object.freeze({ rootFolderId: '1', ready: page.loaded !== false, dirty: false, nodeMap, folderItemsCache: new Map() }) },
    shortcutList: { items },
    fitImage,
    getBuiltinIconUrl: (url) => `builtin:${url}`
  });
  await icons.ready;
  return { browser, icons, fitImage, saved: () => browser.storage.local.values[KEY] };
}

const target = (url: string, previousUrl = url, bookmarkId = '0') => ({ bookmarkId, previousUrl, url });

describe('the store of bookmark icons', () => {
  it('fits a large image to 128 px, keeps a small one as it is, and keeps both by address', async () => {
    const { icons, fitImage, saved } = await setup({}, [SITE]);
    const large = png('x'.repeat(5000));
    await icons.keep(SITE, 'custom', large);
    await icons.keep(OTHER, 'service', png('small'));

    expect(fitImage.mock.calls).toEqual([[large, 128]]);
    expect(saved()).toEqual({
      [getBookmarkIconKey(SITE)]: { source: 'custom', dataUrl: png('fitted to 128') },
      [getBookmarkIconKey(OTHER)]: { source: 'service', dataUrl: png('small') }
    });
    expect(icons.getIconUrl(SITE)).toBe(png('fitted to 128'));
  });

  it('shows a built-in icon from the address and gives an icon up', async () => {
    const { icons, saved } = await setup({ [getBookmarkIconKey(SITE)]: { source: 'builtin' } }, [SITE]);
    expect(icons.getIconUrl(SITE)).toBe(`builtin:${SITE}`);
    await icons.remove(SITE);

    expect(saved()).toEqual({});
  });

  it('moves an icon to the new address, and leaves it where another bookmark uses it', async () => {
    const mine = { source: 'custom' as const, dataUrl: png('mine') };
    const alone = await setup({ [getBookmarkIconKey(SITE)]: mine }, [SITE]);
    await alone.icons.save(target(OTHER, SITE), mine);
    expect(alone.saved()).toEqual({ [getBookmarkIconKey(OTHER)]: mine });

    const shared = await setup({ [getBookmarkIconKey(SITE)]: mine }, [SITE, SITE]);
    await shared.icons.save(target(OTHER, SITE), mine);
    expect(shared.saved()).toEqual({ [getBookmarkIconKey(SITE)]: mine, [getBookmarkIconKey(OTHER)]: mine });
  });

  it('leaves an icon behind where a shortcut uses it, or while the bookmarks are not loaded', async () => {
    const mine = { source: 'service' as const, dataUrl: png('mine') };
    for (const page of [{ shortcuts: [SITE] }, { loaded: false }]) {
      const { icons, saved } = await setup({ [getBookmarkIconKey(SITE)]: mine }, [SITE], page);
      await icons.save(target(OTHER, SITE), mine);
      expect(saved()).toEqual({ [getBookmarkIconKey(SITE)]: mine, [getBookmarkIconKey(OTHER)]: mine });
    }
  });

  it('does not write an image it has already', async () => {
    const large = png('x'.repeat(5000));
    const { icons, fitImage, saved } = await setup({ [getBookmarkIconKey(SITE)]: { source: 'service', dataUrl: large } }, [SITE]);
    await icons.keep(SITE, 'service', large);

    expect(fitImage).not.toHaveBeenCalled();
    expect(saved()).toEqual({ [getBookmarkIconKey(SITE)]: { source: 'service', dataUrl: large } });
  });

  it('keeps every icon of saves made together', async () => {
    const { icons, saved } = await setup({}, [SITE, OTHER]);
    await Promise.all([icons.keep(SITE, 'builtin', ''), icons.keep(OTHER, 'builtin', '')]);

    expect(Object.keys(Object(saved()))).toHaveLength(2);
  });

  it('makes room by dropping icons no bookmark or shortcut uses, and refuses one more when all are used', async () => {
    const urls = Array.from({ length: MAX_BOOKMARK_ICONS }, (_, index) => `https://site.example/${index}`);
    const full = Object.fromEntries(urls.map((url) => [getBookmarkIconKey(url), { source: 'builtin' as const }]));
    const unused = await setup(full, [SITE, urls[0]], { shortcuts: [urls[1]] });
    await unused.icons.save(target(SITE), { source: 'builtin' });
    expect(Object.keys(Object(unused.saved())).sort()).toEqual([SITE, urls[0], urls[1]].map(getBookmarkIconKey).sort());

    const used = await setup(full, [SITE, ...urls]);
    await expect(used.icons.save(target(SITE), { source: 'builtin' })).rejects.toThrow('Too many');
    expect(used.saved()).toEqual(full);
  });

  it('shows the icons a sync brings', async () => {
    const { browser, icons } = await setup({}, [SITE]);
    const changed = vi.fn();
    icons.shown.subscribe(changed);
    await browser.storage.local.set({ [KEY]: { [getBookmarkIconKey(SITE)]: { source: 'builtin' } } });

    await vi.waitFor(() => expect(icons.getIconUrl(SITE)).toBe(`builtin:${SITE}`));
    expect(changed).toHaveBeenCalled();
  });
});
