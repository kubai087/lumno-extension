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
    tabs: {},
    activeTab: null,
    removed: [],
    now: NOW,
    ...overrides
  };
}

const LIST = [page('a', NOW - HOUR), page('b', NOW - 30 * HOUR), page('c', NOW - 40 * HOUR, NOW - HOUR)];

describe('Read later list model', () => {
  it('groups unread pages by day and keeps the opened ones apart', () => {
    const model = buildModel(state(LIST), t);
    expect(model.groups.map((group) => [group.id, group.rows.map((row) => row.title)])).toEqual([
      ['today', ['a']], ['earlier', ['b']], ['opened', ['c']]
    ]);
    expect(model.groups[0].rows[0].host).toBe('a.example');
    // Only unread pages count, and only opened ones go together.
    expect(model.count).toBe('2');
    expect(model.groups.map((group) => group.clearLabel !== '')).toEqual([false, false, true]);
    expect(model.empty).toBeNull();
  });

  it('says how to add a page while there is none', () => {
    const model = buildModel(state([]), t);
    expect(model.groups).toEqual([]);
    expect(model.count).toBe('');
    expect(model.openAll).toBeNull();
    expect(model.empty?.title).toBe('Nothing to read later');
  });

  it('opens ten pages at a time, leaving out the ones already in a tab', () => {
    const many = Array.from({ length: 12 }, (_, index) => page(`p${index}`, NOW - index));
    expect(buildModel(state(many), t).openAll?.label).toBe('Open 10');
    const tabs = Object.fromEntries(many.slice(0, 10).map((each, index) => [index, { url: each.url, landedUrl: '' }]));
    expect(buildModel(state(many, { tabs }), t).openAll?.label).toBe('Open all');
    expect(buildModel(state([LIST[0]]), t).openAll).toBeNull();
  });

  it('offers to finish the page in front, also after a redirect, or to add another', () => {
    const reading = buildModel(state(LIST, {
      activeTab: { id: 4, url: 'https://moved.example/a', title: 'A' },
      tabs: { 4: { url: LIST[0].url, landedUrl: 'https://moved.example/a' } }
    }), t);
    expect(reading.reading).toEqual({ url: LIST[0].url, title: 'a', tabId: 4, hasNext: true });
    expect(reading.savable).toBeNull();
    expect(reading.groups[0].rows[0].current).toBe(true);

    const other = buildModel(state(LIST, { activeTab: { id: 5, url: 'https://new.example/', title: 'New' } }), t);
    expect(other.reading).toBeNull();
    expect(other.savable).toEqual({ tabId: 5, title: 'New' });

    const browserPage = buildModel(state(LIST, { activeTab: { id: 6, url: 'chrome://settings/', title: 'Settings' } }), t);
    expect([browserPage.reading, browserPage.savable]).toEqual([null, null]);
  });

  it('names what can still be put back', () => {
    expect(buildModel(state([], { removed: [LIST[0]] }), t).undo?.label).toBe('Removed: a');
    expect(buildModel(state([], { removed: LIST }), t).undo?.label).toBe('Removed 3 pages');
    expect(buildModel(state([]), t).undo).toBeNull();
  });

  it('uses only words every language has', () => {
    const keys = new Set<string>();
    const record = (key: string, fallback: string) => { keys.add(key); return fallback; };
    const many = Array.from({ length: 12 }, (_, index) => page(`p${index}`, NOW - index));
    [state([]), state(LIST, { removed: LIST }), state(many, { removed: [LIST[0]] })].forEach((each) => buildModel(each, record));
    expect(keys.size).toBeGreaterThan(10);
    expect(missingMessages(keys)).toEqual([]);
  });
});
