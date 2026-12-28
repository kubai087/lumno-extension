import { describe, expect, it } from 'vitest';
import { readLaterPages } from '../../domain/settings/read-later';
import { recentMode } from '../../domain/settings/recent-sites';
import type { RecentMode } from '../../domain/settings/recent-sites';
import type { Setting } from '../../domain/settings/define';
import { getShownRecentMode, listReadLaterCards } from './read-later-cards';

function settingsWith(mode: RecentMode, pages: Record<string, unknown>) {
  const values: Record<string, unknown> = { [recentMode.key]: mode, [readLaterPages.key]: pages };
  return { get: <T>(setting: Setting<T>): T => setting.parse(values[setting.key]) };
}

const UNREAD = { url: 'https://a.example/', title: 'A', addedAt: 1, openedAt: 0 };
const NEWER = { url: 'https://b.example/', title: 'B', addedAt: 2, openedAt: 0 };
const OPENED = { url: 'https://c.example/', title: 'C', addedAt: 3, openedAt: Date.now() };

describe('Read later cards on the New Tab', () => {
  it('are the saved pages, opened ones included, the last saved first', () => {
    const settings = settingsWith('readLater', { [UNREAD.url]: UNREAD, [NEWER.url]: NEWER, [OPENED.url]: OPENED });
    expect(listReadLaterCards(settings).map((card) => [card.title, card.savedForLater])).toEqual([['C', true], ['B', true], ['A', true]]);
    expect(getShownRecentMode(settings)).toBe('readLater');
  });

  it('give way to the recent visits only once the list is empty', () => {
    expect(getShownRecentMode(settingsWith('readLater', { [OPENED.url]: OPENED }))).toBe('readLater');
    expect(getShownRecentMode(settingsWith('readLater', {}))).toBe('latest');
    expect(getShownRecentMode(settingsWith('most', {}))).toBe('most');
  });
});
