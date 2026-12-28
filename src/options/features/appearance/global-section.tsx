// The Appearance tab's global section: the color mode gallery, the icon
// style, motion effects and simple mode.
import { useMemo } from 'react';
import { ICON_STYLES, iconStyle, motionEffectsEnabled, simpleModeEnabled } from '../../../domain/settings';
import { useSetting } from '../../../shared/react/use-setting';
import { useStore } from '../../../shared/react/use-store';
import { useMessages, useOptionsPage } from '../../app/context';
import { saveSetting } from '../../app/save-setting';
import { playThemeOptionClickEffect } from './theme-click-effect';
import {
  AppearanceGlobalSection as AppearanceGlobalView,
  type AppearanceGlobalSectionHandlers
} from '../../react/appearance-global-section';

const THEME_PREVIEWS = Object.freeze({
  system: '../../assets/images/system.svg',
  light: '../../assets/images/light.svg',
  dark: '../../assets/images/dark.svg'
});

export function AppearanceGlobalSection() {
  const { settingsStore, pageTheme } = useOptionsPage();
  const t = useMessages();
  const { mode } = useStore(pageTheme.store);
  const motionEffects = useSetting(settingsStore, motionEffectsEnabled);
  const simpleMode = useSetting(settingsStore, simpleModeEnabled);
  const icons = useSetting(settingsStore, iconStyle);
  const handlers = useMemo<AppearanceGlobalSectionHandlers>(() => ({
    onTheme(next, button) {
      playThemeOptionClickEffect(button, window);
      pageTheme.choose(next);
    },
    rows: {
      onToggle(key, checked) {
        const setting = [motionEffectsEnabled, simpleModeEnabled].find((entry) => entry.key === key);
        if (setting) {
          saveSetting(settingsStore, setting, checked);
        }
      },
      onSelect(key, value) {
        if (key === iconStyle.key) {
          saveSetting(settingsStore, iconStyle, iconStyle.parse(value));
        }
      }
    }
  }), [settingsStore, pageTheme]);
  return (
    <AppearanceGlobalView
      handlers={handlers}
      model={{
        title: t('settings_appearance_global_section_title', '全局'),
        theme: {
          title: t('settings_theme_title', '深浅色模式'),
          picker: {
            activeMode: mode,
            options: [
              { mode: 'system', labelKey: 'settings_theme_system', label: t('settings_theme_system', '跟随系统设置'), previewSrc: THEME_PREVIEWS.system },
              { mode: 'light', labelKey: 'settings_theme_light', label: t('settings_theme_light', '浅色'), previewSrc: THEME_PREVIEWS.light },
              { mode: 'dark', labelKey: 'settings_theme_dark', label: t('settings_theme_dark', '深色'), previewSrc: THEME_PREVIEWS.dark }
            ]
          }
        },
        rows: [
          {
            type: 'segmented',
            key: iconStyle.key,
            compact: false,
            title: { text: t('settings_icon_style_title', '图标风格') },
            groupId: '_x_extension_icon_style_tabs_wrap_2026_unique_',
            ariaLabel: t('settings_icon_style_title', '图标风格'),
            segmented: {
              activeValue: icons,
              dataAttribute: 'data-icon-style',
              items: ICON_STYLES.map((style) => style === 'kubai-line'
                ? {
                    value: style,
                    labelKey: 'settings_icon_style_kubai_line',
                    label: t('settings_icon_style_kubai_line', 'Kubai Icons'),
                    tooltipKey: 'settings_icon_style_kubai_line_tooltip',
                    tooltip: t('settings_icon_style_kubai_line_tooltip', 'Lumno 作者的开源图标库，圆润活泼，部分图标带动效')
                  }
                : {
                    value: style,
                    labelKey: 'settings_icon_style_remix',
                    label: t('settings_icon_style_remix', 'Remix Icon'),
                    tooltipKey: 'settings_icon_style_remix_tooltip',
                    tooltip: t('settings_icon_style_remix_tooltip', '成熟的图标库，圆角较小')
                  })
            }
          },
          {
            type: 'toggle',
            key: motionEffectsEnabled.key,
            title: {
              text: t('settings_motion_effects_title', '动态效果'),
              info: t('settings_motion_effects_desc', '如遇卡顿，或倾向于更利落的唤起方式，可关闭')
            },
            toggle: { id: '_x_extension_motion_effects_toggle_2026_unique_', checked: motionEffects }
          },
          {
            type: 'toggle',
            key: simpleModeEnabled.key,
            title: { text: t('settings_simple_mode_title', '简洁模式') },
            description: t('settings_simple_mode_desc', '移除更多提示元素，使搜索框更简洁'),
            toggle: { id: '_x_extension_simple_mode_toggle_2026_unique_', checked: simpleMode }
          }
        ]
      }}
    />
  );
}
