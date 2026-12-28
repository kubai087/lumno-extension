// The General tab's search results section, shared by the webpage overlay
// and the New Tab search box: where result tabs open, which result comes
// first, whether Enter switches to a result's open tab, the browser content
// types shown and their order, how many results show, fuzzy pinyin, the
// search engine the search box starts with, and whether it starts with the
// last site search instead.
import { useMemo } from 'react';
import { findPrefillProvider, getPrefillRef, listPrefillProviders } from '../../../domain/search/search-prefill';
import type { SearchSourceType } from '../../../domain/search/types';
import { overlayTabPriority } from '../../../domain/settings/overlay-panel';
import {
  lastSiteSearch,
  lastSiteSearchPrefillEnabled,
  searchFuzzyPinyinEnabled,
  searchPrefill,
  searchResultDisplayLimit,
  searchResultPriority,
  searchResultSourceTypes,
  searchResultTabPosition
} from '../../../domain/settings/search';
import { useSetting } from '../../../shared/react/use-setting';
import { useStore } from '../../../shared/react/use-store';
import { useMessages, useOptionsPage } from '../../app/context';
import { saveSetting } from '../../app/save-setting';
import type { GetMessage } from '../../options-types';
import type { SelectControlItemModel } from '../../react/select-control';
import { SettingsRows, type SettingsRowModel, type SettingsRowsHandlers } from '../../react/settings-rows-view';
import { getProviderIconUrl, getProviderName } from '../search-sources/provider-display';
import { getAggregateSearchProviders } from '../site-search/providers';

// The browser content a search can show, by its type.
const SOURCE_TYPES: ReadonlyArray<{ value: SearchSourceType; id: string; labelKey: string }> = [
  { value: 'topSite', id: '_x_extension_search_result_source_top_site_2026_unique_', labelKey: 'search_tag_top_site' },
  { value: 'bookmark', id: '_x_extension_search_result_source_bookmark_2026_unique_', labelKey: 'search_tag_bookmark' },
  { value: 'history', id: '_x_extension_search_result_source_history_2026_unique_', labelKey: 'search_tag_history' }
];

interface PrefillChoice {
  items: SelectControlItemModel[];
  value: string;
}

interface SearchValues {
  tabPosition: string;
  priority: string;
  quickSwitch: boolean;
  displayLimit: number;
  fuzzyPinyin: boolean;
  prefill: PrefillChoice;
  prefillLast: boolean;
  selected: ReadonlySet<string>;
  // The source types in their shown order.
  ordered: readonly string[];
  localOrderIsDefault: boolean;
}

const PREFILL_SELECT_ID = '_x_extension_search_prefill_select_2026_unique_';

// The engines a search box can start with, in the order Search sources
// lists them, and the chosen one: '' for none, or for one that was deleted
// or turned off.
function usePrefillChoice(t: GetMessage): PrefillChoice {
  const { settingsStore, siteSearchProviders, sourceOrder } = useOptionsPage();
  const chosen = useSetting(settingsStore, searchPrefill);
  const providers = getAggregateSearchProviders(useStore(siteSearchProviders.store));
  useStore(sourceOrder.store);
  const available = listPrefillProviders(providers);
  const ordered = [
    ...sourceOrder.sortList(available.filter((provider) => !provider._xIsCustom), 'engine'),
    ...sourceOrder.sortList(available.filter((provider) => provider._xIsCustom), 'custom')
  ];
  return {
    items: [
      { value: '', labelKey: 'settings_newtab_search_prefill_off', label: t('settings_newtab_search_prefill_off', '不预填（使用默认搜索引擎）') },
      ...ordered.map((provider) => ({
        value: getPrefillRef(provider),
        labelKey: '',
        label: getProviderName(t, provider),
        iconUrl: getProviderIconUrl(provider)
      }))
    ],
    value: getPrefillRef(findPrefillProvider(chosen, providers))
  };
}

// The browser content types search shows, in their order, with what
// presentation mode hides explained in the title's tooltip.
function getSourceTypesRow(t: GetMessage, values: SearchValues): SettingsRowModel {
  const { selected } = values;
  const labels: Record<SearchSourceType, string> = {
    topSite: t('search_tag_top_site', '常用'),
    bookmark: t('search_tag_bookmark', '书签'),
    history: t('search_tag_history', '历史')
  };
  return {
    type: 'checkbox-group',
    key: searchResultSourceTypes.key,
    title: {
      text: t('settings_search_result_sources_title', '显示结果类型'),
      info: t('settings_search_result_sources_desc', '演示模式（输入 /present 开关）下不显示这三类结果，并隐藏最近访问和书签')
    },
    groupId: searchResultSourceTypes.key,
    ariaLabel: t('settings_search_result_sources_title', '显示结果类型'),
    checkboxes: {
      sortable: true,
      items: values.ordered.flatMap((type) => {
        const item = SOURCE_TYPES.find((entry) => entry.value === type);
        return item ? [{
          value: item.value,
          id: item.id,
          checked: selected.has(item.value),
          label: labels[item.value],
          labelKey: item.labelKey
        }] : [];
      })
    },
    reset: {
      id: '_x_extension_search_result_source_types_reset_2026_unique_',
      label: t('settings_search_result_sources_reset', '恢复默认'),
      hidden: selected.size >= SOURCE_TYPES.length && values.localOrderIsDefault
    }
  };
}

