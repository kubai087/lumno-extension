import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultSiteSearchProviders } from '../../../domain/search/utils/site-search-providers';
import * as Settings from '../../../domain/settings';
import type { Setting } from '../../../domain/settings/define';
import { getElement, getTag, getTags } from '../../../../tests/fakes/dom';
import { cleanUpOptionsViews, renderOptionsView } from '../../../../tests/fakes/options-page';
import { fetchPackaged } from '../../../../tests/fakes/packaged-fetch';
import enMessages from '../../../../_locales/en/messages.json';
import jaMessages from '../../../../_locales/ja/messages.json';
import { GeneralSearchSection } from './search-section';

const SOURCE_TYPES_KEY = Settings.searchResultSourceTypes.key;
const RESET = '_x_extension_search_result_source_types_reset_2026_unique_';

function setUp(stored: Record<string, unknown> = {}) {
  const hideTooltip = vi.fn();
  const view = renderOptionsView(<GeneralSearchSection />, { sync: stored, page: { hideTooltip } });
  const store = (setting: Setting<unknown>, raw: unknown) => view.settings.change(setting, raw);
  return { ...view, store, hideTooltip };
}

const sourceValues = (host: HTMLElement) => getTags(host, '#_x_extension_search_result_source_types_2026_unique_ label', 'label')
  .map((label) => label.dataset.value);

afterEach(cleanUpOptionsViews);

