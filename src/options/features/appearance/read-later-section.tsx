// The Appearance tab's Read later list section: which effect plays on a page
// taken out of the list. It is one of the motion effects, so it is turned off
// with them.
import { useMemo } from 'react';
import { READ_LATER_REMOVAL_EFFECTS, motionEffectsEnabled, readLaterRemovalEffect } from '../../../domain/settings';
import { useSetting } from '../../../shared/react/use-setting';
import { useMessages, useOptionsPage } from '../../app/context';
import { saveSetting } from '../../app/save-setting';
import { SettingsRows, type SettingsRowsHandlers } from '../../react/settings-rows-view';

export function ReadLaterSection() {
  const { settingsStore } = useOptionsPage();
  const t = useMessages();
  const effect = useSetting(settingsStore, readLaterRemovalEffect);
  const motionEffects = useSetting(settingsStore, motionEffectsEnabled);
  const handlers = useMemo<SettingsRowsHandlers>(() => ({
    onToggle() {},
    onSelect(key, value) {
      if (key === readLaterRemovalEffect.key) {
        saveSetting(settingsStore, readLaterRemovalEffect, readLaterRemovalEffect.parse(value));
      }
    }
  }), [settingsStore]);
  return (
    <SettingsRows
      handlers={handlers}
      rows={[
        { type: 'header', key: 'header', title: t('settings_read_later_section_title', '稍后阅读列表') },
        {
          type: 'segmented',
          key: readLaterRemovalEffect.key,
          rowId: '_x_extension_read_later_removal_effect_row_2026_unique_',
          title: {
            text: t('settings_read_later_removal_effect_title', '移除页面时的动画'),
            info: t('settings_read_later_removal_effect_desc', '关闭「动态效果」后不播放')
          },
          groupId: '_x_extension_read_later_removal_effect_tabs_wrap_2026_unique_',
          ariaLabel: t('settings_read_later_removal_effect_title', '移除页面时的动画'),
          segmented: {
            activeValue: effect,
            dataAttribute: 'data-read-later-removal-effect',
            disabled: !motionEffects,
            items: READ_LATER_REMOVAL_EFFECTS.map((value) => value === 'burn'
              ? {
                  value,
                  labelKey: 'settings_read_later_removal_effect_burn',
                  label: t('settings_read_later_removal_effect_burn', '燃烧')
                }
              : {
                  value,
                  labelKey: 'settings_read_later_removal_effect_peel',
                  label: t('settings_read_later_removal_effect_peel', '掀掉')
                })
          }
        }
      ]}
    />
  );
}
