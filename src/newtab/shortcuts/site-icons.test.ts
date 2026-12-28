import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBookmarkIconKey, type BookmarkIconMap } from '../../domain/bookmark-icons';
import { bookmarkIcons as bookmarkIconsSetting } from '../../domain/settings/bookmarks';
import type { ShortcutLink } from '../../domain/shortcuts/types';
import { createSettingsStore } from '../../platform/settings-store';
import { createBrowserFake } from '../../../tests/fakes/browser';
import { createBookmarkIcons } from '../bookmarks/bookmark-icons';
import type { BookmarkNode } from '../bookmarks/bookmarks-store';
import { createStore as createFolderItemIconStore, type FolderItemIconMap } from '../bookmarks/folder-item-icons';
import { shortcutEvents } from './shortcut-events';
import { ShortcutList } from './shortcut-list';
import type { PersistShortcuts } from './shortcut-types';
import { createSiteIcons } from './site-icons';

// One icon for one address: what a shortcut and the bookmarks of its address
// show, and where a choice made in either is kept.

const SITE = 'https://site.example/';
const OTHER = 'https://other.example/';
const png = (text: string) => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;

afterEach(() => vi.unstubAllGlobals());

interface Saved {
  shortcuts?: ShortcutLink[];
  images?: Record<string, string>;
  bookmarks?: Record<string, string>;
  icons?: BookmarkIconMap;
  folderItems?: FolderItemIconMap;
  snapshots?: Record<string, string>;
}

const shortcut = (fields: Partial<ShortcutLink> = {}): ShortcutLink => ({ id: 's', title: 'Site', url: SITE, host: 'site.example', ...fields });
const kept = (url: string, text: string) => ({ [getBookmarkIconKey(url)]: { source: 'custom' as const, dataUrl: png(text) } });

async function setup(saved: Saved) {
  const folderKey = 'folder-items';
  const browser = createBrowserFake({ local: { [bookmarkIconsSetting.key]: saved.icons || {}, [folderKey]: saved.folderItems || {} } });
  vi.stubGlobal('chrome', browser);
  const nodeMap = new Map<string, BookmarkNode>(Object.entries(saved.bookmarks || {}).map(([id, url]) => [id, { id, title: id, url, syncing: false }]));
  const bookmarksRuntime = {
    ensureReady: async () => true,
    getNode: (id: unknown) => nodeMap.get(String(id)) || null,
    getSnapshot: () => Object.freeze({ rootFolderId: '1', ready: true, dirty: false, nodeMap, folderItemsCache: new Map() })
  };
  const shortcutList = new ShortcutList();
  shortcutList.replaceItems(saved.shortcuts || []);
  shortcutList.replaceIcons(saved.images || {});
  const snapshots = { ...saved.snapshots };
  const getBuiltinIconUrl = (url: unknown) => `builtin:${String(url)}`;
  const icons = createBookmarkIcons({
    settings: createSettingsStore({ chromeApi: browser, settings: [] }),
    bookmarksRuntime,
    fitImage: async (image) => image,
    getBuiltinIconUrl
  });
  const folderItemIconStore = createFolderItemIconStore({ storageArea: browser.storage.local, storageKey: folderKey, chrome: browser });
  const site = createSiteIcons({
    shortcutList,
    shortcutFavicons: {
      getShortcutDialogBuiltinIconUrl: getBuiltinIconUrl,
      getShortcutFaviconDataUrl: (url) => snapshots[String(url)] || '',
      saveShortcutFaviconSnapshot: (url, dataUrl) => (snapshots[url] = String(dataUrl))
    },
    bookmarkIcons: icons,
    folderItemIconStore,
    bookmarksRuntime
  });
  await Promise.all([icons.ready, folderItemIconStore.ready]);
  // What saving the shortcuts does with their list and images.
  const persist: PersistShortcuts = async (items, _toast, change) => {
    const keepLeaving = site.holdLeavingIcons(items);
    const images = { ...shortcutList.icons };
    [change || []].flat().forEach((one) => {
      if (one.action === 'replace') images[one.shortcutId] = one.dataUrl;
      else delete images[one.shortcutId];
    });
    shortcutList.replaceItems([...items]);
    shortcutList.replaceIcons(images);
    await keepLeaving();
    shortcutEvents.emit('changed', { animateLayout: false });
    return true;
  };
  return {
    site, shortcutList, persist,
    icons: () => browser.storage.local.values[bookmarkIconsSetting.key],
    folderItems: () => browser.storage.local.values[folderKey]
  };
}

const target = { bookmarkId: 'b', previousUrl: SITE, url: SITE };