describe('Options General search results section', () => {
  it('shows the stored types and never writes them back on its own', async () => {
    const { host, writes, settings } = setUp({ [SOURCE_TYPES_KEY]: ['bookmark', 'bogus'] });
    await settings.settle();
    expect(getTag(host, '#_x_extension_search_result_source_bookmark_2026_unique_', 'input').checked).toBe(true);
    expect(getTag(host, '#_x_extension_search_result_source_history_2026_unique_', 'input').checked).toBe(false);
    expect(writes).toEqual([]);
  });

  it('explains in the types row tooltip what presentation mode hides', () => {
    const { host } = setUp();
    const row = getElement(host, '#_x_extension_search_result_source_types_2026_unique_').closest('._x_extension_setting_row_2024_unique_');
    const info = row ? getElement(row, '._x_extension_info_button_2026_unique_') : null;
    expect(info?.dataset.tooltip).toBe('演示模式（输入 /present 开关）下不显示这三类结果，并隐藏最近访问和书签');
  });

  it('lets every type be turned off and saves the choice', async () => {
    const { host, writes, settings } = setUp({ [SOURCE_TYPES_KEY]: ['history'] });
    await settings.settle();
    const history = getTag(host, '#_x_extension_search_result_source_history_2026_unique_', 'input');
    expect(history.checked).toBe(true);
    act(() => history.click());
    await settings.settle();
    expect(history.checked).toBe(false);
    expect(writes).toEqual([{ [SOURCE_TYPES_KEY]: [] }]);
    act(() => getTag(host, '#_x_extension_search_result_source_bookmark_2026_unique_', 'input').click());
    await settings.settle();
    expect(writes).toEqual([{ [SOURCE_TYPES_KEY]: [] }, { [SOURCE_TYPES_KEY]: ['bookmark'] }]);
  });

  it('moves a type with Alt and the arrow keys and offers a reset until the defaults return', async () => {
    const { host, writes, hideTooltip, settings } = setUp({ [SOURCE_TYPES_KEY]: ['topSite', 'bookmark', 'history'] });
    expect(getTag(host, `#${RESET}`, 'button').hidden).toBe(true);
    const bookmark = getTag(host, '#_x_extension_search_result_source_bookmark_2026_unique_', 'input');
    act(() => {
      bookmark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
    });
    expect(sourceValues(host)).toEqual(['bookmark', 'topSite', 'history']);
    const reset = getTag(host, `#${RESET}`, 'button');
    expect(reset.hidden).toBe(false);
    expect(reset.dataset.tooltip).toBe('恢复默认');
    act(() => reset.click());
    expect(hideTooltip).toHaveBeenCalledTimes(1);
    await settings.settle();
    expect(writes).toEqual([{ [SOURCE_TYPES_KEY]: ['topSite', 'bookmark', 'history'] }]);
    expect(sourceValues(host)).toEqual(['topSite', 'bookmark', 'history']);
    expect(reset.hidden).toBe(true);
    expect(document.activeElement).toBe(getTag(host, '#_x_extension_search_result_source_top_site_2026_unique_', 'input'));
  });

  it('switches the first result priority and keeps the hidden select in step', async () => {
    const { host, writes, store, settings } = setUp();
    const buttons = getTags(host, '#_x_extension_search_result_priority_tabs_wrap_2026_unique_ button', 'button');
    expect(buttons.map((button) => button.dataset.active)).toEqual(['true', 'false']);
    act(() => buttons[1]?.click());
    await settings.settle();
    expect(writes).toContainEqual({ [Settings.searchResultPriority.key]: 'search' });
    expect(getTag(host, '#_x_extension_search_result_priority_select_2026_unique_', 'select').value).toBe('search');
    await store(Settings.searchResultPriority, 'autocomplete');
    expect(getTags(host, '#_x_extension_search_result_priority_tabs_wrap_2026_unique_ button', 'button')
      .map((button) => button.dataset.active)).toEqual(['true', 'false']);
  });

  it('saves the display limit from its slider', async () => {
    const { host, writes, store, settings } = setUp();
    await store(Settings.searchResultDisplayLimit, 7);
    const slider = getTag(host, '#_x_extension_search_result_display_limit_slider_2026_unique_', 'input');
    expect([slider.type, slider.min, slider.max, slider.step, slider.value]).toEqual(['range', '5', '10', '1', '7']);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, '9');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settings.settle();
    expect(writes).toContainEqual({ [Settings.searchResultDisplayLimit.key]: 9 });
    expect(getElement(host, '#_x_extension_search_result_display_limit_setting_row_2026_unique_')).toBeTruthy();
  });

  it('saves the pinyin switch', async () => {
    const { host, writes, settings } = setUp({ [SOURCE_TYPES_KEY]: ['topSite', 'bookmark', 'history'] });
    act(() => getTag(host, '#_x_extension_search_fuzzy_pinyin_toggle_2026_unique_', 'input').click());
    await settings.settle();
    expect(writes).toEqual([
      { [Settings.searchFuzzyPinyinEnabled.key]: !Settings.searchFuzzyPinyinEnabled.parse(undefined) }
    ]);
  });

  it('shows the last site search switch, off by default, and forgets the kept one when it is turned off', async () => {
    const { host, writes, localWrites, settings } = setUp({ [SOURCE_TYPES_KEY]: ['topSite', 'bookmark', 'history'] });
    const toggle = () => getTag(host, '#_x_extension_last_site_search_prefill_toggle_2026_unique_', 'input');
    expect(toggle().checked).toBe(false);
    act(() => toggle().click());
    await settings.settle();
    expect(writes).toEqual([{ [Settings.lastSiteSearchPrefillEnabled.key]: true }]);
    act(() => toggle().click());
    await settings.settle();
    expect(writes.slice(1)).toEqual([{ [Settings.lastSiteSearchPrefillEnabled.key]: false }]);
    expect(localWrites).toEqual([{ [Settings.lastSiteSearch.key]: '' }]);
  });

  it('shows the quick tab switching switch, on by default, and saves it off', async () => {
    const { host, writes, settings, store } = setUp({ [SOURCE_TYPES_KEY]: ['topSite', 'bookmark', 'history'] });
    const toggle = () => getTag(host, '#_x_extension_overlay_tab_quick_switch_2024_unique_', 'input');
    expect(toggle().checked).toBe(true);
    act(() => toggle().click());
    await settings.settle();
    expect(writes).toEqual([{ [Settings.overlayTabPriority.key]: false }]);
    await store(Settings.overlayTabPriority, true);
    expect(toggle().checked).toBe(true);
  });

  it('labels the result types in the page language from the first draw on, and follows a new one', async () => {
    vi.stubGlobal('fetch', vi.fn(fetchPackaged));
    const { host, page, settings } = setUp({ [Settings.language.key]: 'en' });
    const stop = page.locale.follow();
    await page.locale.ready;
    await settings.settle();
    const labels = () => getTags(host, '#_x_extension_search_result_source_types_2026_unique_ label', 'label')
      .map((label) => label.textContent?.trim());
    const expected = (messages: Record<string, { message: string }>) => ['search_tag_top_site', 'search_tag_bookmark', 'search_tag_history']
      .map((key) => messages[key]?.message);
    expect(labels()).toEqual(expected(enMessages));
    await settings.change(Settings.language, 'ja');
    await vi.waitFor(() => expect(labels()).toEqual(expected(jaMessages)));
    stop();
  });

  describe('the search engine the search box starts with', () => {
    const SELECT = '#_x_extension_search_prefill_select_2026_unique_';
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
      expect(offered[0]).toBe('不预填（使用默认搜索引擎）');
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
      expect(writes).toEqual(['custom:source-1', 'builtin:bi', ''].map((value) => ({ [Settings.searchPrefill.key]: value })));
    });

    it('shows none once the chosen engine is turned off, and keeps what is stored', async () => {
      const { host, page, writes, store } = setUp();
      act(() => page.siteSearchProviders.store.setState(providers));
      await store(Settings.searchPrefill, 'builtin:bi');
      expect(select(host).value).toBe('builtin:bi');
      act(() => page.siteSearchProviders.store.setState({ disabledKeys: new Set(['bi']) }));
      expect(select(host).value).toBe('');
      expect(writes).toEqual([]);
    });
  });
});