function getSearchRows(t: GetMessage, values: SearchValues): SettingsRowModel[] {
  return [
    { type: 'header', key: 'header', title: t('settings_search_results_section_title', '搜索结果设置') },
    {
      type: 'select',
      key: searchResultTabPosition.key,
      title: {
        text: t('settings_search_result_tab_position_title', '搜索结果标签页打开位置'),
        id: '_x_extension_search_result_tab_position_select_2026_unique__title'
      },
      select: {
        id: '_x_extension_search_result_tab_position_select_2026_unique_',
        labelledBy: '_x_extension_search_result_tab_position_select_2026_unique__title',
        value: values.tabPosition,
        items: [
          { value: 'end', labelKey: 'search_result_tab_position_end', label: t('search_result_tab_position_end', '标签栏最右侧（最下方）') },
          { value: 'afterCurrent', labelKey: 'search_result_tab_position_after_current', label: t('search_result_tab_position_after_current', '当前标签页右侧（下方）') },
          { value: 'beforeCurrent', labelKey: 'search_result_tab_position_before_current', label: t('search_result_tab_position_before_current', '当前标签页左侧（上方）') }
        ]
      }
    },
    {
      type: 'segmented',
      key: searchResultPriority.key,
      title: { text: t('settings_search_result_priority_title', '搜索结果首位优先级') },
      groupId: '_x_extension_search_result_priority_tabs_wrap_2026_unique_',
      ariaLabel: t('settings_search_result_priority_title', '搜索结果首位优先级'),
      segmented: {
        activeValue: values.priority,
        dataAttribute: 'data-search-result-priority',
        items: [
          { value: 'autocomplete', labelKey: 'search_result_priority_autocomplete', label: t('search_result_priority_autocomplete', '补全优先') },
          { value: 'search', labelKey: 'search_result_priority_search', label: t('search_result_priority_search', '搜索优先') }
        ],
        select: { id: '_x_extension_search_result_priority_select_2026_unique_' }
      }
    },
    {
      type: 'toggle',
      key: overlayTabPriority.key,
      title: {
        text: t('settings_overlay_tab_priority_title', '快速切换已开启标签页'),
        info: t('settings_overlay_tab_quick_switch_tooltip', '结果所在页面已打开时，按下 Enter 切换到该标签页，不再重复打开')
      },
      toggle: {
        id: '_x_extension_overlay_tab_quick_switch_2024_unique_',
        checked: values.quickSwitch,
        ariaLabel: t('settings_overlay_tab_priority_title', '快速切换已开启标签页')
      }
    },
    getSourceTypesRow(t, values),
    {
      type: 'slider',
      key: searchResultDisplayLimit.key,
      rowId: '_x_extension_search_result_display_limit_setting_row_2026_unique_',
      title: { text: t('settings_search_result_display_limit_title', '最多显示结果') },
      hostId: '_x_extension_search_result_display_limit_control_2026_unique_',
      slider: {
        ariaLabel: t('settings_search_result_display_limit_title', '最多显示结果'),
        id: '_x_extension_search_result_display_limit_slider_2026_unique_',
        min: 5,
        max: 10,
        step: 1,
        ticks: [
          { align: 'start', label: '5' },
          { align: 'end', label: '10' }
        ],
        value: values.displayLimit
      }
    },
    {
      type: 'toggle',
      key: searchFuzzyPinyinEnabled.key,
      title: { text: t('settings_search_fuzzy_pinyin_title', '拼音模糊音') },
      toggle: {
        id: '_x_extension_search_fuzzy_pinyin_toggle_2026_unique_',
        checked: values.fuzzyPinyin,
        ariaLabel: t('settings_search_fuzzy_pinyin_title', '拼音模糊音')
      }
    },
    {
      type: 'select',
      key: searchPrefill.key,
      title: {
        text: t('settings_newtab_search_prefill_title', '搜索框预填搜索引擎'),
        id: `${PREFILL_SELECT_ID}_title`,
        info: t('settings_newtab_search_prefill_info', '打开新标签页和浮层时默认用它搜索，按退格可取消')
      },
      select: {
        id: PREFILL_SELECT_ID,
        labelledBy: `${PREFILL_SELECT_ID}_title`,
        value: values.prefill.value,
        items: values.prefill.items
      }
    },
    {
      type: 'toggle',
      key: lastSiteSearchPrefillEnabled.key,
      title: { text: t('settings_last_site_search_prefill_title', '再次打开搜索框时沿用上次的站内搜索') },
      toggle: {
        id: '_x_extension_last_site_search_prefill_toggle_2026_unique_',
        checked: values.prefillLast,
        ariaLabel: t('settings_last_site_search_prefill_title', '再次打开搜索框时沿用上次的站内搜索')
      }
    }
  ];
}

