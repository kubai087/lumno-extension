// The icons kept by address: those chosen for bookmarks, and the images of
// the third-party icons chosen for shortcuts. A shortcut keeps its uploaded
// and built-in icons itself; shortcuts/site-icons.ts decides which one shows.
import { BOOKMARK_ICON_SIZE, MAX_BOOKMARK_ICONS, getBookmarkIconKey, normalizeBookmarkIcon, normalizeBookmarkIconMap } from '../../domain/bookmark-icons';
import type { BookmarkIcon, BookmarkIconMap, BookmarkIconSource } from '../../domain/bookmark-icons';
import { getDataUrlByteLength } from '../../domain/shortcut-icon-map';
import { bookmarkIcons } from '../../domain/settings/bookmarks';
import type { SettingsStore } from '../../platform/settings-store';
import { createStore } from '../../shared/state/store';
import { getShortcutUrl } from '../../domain/shortcuts/normalize';
import type { ShortcutIconStore } from '../shortcuts/shortcut-icon-store';
import type { ShortcutList } from '../shortcuts/shortcut-list';
import type { BookmarksRuntime } from './bookmarks-runtime';

// An image this small needs no fitting, whatever its size in pixels.
const SMALL_IMAGE_BYTES = 4 * 1024;

interface BookmarkIconsDeps {
  settings: Pick<SettingsStore, 'getStored' | 'include' | 'isRead' | 'set' | 'subscribe'>;
  bookmarksRuntime: Pick<BookmarksRuntime, 'getSnapshot'>;
  shortcutList: Pick<ShortcutList, 'items'>;
  fitImage: ShortcutIconStore['fitImage'];
  getBuiltinIconUrl(url: string): string;
}

// The bookmark an icon is saved for, '' for a shortcut; its address before
// and after the edit.
interface BookmarkIconTarget {
  bookmarkId: string;
  previousUrl: string;
  url: string;
}

function createBookmarkIcons(deps: BookmarkIconsDeps) {
  const { settings, bookmarksRuntime, shortcutList, fitImage, getBuiltinIconUrl } = deps;
  const shown = createStore<{ icons: BookmarkIconMap }>({ icons: {} });

  function showStored(): void {
    const icons = normalizeBookmarkIconMap(settings.getStored(bookmarkIcons));
    if (JSON.stringify(icons) !== JSON.stringify(shown.getSnapshot().icons)) shown.setState({ icons });
  }

  // Icons another page or a sync saved arrive here too.
  settings.subscribe(bookmarkIcons, showStored);
  const ready = settings.include(bookmarkIcons).then(showStored);

  function getIcon(url: unknown): BookmarkIcon | null {
    const key = getBookmarkIconKey(url);
    const { icons } = shown.getSnapshot();
    return key && Object.hasOwn(icons, key) ? icons[key] : null;
  }

  // The image to show for an address; '' means its favicon.
  function getIconUrl(url: string): string {
    const icon = getIcon(url);
    if (!icon) return '';
    return icon.source === 'builtin' ? getBuiltinIconUrl(url) : icon.dataUrl || '';
  }

  // The icon with its image made small; one that is small already stays as it
  // is, so devices that keep the same image keep the same bytes. Rejects when the image cannot be used.
  async function fit(source: BookmarkIconSource, image: string): Promise<BookmarkIcon> {
    if (source === 'builtin') return { source };
    const given = normalizeBookmarkIcon({ source, dataUrl: image });
    if (given && getDataUrlByteLength(image) <= SMALL_IMAGE_BYTES) return given;
    const icon = normalizeBookmarkIcon({ source, dataUrl: await fitImage(image, BOOKMARK_ICON_SIZE) });
    if (!icon) throw new Error('The image cannot be used as a bookmark icon');
    return icon;
  }

  // The addresses of the shortcuts and of the bookmarks other than
  // `exceptId`; null while the bookmarks are not loaded.
  function getUsedKeys(exceptId?: string): Set<string> | null {
    const { ready: loaded, nodeMap } = bookmarksRuntime.getSnapshot();
    if (!loaded) return null;
    const bookmarkUrls = [...nodeMap.values()].filter((node) => String(node.id) !== exceptId).map((node) => node.url);
    return new Set([...bookmarkUrls, ...shortcutList.items.map(getShortcutUrl)].filter(Boolean).map(getBookmarkIconKey));
  }

  // Each save starts from what the one before it left.
  let saving: Promise<unknown> = Promise.resolve();
  function save(target: BookmarkIconTarget, icon: BookmarkIcon | null): Promise<void> {
    const saved = saving.then(() => write(target, icon));
    saving = saved.catch(() => {});
    return saved;
  }

  async function write(target: BookmarkIconTarget, icon: BookmarkIcon | null): Promise<void> {
    await ready;
    // Writing the whole map over one that could not be read would lose it.
    if (!settings.isRead(bookmarkIcons)) throw new Error('Bookmark icons are unavailable');
    const key = getBookmarkIconKey(target.url);
    const previousKey = getBookmarkIconKey(target.previousUrl);
    let next = { ...shown.getSnapshot().icons };
    if (key !== previousKey && Object.hasOwn(next, previousKey) && getUsedKeys(target.bookmarkId)?.has(previousKey) === false) {
      delete next[previousKey];
    }
    if (icon) {
      if (!Object.hasOwn(next, key) && Object.keys(next).length >= MAX_BOOKMARK_ICONS) {
        // Icons outlive their bookmarks and shortcuts, which may come back by
        // undo or be on another device; they only go to make room.
        const used = getUsedKeys();
        if (used) next = Object.fromEntries(Object.entries(next).filter(([entryKey]) => used.has(entryKey)));
        if (Object.keys(next).length >= MAX_BOOKMARK_ICONS) throw new Error('Too many bookmark icons');
      }
      next[key] = icon;
    } else if (key === previousKey) {
      delete next[key];
    }
    if (JSON.stringify(next) === JSON.stringify(shown.getSnapshot().icons)) return;
    await settings.set(bookmarkIcons, next);
    showStored();
  }

  async function keep(url: string, source: BookmarkIconSource, image: string): Promise<void> {
    const kept = getIcon(url);
    if (kept && kept.source === source && kept.dataUrl === image) return;
    await save({ bookmarkId: '', previousUrl: url, url }, await fit(source, image));
  }

  function remove(url: string): Promise<void> {
    return save({ bookmarkId: '', previousUrl: url, url }, null);
  }

  return { shown, ready, getIcon, getIconUrl, fit, save, keep, remove };
}

type BookmarkIcons = ReturnType<typeof createBookmarkIcons>;

export { createBookmarkIcons };
export type { BookmarkIconTarget, BookmarkIcons, BookmarkIconsDeps };
