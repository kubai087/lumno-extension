import { describe, expect, it } from 'vitest';
import { missingMessages } from '../../tests/fakes/locale-messages';
import type { ReadLaterPage } from '../domain/read-later';
import { buildModel } from './model';
import type { ReadLaterState } from './model';

const NOW = new Date(2026, 11, 28, 15, 0).getTime();
const HOUR = 60 * 60 * 1000;

const t = (_key: string, fallback: string, values: Readonly<Record<string, string | number>> = {}) =>
  Object.entries(values).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), fallback);

function page(name: string, addedAt: number, openedAt = 0): ReadLaterPage {
  return { url: `https://www.${name}.example/`, title: name, addedAt, openedAt };
}

function state(pages: readonly ReadLaterPage[], overrides: Partial<ReadLaterState> = {}): ReadLaterState {
  return {
    pages: Object.fromEntries(pages.map((each) => [each.url, each])),
    used: true,
    tabs: {},
    activeTab: null,
    leaving: [],
    now: NOW,
    lang: 'en',
    ...overrides
  };
}

const LIST = [page('a', NOW - HOUR), page('b', NOW - 30 * HOUR), page('c', NOW - 36 * HOUR, NOW - HOUR)];

describe('Read later list model', () => {
  it('groups pages by the day they were saved, and leaves opened ones in place', () => {
    const model = buildModel(state(LIST), t);
    expect(model.groups.map((group) => [group.id, group.rows.map((row) => row.title)])).toEqual([
      ['today', ['a']], ['yesterday', ['b', 'c']]
    ]);
    expect(model.groups[0].rows[0].host).toBe('a.example');
    expect(model.groups[1].rows.map((row) => row.opened)).toEqual([false, true]);
    expect(model.count).toBe('3');
    expect(model.empty).toBeNull();
  });

  it('tells older pages apart by the week, the month and before, and says when each was saved', () => {
    const at = (month: number, day: number, hour = 9, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute).getTime();
    const pages = [
      page('today', at(12, 28, 0)), page('yesterday', at(12, 27, 23, 59)), page('week', at(12, 26)), page('week-end', at(12, 21, 0)),
      page('month', at(12, 20, 23)), page('month-end', at(11, 28, 0)), page('earlier', at(11, 27, 23)), page('last-year', at(3, 4, 9, 0, 2025))
    ];
    const read = (lang: string) => buildModel(state(pages, { lang }), t).groups
      .map((group) => [group.id, group.rows.map((row) => `${row.title} ${row.saved}`.replace(/\s/g, ' '))]);
    expect(read('en')).toEqual([
      ['today', ['today 12:00 AM']], ['yesterday', ['yesterday 11:59 PM']],
      ['week', ['week Dec 26', 'week-end Dec 21']], ['month', ['month Dec 20', 'month-end Nov 28']],
      ['earlier', ['earlier Nov 27', 'last-year Mar 4, 2025']]
    ]);
    expect(read('zh-CN')[4]).toEqual(['earlier', ['earlier 11月27日', 'last-year 2025年3月4日']]);
  });

  it('says how to add a page while none was ever saved', () => {
    const model = buildModel(state([], { used: false }), t);
    expect(model.groups).toEqual([]);
    expect(model.count).toBe('');
    expect(model.openAll.enabled).toBe(false);
    expect(model.empty).toMatchObject({ art: 'readLater', title: 'Nothing to read later' });
  });

  it('congratulates on a cleared list, once the last page has left the view', () => {
    expect(buildModel(state([], { leaving: [LIST[0]] }), t).empty).toBeNull();
    expect(buildModel(state([]), t).empty).toMatchObject({ art: 'allRead', title: 'All clear, nice work' });
  });

  it('opens ten pages at a time, leaving out the ones already in a tab', () => {
    const many = Array.from({ length: 12 }, (_, index) => page(`p${index}`, NOW - index));
    expect(buildModel(state(many), t).openAll).toEqual({ label: 'Open 10', enabled: true });
    const tabs = Object.fromEntries(many.slice(0, 10).map((each, index) => [index, { url: each.url, landedUrl: '' }]));
    expect(buildModel(state(many, { tabs }), t).openAll).toEqual({ label: 'Open all', enabled: true });
    expect(buildModel(state([LIST[0]]), t).openAll.enabled).toBe(true);
    expect(buildModel(state([LIST[2]]), t).openAll).toEqual({ label: 'Open all', enabled: false });
  });

  it('marks the page in front, also after a redirect, or offers to add it', () => {
    const reading = buildModel(state(LIST, {
      activeTab: { id: 4, url: 'https://moved.example/a', title: 'A' },
      tabs: { 4: { url: LIST[0].url, landedUrl: 'https://moved.example/a' } }
    }), t);
    expect(reading.savable).toBeNull();
    expect(reading.groups[0].rows[0].current).toBe(true);

    const other = buildModel(state(LIST, { activeTab: { id: 5, url: 'https://new.example/', title: 'New' } }), t);
    expect(other.groups.flatMap((group) => group.rows).some((row) => row.current)).toBe(false);
    expect(other.savable).toEqual({ tabId: 5 });

    const browserPage = buildModel(state(LIST, { activeTab: { id: 6, url: 'chrome://settings/', title: 'Settings' } }), t);
    expect(browserPage.savable).toBeNull();
  });

  it('keeps a leaving page in its place without counting it', () => {
    [LIST, [LIST[0], LIST[2]]].forEach((stored) => {
      const model = buildModel(state(stored, { leaving: [LIST[1]] }), t);
      expect(model.groups[1].rows.map((row) => [row.title, row.leaving])).toEqual([['b', true], ['c', false]]);
      expect(model.count).toBe('2');
    });
  });

  it('uses only words every language has', () => {
    const keys = new Set<string>();
    const record = (key: string, fallback: string) => { keys.add(key); return fallback; };
    const many = Array.from({ length: 12 }, (_, index) => page(`p${index}`, NOW - index));
    [state([]), state(LIST), state(many)].forEach((each) => buildModel(each, record));
    expect(keys.size).toBeGreaterThan(5);
    expect(missingMessages(keys)).toEqual([]);
  });
});
