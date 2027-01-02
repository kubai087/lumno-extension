// The read later list, the tabs its pages are read in, how a removed page
// leaves it, and its item in the page context menu.
import { getReadLaterUrl, normalizeReadLaterPages } from '../read-later';
import type { ReadLaterTabs } from '../read-later';
import { defineSetting } from './define';
import { custom, flag, isRecord, oneOf } from './schema';

const readLaterPages = defineSetting({
  key: '_x_extension_read_later_pages_2026_unique_',
  area: 'device',
  sync: 'webdav',
  content: true,
  schema: custom(normalizeReadLaterPages)
});

// People who never use it can take it out of the menu.
const readLaterMenuEnabled = defineSetting({
  key: '_x_extension_read_later_menu_enabled_2026_unique_',
  area: 'preferences',
  sync: 'browser',
  schema: flag(true)
});

const READ_LATER_REMOVAL_EFFECTS = ['peel', 'burn'] as const;
type ReadLaterRemovalEffect = typeof READ_LATER_REMOVAL_EFFECTS[number];

const readLaterRemovalEffect = defineSetting({
  key: '_x_extension_read_later_removal_effect_2026_unique_',
  area: 'preferences',
  sync: 'browser',
  schema: oneOf(READ_LATER_REMOVAL_EFFECTS, 'peel')
});

// The tabs the list's pages were opened in.
const readLaterTabs = defineSetting({
  key: '_x_extension_read_later_tabs_2026_unique_',
  area: 'session',
  schema: custom((value): ReadLaterTabs => (isRecord(value)
    ? Object.fromEntries(Object.entries(value).flatMap(([tabId, entry]) => {
      const url = isRecord(entry) ? getReadLaterUrl(entry.url) : '';
      return url && isRecord(entry) ? [[tabId, { url, landedUrl: String(entry.landedUrl || '') }]] : [];
    }))
    : {}))
});

// The bookmark folder chosen last in the list; its ID means nothing on
// another device.
const readLaterBookmarkFolder = defineSetting({
  key: '_x_extension_read_later_bookmark_folder_2026_unique_',
  area: 'device',
  schema: custom((value) => (typeof value === 'string' ? value : ''))
});

export {
  READ_LATER_REMOVAL_EFFECTS,
  readLaterBookmarkFolder,
  readLaterMenuEnabled,
  readLaterPages,
  readLaterRemovalEffect,
  readLaterTabs
};
export type { ReadLaterRemovalEffect };