describe('the icon an address shows', () => {
  it('is the shortcut\'s in the shortcuts and on its bookmarks', async () => {
    const custom = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: SITE }, icons: kept(SITE, 'older') });
    expect(custom.site.getShortcutIconDataUrl('s')).toBe(png('mine'));
    expect(custom.site.getBookmarkIconUrl('b', 'https://site.example')).toBe(png('mine'));
    expect(custom.site.getBookmarkIconUrl('x', OTHER)).toBe('');

    const online = await setup({ shortcuts: [shortcut({ iconSource: 'service' })], snapshots: { [SITE]: png('online') } });
    expect(online.site.getBookmarkIconUrl('b', SITE)).toBe(png('online'));
  });

  it('is the bookmark\'s while the shortcut has no choice of its own', async () => {
    for (const iconSource of [undefined, 'cache' as const]) {
      const { site } = await setup({ shortcuts: [shortcut({ iconSource })], icons: kept(SITE, 'bar'), snapshots: { [SITE]: png('favicon') } });
      expect(site.getShortcutIconDataUrl('s')).toBe(png('bar'));
      expect(site.getBookmarkIconUrl('b', SITE)).toBe(png('bar'));
      expect(site.getShortcutEditIcon(shortcut({ iconSource }))).toEqual({ iconSource: 'custom', iconDataUrl: png('bar'), iconPreviewUrl: png('bar') });
    }
  });

  it('does not take a tile\'s automatic favicon for a choice', async () => {
    const { site } = await setup({ shortcuts: [shortcut()], snapshots: { [SITE]: png('favicon') } });

    expect(site.getBookmarkIcon('b', SITE)).toBeNull();
  });
});

describe('choosing an icon for a bookmark', () => {
  it('changes the shortcut of its address, which then keeps the only copy', async () => {
    const page = await setup({ shortcuts: [shortcut()], bookmarks: { b: SITE }, icons: kept(SITE, 'older') });
    const changed = vi.fn();
    page.site.shown.subscribe(changed);
    await (await page.site.prepareBookmarkSave(target, { source: 'custom', action: 'replace', dataUrl: png('new') }, page.persist))();

    expect(page.shortcutList.items).toMatchObject([{ iconSource: 'custom' }]);
    expect(page.shortcutList.icons).toEqual({ s: png('new') });
    expect(page.icons()).toEqual({});
    expect(page.site.getBookmarkIconUrl('b', SITE)).toBe(png('new'));
    expect(changed).toHaveBeenCalled();
  });

  it('gives the browser\'s icon back to both', async () => {
    const page = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: SITE }, icons: kept(SITE, 'older') });
    await (await page.site.prepareBookmarkSave(target, { source: 'cache' }, page.persist))();

    expect(page.shortcutList.items).toMatchObject([{ iconSource: 'cache' }]);
    expect(page.shortcutList.icons).toEqual({});
    expect(page.site.getBookmarkIcon('b', SITE)).toBeNull();
  });

  it('saves nothing when the icon was left alone', async () => {
    const page = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: SITE } });
    const persist = vi.fn(page.persist);
    await (await page.site.prepareBookmarkSave(target, { source: 'custom', action: 'keep' }, persist))();

    expect(persist).not.toHaveBeenCalled();
    expect(page.icons()).toEqual({});
  });

  it('leaves the icon of the address a bookmark without one moves to', async () => {
    const page = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: OTHER } });
    await (await page.site.prepareBookmarkSave({ bookmarkId: 'b', previousUrl: OTHER, url: SITE }, { source: 'cache' }, page.persist))();

    expect(page.shortcutList.icons).toEqual({ s: png('mine') });
  });
});

describe('changing the shortcuts', () => {
  it('leaves a removed shortcut\'s icon to the bookmark of its address', async () => {
    const page = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: SITE } });
    await page.persist([]);

    expect(page.icons()).toEqual(kept(SITE, 'mine'));
  });

  it('keeps nothing for an address without a bookmark', async () => {
    const page = await setup({ shortcuts: [shortcut({ iconSource: 'custom' })], images: { s: png('mine') }, bookmarks: { b: OTHER } });
    await page.persist([]);

    expect(page.icons()).toEqual({});
  });

  it('drops the bookmark\'s copy once the shortcut\'s dialog has saved a choice', async () => {
    const page = await setup({ shortcuts: [shortcut()], bookmarks: { b: SITE }, icons: kept(SITE, 'bar') });
    expect(page.site.getKeptCustomImage(shortcut())).toBe(png('bar'));
    await page.site.finishShortcutSave(SITE, '', { source: 'cache' });
    expect(page.icons()).toEqual(kept(SITE, 'bar'));
    await page.site.finishShortcutSave(SITE, SITE, { source: 'cache' });
    expect(page.icons()).toEqual({});
  });
});

describe('icons saved by bookmark id before', () => {
  it('move to their addresses, with what the shortcut had kept behind', async () => {
    const page = await setup({
      bookmarks: { b: SITE, c: OTHER },
      icons: kept(OTHER, 'bar'),
      folderItems: {
        b: { iconSource: 'custom', dataUrl: png('folder'), shortcut: { iconPlate: 'on' } },
        c: { iconSource: 'custom', dataUrl: png('folder') }
      }
    });
    expect(page.site.getBookmarkIconUrl('b', SITE)).toBe(png('folder'));
    await page.site.moveSavedIcons();

    expect(page.icons()).toEqual({ ...kept(SITE, 'folder'), ...kept(OTHER, 'bar') });
    expect(page.folderItems()).toEqual({ b: { shortcut: { iconPlate: 'on' } } });
    expect(page.site.getBookmarkIcon('b', SITE)).toEqual({ iconSource: 'custom', dataUrl: png('folder'), shortcut: { iconPlate: 'on' } });
  });
});
