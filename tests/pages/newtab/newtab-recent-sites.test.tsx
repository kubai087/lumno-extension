import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { readLaterPages } from '../../../src/domain/settings/read-later';
import { recentCount, recentMode } from '../../../src/domain/settings/recent-sites';
import { createBrowserFake, type FakeHistoryItem } from '../../fakes/browser';
import { getElements } from '../../fakes/dom';
import { bootReadyNewtab, waitFor } from './boot';

async function bootWithHistory(history: FakeHistoryItem[]): Promise<void> {
  await bootReadyNewtab(createBrowserFake({
    sync: { [recentCount.key]: 8, [recentMode.key]: 'latest' },
    history,
    tabs: [{ id: 1, windowId: 1, index: 0, url: 'chrome://newtab/', title: 'New Tab', active: true, pinned: false }]
  }));
}

describe('New Tab recent sites', () => {
  it('names recent sites after their brands', async () => {
    await bootWithHistory([
      { url: 'https://docs.github.com/en/get-started', title: 'Documentation', lastVisitTime: Date.now(), visitCount: 3 },
      { url: 'https://weibo.com/home', title: 'Home', lastVisitTime: Date.now() - 1000, visitCount: 3 }
    ]);

    const names = getElements(document, '.x-nt-recent-card img[alt]').map((image) => image.getAttribute('alt'));
    expect(names).toEqual(expect.arrayContaining(['GitHub', 'Weibo']));
  });

  it('leaves out the browser New Tab page but keeps other browser pages', async () => {
    const now = Date.now();
    await bootWithHistory([
      { url: 'chrome://newtab/', title: 'New Tab', lastVisitTime: now, visitCount: 9 },
      { url: 'chrome://settings/', title: 'Settings', lastVisitTime: now - 500, visitCount: 2 },
      { url: 'https://a.example/', title: 'A', lastVisitTime: now - 1000, visitCount: 3 }
    ]);

    expect(getElements(document, '.x-nt-recent-card').map((card) => card.getAttribute('aria-label'))).toEqual(['Open Settings', 'Open A']);
  });
});

describe('New Tab read later cards', () => {
  const SECTION_ID = '_x_extension_newtab_recent_sites_2024_unique_';
  const history = [{ url: 'https://history.example/', title: 'History', lastVisitTime: Date.now(), visitCount: 1 }];
  const isVisible = () => document.getElementById(SECTION_ID)?.getAttribute('data-visible');
  const cardLabels = () => getElements(document, '.x-nt-recent-card').map((card) => card.getAttribute('aria-label'));

  function savedPages(count: number) {
    return Object.fromEntries(Array.from({ length: count }, (_, index) => {
      const url = `https://site${index}.example/article`;
      return [url, { url, title: `Saved ${index}`, addedAt: count - index, openedAt: 0 }];
    }));
  }

  it('keep to the row limit, and give way to recent visits once the list is empty', async () => {
    const fake = createBrowserFake({
      sync: { [recentCount.key]: 4, [recentMode.key]: 'readLater' },
      local: { [readLaterPages.key]: savedPages(9) },
      history
    });
    await bootReadyNewtab(fake);
    expect(cardLabels()).toEqual(['Open Saved 0', 'Open Saved 1', 'Open Saved 2', 'Open Saved 3']);

    await act(async () => { await fake.storage.local.set({ [readLaterPages.key]: {} }); });
    await waitFor(() => cardLabels().join() === 'Open History', 'Recent visits did not take the place of the list');
    expect(isVisible()).toBe('true');
  });

  it('come back when a page is saved again', async () => {
    const fake = createBrowserFake({ sync: { [recentCount.key]: 4, [recentMode.key]: 'readLater' }, history });
    await bootReadyNewtab(fake);
    expect(cardLabels()).toEqual(['Open History']);
    expect(document.querySelector(`#${SECTION_ID} .x-nt-recent-mode-switch`)).not.toBeNull();

    await act(async () => { await fake.storage.local.set({ [readLaterPages.key]: savedPages(1) }); });
    await waitFor(() => cardLabels().join() === 'Open Saved 0', 'The saved page did not show');
    expect(isVisible()).toBe('true');
  });

  it('stay hidden when the person switches the module off', async () => {
    await bootReadyNewtab(createBrowserFake({
      sync: { [recentCount.key]: 0, [recentMode.key]: 'readLater' },
      local: { [readLaterPages.key]: savedPages(1) }
    }));
    expect(isVisible()).toBe('false');
  });
});