export function GeneralSearchSection() {
  const { settingsStore, sourceOrder, hideTooltip, getViewportTopInset } = useOptionsPage();
  const t = useMessages();
  const tabPosition = useSetting(settingsStore, searchResultTabPosition);
  const priority = useSetting(settingsStore, searchResultPriority);
  const quickSwitch = useSetting(settingsStore, overlayTabPriority);
  const displayLimit = useSetting(settingsStore, searchResultDisplayLimit);
  const fuzzyPinyin = useSetting(settingsStore, searchFuzzyPinyinEnabled);
  const prefill = usePrefillChoice(t);
  const prefillLast = useSetting(settingsStore, lastSiteSearchPrefillEnabled);
  const sourceTypes = useSetting(settingsStore, searchResultSourceTypes);
  // The types in their shown order, which the search source order keeps.
  useStore(sourceOrder.store);
  const ordered = sourceOrder.sortLocalSourceTypes(SOURCE_TYPES.map((item) => item.value));

  const handlers = useMemo<SettingsRowsHandlers>(() => {
    const orderedTypes = () => sourceOrder.sortLocalSourceTypes(SOURCE_TYPES.map((item) => item.value));
    return {
      onToggle(key, checked) {
        if (key === searchFuzzyPinyinEnabled.key) {
          saveSetting(settingsStore, searchFuzzyPinyinEnabled, checked);
        } else if (key === overlayTabPriority.key) {
          saveSetting(settingsStore, overlayTabPriority, checked);
        } else if (key === lastSiteSearchPrefillEnabled.key) {
          saveSetting(settingsStore, lastSiteSearchPrefillEnabled, checked);
          // Turned on again, it starts from the next search.
          if (!checked) {
            saveSetting(settingsStore, lastSiteSearch, '');
          }
        }
      },
      onSelect(key, value) {
        if (key === searchResultTabPosition.key) {
          saveSetting(settingsStore, searchResultTabPosition, searchResultTabPosition.parse(value));
        } else if (key === searchResultPriority.key) {
          saveSetting(settingsStore, searchResultPriority, searchResultPriority.parse(value));
        } else if (key === searchPrefill.key) {
          saveSetting(settingsStore, searchPrefill, value);
        }
      },
      onSlide(key, value) {
        if (key === searchResultDisplayLimit.key) {
          saveSetting(settingsStore, searchResultDisplayLimit, searchResultDisplayLimit.parse(value));
        }
      },
      onCheck(key, values) {
        if (key === searchResultSourceTypes.key) {
          saveSetting(settingsStore, searchResultSourceTypes, searchResultSourceTypes.parse(values));
        }
      },
      onMove(key, fromIndex, toIndex) {
        if (key === searchResultSourceTypes.key) {
          void sourceOrder.moveLocal(orderedTypes(), fromIndex, toIndex);
        }
      },
      // Every type back on and in its usual order; the order step can be undone.
      onReset(key) {
        if (key !== searchResultSourceTypes.key) {
          return;
        }
        void sourceOrder.resetLocal();
        saveSetting(settingsStore, searchResultSourceTypes, SOURCE_TYPES.map((item) => item.value));
        hideTooltip();
      },
      attachDrag: (key, dragHost) => (key === searchResultSourceTypes.key ? sourceOrder.attachLocalDrag(dragHost) : () => {}),
      getViewportTopInset
    };
  }, [settingsStore, sourceOrder, hideTooltip, getViewportTopInset]);

  const rows = getSearchRows(t, {
    tabPosition,
    priority,
    quickSwitch,
    displayLimit,
    fuzzyPinyin,
    prefill,
    prefillLast,
    selected: new Set<string>(sourceTypes),
    ordered,
    localOrderIsDefault: sourceOrder.isLocalDefault()
  });
  return <SettingsRows handlers={handlers} rows={rows} />;
}
