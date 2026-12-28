// What the read later list shows, derived from its state: the unread pages
// by day, the opened ones, the page being read, and what was just removed.
import { READ_LATER_OPEN_LIMIT, findReadLaterPageInTab, getReadLaterUrl, listReadLaterPages, listUnopenedReadLaterPages } from '../domain/read-later';
import type { ReadLaterPage, ReadLaterPages, ReadLaterTabs } from '../domain/read-later';

type FormatMessage = (key: string, fallback: string, values?: Readonly<Record<string, string | number>>) => string;

// The tab in front in the list's window.
interface ReadLaterActiveTab {
  id: number;
  url: string;
  title: string;
}

interface ReadLaterState {
  pages: ReadLaterPages;
  tabs: ReadLaterTabs;
  activeTab: ReadLaterActiveTab | null;
  // Pages removed a moment ago, which can still come back.
  removed: readonly ReadLaterPage[];
  now: number;
}

interface ReadLaterRowModel {
  url: string;
  title: string;
  host: string;
  opened: boolean;
  // The page in the tab in front.
  current: boolean;
}

interface ReadLaterGroupModel {
  id: 'today' | 'earlier' | 'opened';
  label: string;
  // A short line beside the label.
  hint: string;
  rows: ReadLaterRowModel[];
  // Removes the whole group at once.
  clearLabel: string;
}

interface ReadLaterModel {
  title: string;
  // Unread pages; '' when there is none.
  count: string;
  openAll: { label: string; tooltip: string } | null;
  groups: ReadLaterGroupModel[];
  empty: { title: string; text: string } | null;
  // The page in front: being read from the list, or one that can be saved.
  reading: { url: string; title: string; tabId: number; hasNext: boolean } | null;
  savable: { tabId: number; title: string } | null;
  undo: { label: string } | null;
}

function getHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (_error) {
    return url;
  }
}

function getStartOfDay(now: number): number {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

function buildGroups(state: ReadLaterState, currentUrl: string, t: FormatMessage): ReadLaterGroupModel[] {
  const { unread, opened } = listReadLaterPages(state.pages, state.now);
  const startOfDay = getStartOfDay(state.now);
  const toRow = (page: ReadLaterPage): ReadLaterRowModel => ({
    url: page.url,
    title: page.title,
    host: getHost(page.url),
    opened: page.openedAt > 0,
    current: page.url === currentUrl
  });
  const group = (id: ReadLaterGroupModel['id'], label: string, pages: readonly ReadLaterPage[]): ReadLaterGroupModel => ({
    id, label, hint: '', clearLabel: '', rows: pages.map(toRow)
  });
  return [
    group('today', t('read_later_group_today', 'Today'), unread.filter((page) => page.addedAt >= startOfDay)),
    group('earlier', t('read_later_group_earlier', 'Earlier'), unread.filter((page) => page.addedAt < startOfDay)),
    {
      ...group('opened', t('read_later_group_opened', 'Opened'), opened),
      hint: t('read_later_opened_hint', 'Removed 7 days after opening'),
      clearLabel: t('read_later_clear_opened', 'Remove all')
    }
  ].filter((item) => item.rows.length > 0);
}

// Opens the pages no tab holds yet, ten at a time.
function buildOpenAll(state: ReadLaterState, t: FormatMessage): ReadLaterModel['openAll'] {
  const waiting = listUnopenedReadLaterPages(state.pages, state.tabs, state.now).length;
  if (waiting < 2) return null;
  return {
    label: waiting > READ_LATER_OPEN_LIMIT
      ? t('read_later_open_some', 'Open {count}', { count: READ_LATER_OPEN_LIMIT })
      : t('read_later_open_all', 'Open all'),
    tooltip: t('read_later_open_all_tooltip', 'Opens in the background, in one tab group')
  };
}

function buildUndo(removed: readonly ReadLaterPage[], t: FormatMessage): ReadLaterModel['undo'] {
  if (!removed.length) return null;
  return {
    label: removed.length === 1
      ? t('read_later_removed_one', 'Removed: {title}', { title: removed[0].title })
      : t('read_later_removed_many', 'Removed {count} pages', { count: removed.length })
  };
}

function buildModel(state: ReadLaterState, t: FormatMessage): ReadLaterModel {
  const { activeTab } = state;
  const reading = findReadLaterPageInTab(state.pages, state.tabs, activeTab);
  const groups = buildGroups(state, reading ? reading.url : '', t);
  const { unread } = listReadLaterPages(state.pages, state.now);
  return {
    title: t('read_later_title', 'Read later'),
    count: unread.length ? String(unread.length) : '',
    openAll: buildOpenAll(state, t),
    groups,
    empty: groups.length ? null : {
      title: t('read_later_empty_title', 'Nothing to read later'),
      text: t('read_later_empty_text', 'Right-click a page or a link, or click the Lumno icon, and choose Read later.')
    },
    reading: reading && activeTab ? {
      url: reading.url,
      title: reading.title,
      tabId: activeTab.id,
      hasNext: unread.some((page) => page.url !== reading.url)
    } : null,
    savable: activeTab && !reading && getReadLaterUrl(activeTab.url)
      ? { tabId: activeTab.id, title: activeTab.title || activeTab.url }
      : null,
    undo: buildUndo(state.removed, t)
  };
}

export { buildModel };
export type {
  FormatMessage,
  ReadLaterActiveTab,
  ReadLaterGroupModel,
  ReadLaterModel,
  ReadLaterRowModel,
  ReadLaterState
};
