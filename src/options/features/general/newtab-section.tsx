// The General tab's New Tab section: progress tracking for pinned series,
// the page menu item that adds a page to the shortcuts, the search engine
// the search box starts with, and which New Tab surfaces open their links in
// a new tab. All are shown as stored; Options
// never rewrites them on its own.
import { useMemo } from 'react';
import { findPrefillProvider, getPrefillRef, listPrefillProviders } from '../../../domain/search/search-prefill';
import { newtabOpenInNewTab, newtabSearchPrefill, pageShortcutMenuEnabled, progressTrackingEnabled } from '../../../domain/settings';
import type { NewtabOpenInNewTabSurface } from '../../../domain/settings/newtab-page';
import { useSetting } from '../../../shared/react/use-setting';
import { useStore } from '../../../shared/react/use-store';
import { useMessages, useOptionsPage } from '../../app/context';
import { saveSetting } from '../../app/save-setting';
import type { GetMessage } from '../../options-types';
import type { SelectControlItemModel } from '../../react/select-control';
import { SettingsRows, type SettingsRowsHandlers } from '../../react/settings-rows-view';
import { getProviderIconUrl, getProviderName } from '../search-sources/provider-display';
import { getAggregateSearchProviders } from '../site-search/providers';

// Each surface's checkbox, in the order the group shows them.
const OPEN_IN_NEW_TAB_SURFACES: ReadonlyArray<{ surface: NewtabOpenInNewTabSurface; id: string; labelKey: string }> = [
  { surface: 'search', id: '_x_extension_newtab_open_in_new_tab_search_2026_unique_', labelKey: 'settings_newtab_open_in_new_tab_search' },
  { surface: 'shortcuts', id: '_x_extension_newtab_open_in_new_tab_shortcuts_2026_unique_', labelKey: 'settings_newtab_open_in_new_tab_shortcuts' },
  { surface: 'bookmarks', id: '_x_extension_newtab_open_in_new_tab_bookmarks_2026_unique_', labelKey: 'settings_newtab_open_in_new_tab_bookmarks' },
  { surface: 'recentSites', id: '_x_extension_newtab_open_in_new_tab_recent_sites_2026_unique_', labelKey: 'settings_newtab_open_in_new_tab_recent_sites' }
];

function surfaceTitle(t: GetMessage, surface: NewtabOpenInNewTabSurface): string {
  switch (surface) {
    case 'search':
      return t('settings_newtab_open_in_new_tab_search', '搜索结果');
    case 'shortcuts':
      return t('settings_newtab_open_in_new_tab_shortcuts', '快捷方式');
    case 'bookmarks':
      return t('settings_newtab_open_in_new_tab_bookmarks', '书签');
    default:
      return t('settings_newtab_open_in_new_tab_recent_sites', '站点卡片');
  }
}

const PREFILL_SELECT_ID = '_x_extension_newtab_search_prefill_select_2026_unique_';

// The engines the search box can start with, in the order Search sources
// lists them, and the chosen one: '' for none, or for one that was deleted
// or turned off.
function usePrefillChoice(t: GetMessage): { items: SelectControlItemModel[]; value: string } {
  const { settingsStore, siteSearchProviders, sourceOrder } = useOptionsPage();
  const chosen = useSetting(settingsStore, newtabSearchPrefill);
  const providers = getAggregateSearchProviders(useStore(siteSearchProviders.store));
  useStore(sourceOrder.store);
  const available = listPrefillProviders(providers);
  const ordered = [
    ...sourceOrder.sortList(available.filter((provider) => !provider._xIsCustom), 'engine'),
    ...sourceOrder.sortList(available.filter((provider) => provider._xIsCustom), 'custom')
  ];
  return {
    items: [
      { value: '', labelKey: 'settings_newtab_search_prefill_off', label: t('settings_newtab_search_prefill_off', '不预填') },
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

export function GeneralNewtabSection() {
  const { settingsStore, getViewportTopInset } = useOptionsPage();
  const t = useMessages();
  const progressTracking = useSetting(settingsStore, progressTrackingEnabled);
  const pageShortcutMenu = useSetting(settingsStore, pageShortcutMenuEnabled);
  const surfaces = useSetting(settingsStore, newtabOpenInNewTab);
  const prefill = usePrefillChoice(t);
  const handlers = useMemo<SettingsRowsHandlers>(() => ({
    onToggle(key, checked) {
      if (key === progressTrackingEnabled.key) {
        saveSetting(settingsStore, progressTrackingEnabled, checked);
      } else if (key === pageShortcutMenuEnabled.key) {
        saveSetting(settingsStore, pageShortcutMenuEnabled, checked);
      }
    },
    onCheck(key, values) {
      if (key !== newtabOpenInNewTab.key) {
        return;
      }
      const next = Object.fromEntries(OPEN_IN_NEW_TAB_SURFACES.map(({ surface }) => [surface, values.includes(surface)]));
      saveSetting(settingsStore, newtabOpenInNewTab, newtabOpenInNewTab.parse(next));
    },
    onSelect(key, value) {
      if (key === newtabSearchPrefill.key) {
        saveSetting(settingsStore, newtabSearchPrefill, value);
      }
    },
    getViewportTopInset
  }), [settingsStore, getViewportTopInset]);
  return (
    <SettingsRows
      handlers={handlers}
      rows={[
        { type: 'header', key: 'header', title: t('settings_general_newtab_section_title', '新标签页设置') },
        {
          type: 'toggle',
          key: progressTrackingEnabled.key,
          title: { text: t('settings_progress_tracking_title', '置顶剧集、小说时自动更新进度'), badge: 'Beta' },
          toggle: { id: '_x_extension_progress_tracking_toggle_2026_unique_', checked: progressTracking }
        },
        {
          type: 'toggle',
          key: pageShortcutMenuEnabled.key,
          title: { text: t('settings_page_shortcut_menu_title', '在网页右键菜单中显示「添加到快捷方式」') },
          toggle: { id: '_x_extension_page_shortcut_menu_toggle_2026_unique_', checked: pageShortcutMenu }
        },
        {
          type: 'select',
          key: newtabSearchPrefill.key,
          title: {
            text: t('settings_newtab_search_prefill_title', '搜索框预填搜索引擎'),
            id: `${PREFILL_SELECT_ID}_title`,
            info: t('settings_newtab_search_prefill_info', '新标签页默认用它搜索，按退格可取消')
          },
          select: {
            id: PREFILL_SELECT_ID,
            labelledBy: `${PREFILL_SELECT_ID}_title`,
            value: prefill.value,
            items: prefill.items
          }
        },
        {
          type: 'checkbox-group',
          key: newtabOpenInNewTab.key,
          title: {
            text: t('settings_newtab_open_in_new_tab_title', '点击后在新标签页打开'),
            info: t('settings_newtab_open_in_new_tab_desc', '不勾选的在当前页打开，按住 Shift 可临时换成另一种，搜索时按住 Option/Alt 分屏打开')
          },
          groupId: newtabOpenInNewTab.key,
          ariaLabel: t('settings_newtab_open_in_new_tab_title', '点击后在新标签页打开'),
          checkboxes: {
            items: OPEN_IN_NEW_TAB_SURFACES.map(({ surface, id, labelKey }) => ({
              checked: surfaces[surface],
              id,
              label: surfaceTitle(t, surface),
              labelKey,
              value: surface
            }))
          }
        }
      ]}
    />
  );
}
