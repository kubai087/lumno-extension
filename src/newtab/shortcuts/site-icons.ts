// One icon for one address, wherever New Tab shows it: a shortcut, a
// bookmark on the bar or in a folder, whichever way the folder was opened.
// The icon is kept with the shortcut while there is one for the address, and
// with the bookmark icons (bookmarks/bookmark-icons.ts) otherwise; choosing
// an icon in any place changes it in all of them.
import { getShortcutUrl, isShortcutFolder } from '../../domain/shortcuts/normalize';
import type { ShortcutItem, ShortcutLink } from '../../domain/shortcuts/types';
import type { BookmarkIconSource } from '../../domain/bookmark-icons';
import * as ShortcutIconCache from '../../domain/favicon/shortcut-favicon/persisted';
import { createStore } from '../../shared/state/store';
import type { BookmarkIconTarget, BookmarkIcons } from '../bookmarks/bookmark-icons';
import type { BookmarksRuntime } from '../bookmarks/bookmarks-runtime';
import type { FolderItemIcon, FolderItemIconMap, FolderItemIconStore } from '../bookmarks/folder-item-icons';
import type { OnlineShortcutIcon, ShortcutDialogPayload } from '../react/shortcut-dialog';
import { shortcutEvents } from './shortcut-events';
import type { ShortcutFavicons } from './shortcut-favicons';
import { shortcutIconEvents } from './shortcut-icon-events';
import type { ShortcutList } from './shortcut-list';
import type { PersistShortcuts, ShortcutIconChange } from './shortcut-types';

interface SiteIconsDeps {
  shortcutList: Pick<ShortcutList, 'icons' | 'items'>;
  shortcutFavicons: Pick<ShortcutFavicons,
    'getShortcutDialogBuiltinIconUrl' | 'getShortcutFaviconDataUrl' | 'saveShortcutFaviconSnapshot'>;
  bookmarkIcons: Pick<BookmarkIcons, 'fit' | 'getIcon' | 'getIconUrl' | 'keep' | 'ready' | 'remove' | 'save' | 'shown'>;
  folderItemIconStore: Pick<FolderItemIconStore, 'entries' | 'get' | 'ready' | 'update'>;
  bookmarksRuntime: Pick<BookmarksRuntime, 'ensureReady' | 'getNode' | 'getSnapshot'>;
}

// The icon chosen for an address. An online icon whose image is not on this
// device yet has an empty `imageUrl`.
interface SiteIcon {
  source: BookmarkIconSource;
  imageUrl: string;
}

// The icon choice the edit dialog submitted.
interface SiteIconChoice {
  source: NonNullable<ShortcutDialogPayload['iconSource']>;
  action?: ShortcutDialogPayload['iconAction'];
  dataUrl?: string;
  onlineIcon?: OnlineShortcutIcon;
}

function getHref(url: unknown): string {
  const text = String(url || '').trim();
  try {
    return new URL(text).href;
  } catch {
    return text;
  }
}

