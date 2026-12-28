// What the read later list shows, derived from its state: the pages by
// day, and the page in front.
import { READ_LATER_OPEN_LIMIT, findReadLaterPageInTab, getReadLaterUrl, listReadLaterPages, listUnopenedReadLaterPages, removeReadLaterPages } from '../domain/read-later';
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
  // Whether a list was ever stored; one that was cleared still is.
  used: boolean;
  tabs: ReadLaterTabs;
  activeTab: ReadLaterActiveTab | null;
  // Removed pages still on their way out of the view.
  leaving: readonly ReadLaterPage[];
  now: number;
  // The page's language, as an HTML language tag.
  lang: string;
}

interface ReadLaterRowModel {
  url: string;
  title: string;
  host: string;
  // When it was saved, as text.
  saved: string;
  opened: boolean;
  // The page in the tab in front.
  current: boolean;
  leaving: boolean;
}

interface ReadLaterGroupModel {
  id: 'today' | 'yesterday' | 'week' | 'month' | 'earlier';
  label: string;
  rows: ReadLaterRowModel[];
}

interface ReadLaterEmptyModel {
  art: 'allRead' | 'readLater';
  title: string;
  text: string;
}

interface ReadLaterModel {
  title: string;
  // How many pages stay; '' when there is none.
  count: string;
  // Turned off while every page is opened already.
  openAll: { label: string; enabled: boolean };
  groups: ReadLaterGroupModel[];
  empty: ReadLaterEmptyModel | null;
  // The page in front, when it can be saved.
  savable: { tabId: number } | null;
}

function getHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (_error) {
    return url;
  }
}

// Midnight, that many days before today.
function getStartOfDay(now: number, daysAgo: number): number {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - daysAgo);
  return day.getTime();
}

// When a page was saved: the time for today and yesterday, whose group names
// the day, else the date, with its year when that is not this one.
function createSavedFormat(now: number, lang: string): (addedAt: number) => string {
  const yesterday = getStartOfDay(now, 1);
  const time = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' });
  const date = new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' });
  const fullDate = new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric' });
  return (addedAt) => {
    if (addedAt >= yesterday) return time.format(addedAt);
    return (new Date(addedAt).getFullYear() === new Date(now).getFullYear() ? date : fullDate).format(addedAt);
  };
}

function buildGroups(state: ReadLaterState, currentUrl: string, t: FormatMessage): ReadLaterGroupModel[] {
  const leaving = Object.fromEntries(state.leaving.map((page) => [page.url, page]));
  const pages = listReadLaterPages({ ...state.pages, ...leaving });
  const formatSaved = createSavedFormat(state.now, state.lang);
  const toRow = (page: ReadLaterPage): ReadLaterRowModel => ({
    url: page.url,
    title: page.title,
    host: getHost(page.url),
    saved: formatSaved(page.addedAt),
    opened: page.openedAt > 0,
    current: page.url === currentUrl,
    leaving: Object.hasOwn(leaving, page.url)
  });
  // Each group starts where the one before it ends.
  const periods: { id: ReadLaterGroupModel['id']; label: string; from: number }[] = [
    { id: 'today', label: t('read_later_group_today', 'Today'), from: getStartOfDay(state.now, 0) },
    { id: 'yesterday', label: t('read_later_group_yesterday', 'Yesterday'), from: getStartOfDay(state.now, 1) },
    { id: 'week', label: t('read_later_group_week', 'Previous 7 days'), from: getStartOfDay(state.now, 7) },
    { id: 'month', label: t('read_later_group_month', 'Previous 30 days'), from: getStartOfDay(state.now, 30) },
    { id: 'earlier', label: t('read_later_group_earlier', 'Earlier'), from: -Infinity }
  ];
  return periods.map(({ id, label, from }, index) => {
    const until = index ? periods[index - 1].from : Infinity;
    return { id, label, rows: pages.filter((page) => page.addedAt >= from && page.addedAt < until).map(toRow) };
  }).filter((group) => group.rows.length > 0);
}

// Opens the pages no tab holds yet, ten at a time.
function buildOpenAll(state: ReadLaterState, t: FormatMessage): ReadLaterModel['openAll'] {
  const waiting = listUnopenedReadLaterPages(state.pages, state.tabs).length;
  return {
    label: waiting > READ_LATER_OPEN_LIMIT
      ? t('read_later_open_some', 'Open {count}', { count: READ_LATER_OPEN_LIMIT })
      : t('read_later_open_all', 'Open all'),
    enabled: waiting > 0
  };
}

// A cleared list is an achievement; one never used says how to fill it.
function buildEmpty(used: boolean, t: FormatMessage): ReadLaterEmptyModel {
  return used
    ? {
        art: 'allRead',
        title: t('read_later_cleared_title', 'All clear, nice work'),
        text: t('read_later_cleared_text', '“Take rest; a field that has rested gives a bountiful crop.”')
      }
    : {
        art: 'readLater',
        title: t('read_later_empty_title', 'Nothing to read later'),
        text: t('read_later_empty_text', 'Right-click a page or a link, or click the Lumno icon, and choose Read later.')
      };
}

function buildModel(state: ReadLaterState, t: FormatMessage): ReadLaterModel {
  const { activeTab } = state;
  const reading = findReadLaterPageInTab(state.pages, state.tabs, activeTab);
  const groups = buildGroups(state, reading ? reading.url : '', t);
  const count = Object.keys(removeReadLaterPages(state.pages, state.leaving.map((page) => page.url))).length;
  return {
    title: t('read_later_title', 'Read later'),
    count: count ? String(count) : '',
    openAll: buildOpenAll(state, t),
    groups,
    empty: groups.length ? null : buildEmpty(state.used, t),
    savable: activeTab && !reading && getReadLaterUrl(activeTab.url)
      ? { tabId: activeTab.id }
      : null
  };
}

export { buildModel };
export type {
  FormatMessage,
  ReadLaterActiveTab,
  ReadLaterEmptyModel,
  ReadLaterGroupModel,
  ReadLaterModel,
  ReadLaterRowModel,
  ReadLaterState
};
