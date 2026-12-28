// The icons chosen for bookmarks, as stored: small PNG data URLs in
// chrome.storage.local, keyed by a hash of the bookmark's address. A
// bookmark id only means something on one device, while the address is the
// same on every device, so WebDAV can carry the choices; bookmarks with one
// address share their icon.
import { hashText } from './bookmark-folder-reference';
import { getDataUrlByteLength, normalizeIconDataUrl } from './shortcut-icon-map';

// 'builtin' is resolved from the address when shown; every other source
// keeps the image it produced. A bookmark on its automatic icon has no entry.
type BookmarkIconSource = 'custom' | 'service' | 'favicon-is' | 'builtin';

interface BookmarkIcon {
  source: BookmarkIconSource;
  // Absent for 'builtin' only.
  dataUrl?: string;
}

// The icons by getBookmarkIconKey().
type BookmarkIconMap = Record<string, BookmarkIcon>;

// The largest a bookmark icon shows is 22 px, so 64 px stays sharp on dense
// screens and holds an image to at most about 17 KB.
const BOOKMARK_ICON_SIZE = 64;
const MAX_BOOKMARK_ICON_BYTES = 24 * 1024;
// How many icons one device adds. Merging two devices may go past it: a
// sync drops nothing to fit.
const MAX_BOOKMARK_ICONS = 200;
const BOOKMARK_ICON_KEY_PATTERN = /^[a-f0-9]{16}$/;

function isBookmarkIconSource(value: unknown): value is BookmarkIconSource {
  return value === 'custom' || value === 'service' || value === 'favicon-is' || value === 'builtin';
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
  return dataUrl && getDataUrlByteLength(dataUrl) <= MAX_BOOKMARK_ICON_BYTES ? { source: value.source, dataUrl } : null;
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
  isBookmarkIconSource,
  normalizeBookmarkIcon,
  normalizeBookmarkIconMap
};
export type { BookmarkIcon, BookmarkIconMap, BookmarkIconSource };