function createSiteIcons(deps: SiteIconsDeps) {
  const { shortcutList, shortcutFavicons, bookmarkIcons, folderItemIconStore, bookmarksRuntime } = deps;
  // Changes whenever a bookmark may show another icon.
  const shown = createStore<{ revision: number }>({ revision: 0 });
  const redrawBookmarks = () => shown.setState({ revision: shown.getSnapshot().revision + 1 });

  shortcutEvents.on('changed', redrawBookmarks);
  shortcutEvents.on('stale', redrawBookmarks);
  shortcutIconEvents.on('snapshotSaved', ({ pageUrl }) => {
    // Only chosen online icons show on bookmarks, not every tile's favicon.
    if (shortcutList.items.some((item) => !isShortcutFolder(item) &&
        (item.iconSource === 'service' || item.iconSource === 'favicon-is') &&
        ShortcutIconCache.normalizePageUrl(item.url) === pageUrl)) redrawBookmarks();
  });
  bookmarkIcons.shown.subscribe(() => {
    // Shortcuts not loaded yet read the icons when they are.
    if (shortcutList.items.length) shortcutEvents.emit('stale', null);
    else redrawBookmarks();
  });

  // The website shortcuts by address, read again when the list is replaced.
  let indexedItems: readonly ShortcutItem[] | null = null;
  let shortcutsByUrl = new Map<string, ShortcutLink>();
  function findShortcut(url: unknown): ShortcutLink | null {
    if (indexedItems !== shortcutList.items) {
      indexedItems = shortcutList.items;
      shortcutsByUrl = new Map(indexedItems.flatMap((item) => (isShortcutFolder(item) ? [] : [[getHref(item.url), item]])));
    }
    return shortcutsByUrl.get(getHref(url)) || null;
  }

  // The icon a shortcut keeps itself; the browser's icon is no choice.
  function getOwnIcon(shortcut: ShortcutLink): SiteIcon | null {
    const image = shortcutList.icons[shortcut.id];
    if (image) return { source: 'custom', imageUrl: image };
    const source = shortcut.iconSource;
    if (source === 'builtin') {
      const imageUrl = shortcutFavicons.getShortcutDialogBuiltinIconUrl(shortcut.url);
      return imageUrl ? { source, imageUrl } : null;
    }
    return source === 'service' || source === 'favicon-is'
      ? { source, imageUrl: shortcutFavicons.getShortcutFaviconDataUrl(shortcut.url) }
      : null;
  }

  function getIcon(url: string): SiteIcon | null {
    const shortcut = findShortcut(url);
    const own = shortcut ? getOwnIcon(shortcut) : null;
    if (own && own.imageUrl) return own;
    const kept = bookmarkIcons.getIcon(url);
    if (!kept || (own && own.source !== kept.source)) return own;
    const imageUrl = bookmarkIcons.getIconUrl(url);
    return imageUrl ? { source: kept.source, imageUrl } : own;
  }

  // The image a tile shows in place of its favicon: its own, or the one
  // chosen for a bookmark of the same address. A built-in icon is drawn as
  // the tile's favicon (see getShortcutIconSource in shortcut-favicons.ts).
  function getShortcutIconDataUrl(shortcutId: unknown): string {
    const id = String(shortcutId || '').trim();
    const image = id ? shortcutList.icons[id] : '';
    if (image) return image;
    const shortcut = shortcutList.items.find((item) => item.id === id);
    if (!shortcut || isShortcutFolder(shortcut)) return '';
    const own = getOwnIcon(shortcut);
    const kept = bookmarkIcons.getIcon(shortcut.url);
    return kept && (!own || (!own.imageUrl && own.source === kept.source)) ? kept.dataUrl || '' : '';
  }

  // A bookmark's icon. Until 1.4.11 websites in shortcut folders kept icons
  // by bookmark id; one that has not moved to its address still shows.
  function getBookmarkIcon(bookmarkId: string, url: string): FolderItemIcon | null {
    const icon = getIcon(url);
    const saved = folderItemIconStore.get(bookmarkId);
    if (!icon) return saved;
    return {
      iconSource: icon.source,
      ...(icon.source !== 'builtin' && icon.imageUrl ? { dataUrl: icon.imageUrl } : {}),
      ...(saved && saved.shortcut ? { shortcut: saved.shortcut } : {})
    };
  }

  // The image to show for a bookmark; '' means its favicon.
  function getBookmarkIconUrl(bookmarkId: string, url: string): string {
    const icon = getIcon(url);
    if (icon && icon.imageUrl) return icon.imageUrl;
    const saved = folderItemIconStore.get(bookmarkId);
    if (!saved) return '';
    return saved.iconSource === 'builtin' ? shortcutFavicons.getShortcutDialogBuiltinIconUrl(url) : saved.dataUrl || '';
  }

  // The icon a bookmark has, for a shortcut made from it or an undo.
  function getFolderItemIcon(bookmarkId: string): FolderItemIcon | null {
    const node = bookmarksRuntime.getNode(bookmarkId);
    return node && node.url ? getBookmarkIcon(bookmarkId, node.url) : folderItemIconStore.get(bookmarkId);
  }

  function updateSavedEntries(changes: Readonly<Record<string, FolderItemIcon | null>>): Promise<FolderItemIconMap> {
    const snapshot = bookmarksRuntime.getSnapshot();
    return folderItemIconStore.update(changes, snapshot.ready ? (id) => snapshot.nodeMap.has(id) : undefined);
  }

  // Saves the icons shortcuts bring along as they become bookmarks: a chosen
  // icon by address, and what only a shortcut uses by bookmark id.
  async function updateFolderItemIcons(changes: Readonly<Record<string, FolderItemIcon | null>>): Promise<FolderItemIconMap> {
    const entries: Record<string, FolderItemIcon | null> = {};
    for (const [bookmarkId, entry] of Object.entries(changes)) {
      entries[bookmarkId] = entry;
      const url = bookmarksRuntime.getNode(bookmarkId)?.url;
      const source = entry && entry.iconSource;
      if (!entry || !url || !source || source === 'cache') continue;
      try {
        await bookmarkIcons.keep(url, source, entry.dataUrl || '');
        entries[bookmarkId] = entry.shortcut ? { shortcut: entry.shortcut } : null;
      } catch (error) {
        // It stays by bookmark id, where it still shows.
        console.warn('[Lumno] Failed to keep a bookmark icon', error);
      }
    }
    return updateSavedEntries(entries);
  }

  // Moves the icons still kept by bookmark id to their addresses. Where an
  // address has an icon already that one stays and the older goes, or it
  // would come back once the newer is given up.
  async function moveSavedIcons(): Promise<void> {
    await Promise.all([bookmarkIcons.ready, folderItemIconStore.ready]);
    const saved = Object.entries(folderItemIconStore.entries())
      .filter(([, entry]) => entry.iconSource && entry.iconSource !== 'cache');
    if (!saved.length) return;
    await bookmarksRuntime.ensureReady(false);
    for (const [bookmarkId, entry] of saved) {
      const url = bookmarksRuntime.getNode(bookmarkId)?.url;
      if (!url) continue;
      if (getIcon(url)?.imageUrl) await updateSavedEntries({ [bookmarkId]: entry.shortcut ? { shortcut: entry.shortcut } : null });
      else await updateFolderItemIcons({ [bookmarkId]: entry });
    }
  }

  // Call before the shortcuts are replaced by `next`, and what it returns
  // once they are saved: a bookmark takes over the icon of a shortcut that
  // left its address.
  function holdLeavingIcons(next: readonly ShortcutItem[]): () => Promise<void> {
    const nextUrls = new Set(next.map((item) => getHref(getShortcutUrl(item))));
    const leaving = shortcutList.items.flatMap((item) => {
      if (isShortcutFolder(item) || nextUrls.has(getHref(item.url))) return [];
      const icon = getOwnIcon(item);
      return icon && icon.imageUrl ? [{ url: item.url, icon }] : [];
    });
    return async () => {
      if (!leaving.length) return;
      // The bookmarks may not have been read while their section is hidden.
      if (!bookmarksRuntime.getSnapshot().ready) await bookmarksRuntime.ensureReady(false);
      const bookmarkUrls = new Set([...bookmarksRuntime.getSnapshot().nodeMap.values()].map((node) => getHref(node.url)));
      for (const { url, icon } of leaving) {
        if (!bookmarkUrls.has(getHref(url))) continue;
        await bookmarkIcons.keep(url, icon.source, icon.imageUrl).catch((error: unknown) => {
          console.warn('[Lumno] Failed to keep the icon of a removed shortcut', error);
        });
      }
    };
  }

  // The icon the choice stands for; null for the browser's own.
  function getChosenIcon(target: BookmarkIconTarget, choice: SiteIconChoice, current: SiteIcon | null): SiteIcon | null {
    const { source } = choice;
    if (source === 'cache') return null;
    if (source === 'builtin') return { source, imageUrl: '' };
    if (source === 'custom' && choice.action === 'replace' && choice.dataUrl) return { source, imageUrl: choice.dataUrl };
    if (source !== 'custom' && choice.onlineIcon && choice.onlineIcon.dataUrl) return { source, imageUrl: choice.onlineIcon.dataUrl };
    // An unchanged choice keeps its image; an online one until the address
    // changes.
    return current && current.source === source &&
      (source === 'custom' || getHref(target.previousUrl) === getHref(target.url)) ? current : null;
  }

  async function saveToShortcut(shortcut: ShortcutLink, icon: SiteIcon | null, choice: SiteIconChoice, persistShortcuts: PersistShortcuts): Promise<void> {
    const iconSource: ShortcutLink['iconSource'] = icon ? icon.source : 'cache';
    const change: ShortcutIconChange = icon && icon.source === 'custom'
      ? { shortcutId: shortcut.id, action: 'replace', dataUrl: icon.imageUrl }
      : { shortcutId: shortcut.id, action: 'remove' };
    const items = shortcutList.items.map((item): ShortcutItem => (item.id === shortcut.id ? { ...shortcut, iconSource } : item));
    if (!await persistShortcuts(items, '', change)) throw new Error('The shortcut did not keep the icon');
    const pageUrl = ShortcutIconCache.normalizePageUrl(shortcut.url);
    if (icon && icon.source !== 'custom' && icon.source !== 'builtin' && pageUrl) {
      shortcutFavicons.saveShortcutFaviconSnapshot(pageUrl, icon.imageUrl, choice.onlineIcon?.sourceUrl, true);
      shortcutEvents.emit('stale', null);
    }
    await bookmarkIcons.remove(shortcut.url);
  }

  // Readies the icon chosen for a bookmark and returns what saves it once the
  // bookmark itself is saved. Rejects when the image cannot be used.
  async function prepareBookmarkSave(target: BookmarkIconTarget, choice: SiteIconChoice, persistShortcuts: PersistShortcuts): Promise<() => Promise<void>> {
    const saved = folderItemIconStore.get(target.bookmarkId);
    const entry = getBookmarkIcon(target.bookmarkId, target.previousUrl);
    const current: SiteIcon | null = entry && entry.iconSource && entry.iconSource !== 'cache'
      ? { source: entry.iconSource, imageUrl: entry.dataUrl || '' } : null;
    const icon = getChosenIcon(target, choice, current);
    const moved = getHref(target.previousUrl) !== getHref(target.url);
    const unchanged = icon === current || (icon?.source === 'builtin' && current?.source === 'builtin');
    if (unchanged && !moved) return async () => {};
    const clearSaved = async () => {
      if (saved && saved.iconSource) await updateSavedEntries({ [target.bookmarkId]: saved.shortcut ? { shortcut: saved.shortcut } : null });
    };
    const shortcut = findShortcut(target.url);
    // A bookmark that had no choice takes the icon its new address has.
    if (!shortcut || unchanged && !icon) {
      const fitted = icon && await bookmarkIcons.fit(icon.source, icon.imageUrl);
      return async () => {
        await bookmarkIcons.save(target, fitted);
        await clearSaved();
      };
    }
    return async () => {
      await saveToShortcut(shortcut, icon, choice, persistShortcuts);
      if (moved) await bookmarkIcons.save(target, null);
      await clearSaved();
    };
  }

  // The icon the edit dialog of a shortcut starts from.
  function getShortcutEditIcon(shortcut: ShortcutLink): { iconSource?: ShortcutLink['iconSource']; iconDataUrl: string; iconPreviewUrl: string } {
    const icon = getIcon(shortcut.url);
    return {
      iconSource: icon ? icon.source : shortcut.iconSource,
      iconDataUrl: icon && icon.source === 'custom' ? icon.imageUrl : '',
      iconPreviewUrl: icon ? icon.imageUrl : ''
    };
  }

  // The image a shortcut must take over when its dialog kept a custom icon
  // that so far belongs to a bookmark; '' when it has its own.
  function getKeptCustomImage(shortcut: ShortcutLink): string {
    const icon = shortcutList.icons[shortcut.id] ? null : getIcon(shortcut.url);
    return icon && icon.source === 'custom' ? icon.imageUrl : '';
  }

  // Call once a shortcut's dialog is saved: from then on the shortcut holds
  // the icon of its address.
  async function finishShortcutSave(url: string, previousUrl: string, choice: Pick<SiteIconChoice, 'source' | 'onlineIcon'>): Promise<void> {
    const kept = bookmarkIcons.getIcon(url);
    if (!kept) return;
    const hasImage = Boolean(choice.onlineIcon && choice.onlineIcon.dataUrl);
    const isOnline = choice.source === 'service' || choice.source === 'favicon-is';
    // The shortcut has no copy of an online image its dialog did not fetch.
    if (isOnline && !hasImage && kept.source === choice.source) return;
    // Nobody chose the browser's icon for an address just typed in.
    if (choice.source === 'cache' && !hasImage && getHref(url) !== getHref(previousUrl)) return;
    await bookmarkIcons.remove(url);
  }

  return {
    shown,
    getShortcutIconDataUrl,
    getBookmarkIcon,
    getBookmarkIconUrl,
    getFolderItemIcon,
    updateFolderItemIcons,
    moveSavedIcons,
    holdLeavingIcons,
    prepareBookmarkSave,
    getShortcutEditIcon,
    getKeptCustomImage,
    finishShortcutSave
  };
}

type SiteIcons = ReturnType<typeof createSiteIcons>;

export { createSiteIcons };
export type { SiteIconChoice, SiteIcons, SiteIconsDeps };
