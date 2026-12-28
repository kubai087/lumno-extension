import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { getDefaultSiteSearchProviders } from '../../../domain/search/utils/site-search-providers';
import * as Settings from '../../../domain/settings';
import type { Setting } from '../../../domain/settings/define';
import { getElement, getTag, getTags } from '../../../../tests/fakes/dom';
import { cleanUpOptionsViews, renderOptionsView } from '../../../../tests/fakes/options-page';
import { GeneralNewtabSection } from './newtab-section';

const OPEN_KEY = Settings.newtabOpenInNewTab.key;

function setUp() {
  const view = renderOptionsView(<GeneralNewtabSection />);
  const store = (setting: Setting<unknown>, raw: unknown) => view.settings.change(setting, raw);
  return { ...view, store };
}

afterEach(cleanUpOptionsViews);

describe('Options General New Tab section', () => {
  it('shows its settings as stored and never rewrites them on its own', async () => {
    const { settings } = setUp();
    await settings.settle();
    expect(settings.writes).toEqual([]);
  });

  it('turns progress tracking on by default', () => {
    const { host } = setUp();
    expect(getTag(host, '#_x_extension_progress_tracking_toggle_2026_unique_', 'input').checked).toBe(true);
  });

  it('shows the page menu item by default and saves turning it off', async () => {
    const { host, writes, settings } = setUp();
    const toggle = getTag(host, '#_x_extension_page_shortcut_menu_toggle_2026_unique_', 'input');
    expect(toggle.checked).toBe(true);
    act(() => toggle.click());
    await settings.settle();
    expect(writes).toEqual([{ [Settings.pageShortcutMenuEnabled.key]: false }]);
  });

  it('saves every surface together when one of them changes', async () => {
    const { host, writes, store, settings } = setUp();
    await store(Settings.newtabOpenInNewTab, { search: true });
    const group = getTag(host, '#_x_extension_newtab_open_in_new_tab_2026_unique_', 'div');
    const boxes = getTags(group, 'input', 'input');
    expect(boxes.map((input) => input.checked)).toEqual([true, false, false, false]);
    expect(getTags(group, 'label', 'label').map((label) => label.textContent)).toEqual(['搜索结果', '快捷方式', '书签', '站点卡片']);
    act(() => getTag(host, '#_x_extension_newtab_open_in_new_tab_bookmarks_2026_unique_', 'input').click());
    await settings.settle();
    expect(writes).toEqual([{ [OPEN_KEY]: { search: true, shortcuts: false, bookmarks: true, recentSites: false } }]);
  });

  it('lets every surface open in the current tab', async () => {
    const { host, writes, store, settings } = setUp();
    await store(Settings.newtabOpenInNewTab, { search: true });
    act(() => getTag(host, '#_x_extension_newtab_open_in_new_tab_search_2026_unique_', 'input').click());
    await settings.settle();
    expect(writes).toEqual([{ [OPEN_KEY]: { search: false, shortcuts: false, bookmarks: false, recentSites: false } }]);
  });

  describe('the search engine the search box starts with', () => {
    const SELECT = '#_x_extension_newtab_search_prefill_select_2026_unique_';
    const select = (host: HTMLElement) => getTag(host, SELECT, 'select');
    const labels = (host: HTMLElement) => Array.from(select(host).options, (option) => option.textContent);
    const choose = (value: string) => act(() => {
      getElement(document, `${SELECT}_control_menu [role="option"][data-value="${value}"]`).click();
    });
    const providers = {
      defaults: getDefaultSiteSearchProviders(),
      custom: [{ id: 'source-1', key: 'in', name: 'Intranet', template: 'https://intranet.example.com/?q={query}' }],
      disabledKeys: new Set(['yx']),
      loaded: true,
      customIdsReady: true
    };

    it('is none by default, and offers the engines that are on, then the custom ones', () => {
      const { host, page } = setUp();
      act(() => page.siteSearchProviders.store.setState(providers));
      expect(select(host).value).toBe('');
      const offered = labels(host);
      expect(offered[0]).toBe('不预填');
      expect(offered).toContain('Bing');
      expect(offered.at(-1)).toBe('Intranet');
      expect(offered).not.toContain('Yandex');
      expect(offered).not.toContain('YouTube');
    });

    it('saves the choice, and none again', async () => {
      const { page, writes, settings } = setUp();
      act(() => page.siteSearchProviders.store.setState(providers));
      choose('custom:source-1');
      choose('builtin:bi');
      choose('');
      await settings.settle();
      expect(writes).toEqual(['custom:source-1', 'builtin:bi', ''].map((value) => ({ [Settings.newtabSearchPrefill.key]: value })));
    });

    it('shows none once the chosen engine is turned off, and keeps what is stored', async () => {
      const { host, page, writes, store } = setUp();
      act(() => page.siteSearchProviders.store.setState(providers));
      await store(Settings.newtabSearchPrefill, 'builtin:bi');
      expect(select(host).value).toBe('builtin:bi');
      act(() => page.siteSearchProviders.store.setState({ disabledKeys: new Set(['bi']) }));
      expect(select(host).value).toBe('');
      expect(writes).toEqual([]);
    });
  });
});
