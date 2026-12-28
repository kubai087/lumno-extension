// The icons chosen for bookmarks, and the images of the third-party icons
// chosen for shortcuts, as stored: PNG data URLs in chrome.storage.local,
// keyed by a hash of the address. A bookmark id only means something on one
// device, while the address is the same on every device, so WebDAV can carry
// the choices; everything with one address shares its icon.
import { hashText } from './bookmark-folder-reference';
import { MAX_OUTPUT_BYTES, normalizeIconDataUrl } from './shortcut-icon-map';

// 'builtin' is resolved from the address when shown; every other source
// keeps the image it produced. A bookmark on its automatic icon has no entry.
type BookmarkIconSource = 'custom' | OnlineIconSource | 'builtin';

// The third-party icon services.
type OnlineIconSource = 'service' | 'favicon-is';

interface BookmarkIcon {
  source: BookmarkIconSource;
  // Absent for 'builtin' only.
  dataUrl?: string;
}

// The icons by getBookmarkIconKey().
type BookmarkIconMap = Record<string, BookmarkIcon>;

// Shortcut tiles show these images too, so they have the size and the limit
// of the icons uploaded for shortcuts (shortcut-icon-map.ts).
const BOOKMARK_ICON_SIZE = 128;
const MAX_BOOKMARK_ICON_BYTES = MAX_OUTPUT_BYTES;
// How many icons one device adds: room for every shortcut and as many
// bookmarks. Merging two devices may go past it: a sync drops nothing to fit.
const MAX_BOOKMARK_ICONS = 400;
const BOOKMARK_ICON_KEY_PATTERN = /^[a-f0-9]{16}$/;

function isOnlineIconSource(value: unknown): value is OnlineIconSource {
  return value === 'service' || value === 'favicon-is';
}

function isBookmarkIconSource(value: unknown): value is BookmarkIconSource {
  return value === 'custom' || value === 'builtin' || isOnlineIconSource(value);
}

// The key of an address's icon; '' without an address.
function getBookmarkIconKey(url: unknown): string {
  const text = String(url || '').trim();
  if (!text) return '';
  try {
    return hashText(new URL(text).href);
  } catch {
    return hashText(text);
  }
}

function normalizeBookmarkIcon(value: unknown): BookmarkIcon | null {
  if (!value || typeof value !== 'object' || !('source' in value) || !isBookmarkIconSource(value.source)) return null;
  if (value.source === 'builtin') return { source: 'builtin' };
  const dataUrl = normalizeIconDataUrl('dataUrl' in value ? value.dataUrl : '');
  return dataUrl ? { source: value.source, dataUrl } : null;
}

// The image kept for an address from this third-party service; '' without one.
function getOnlineIconImage(icon: BookmarkIcon | null | undefined, source: unknown): string {
  return icon && icon.source === source && isOnlineIconSource(source) ? icon.dataUrl || '' : '';
}

function normalizeBookmarkIconMap(value: unknown): BookmarkIconMap {
  const icons: BookmarkIconMap = {};
  Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {}).forEach(([key, entry]) => {
    const icon = BOOKMARK_ICON_KEY_PATTERN.test(key) ? normalizeBookmarkIcon(entry) : null;
    if (icon) icons[key] = icon;
  });
  return icons;
}

export {
  BOOKMARK_ICON_KEY_PATTERN,
  BOOKMARK_ICON_SIZE,
  MAX_BOOKMARK_ICONS,
  MAX_BOOKMARK_ICON_BYTES,
  getBookmarkIconKey,
  getOnlineIconImage,
  isBookmarkIconSource,
  isOnlineIconSource,
  normalizeBookmarkIcon,
  normalizeBookmarkIconMap
};
export type { BookmarkIcon, BookmarkIconMap, BookmarkIconSource, OnlineIconSource };
