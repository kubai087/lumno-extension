import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_SETTINGS, BROWSER_SYNC_KEYS, RESETTABLE_SETTINGS, WEBDAV_ONLY_KEYS, getSetting } from './registry';
import { REMOVED_KEYS } from './removed';

// The keys browser sync carried in the last release. Older devices read and
// write exactly these, so the list only ever grows; a key this version no
// longer uses is listed as removed.
const RELEASED_BROWSER_SYNC_KEYS: readonly string[] = [
  '_x_extension_theme_mode_2024_unique_',
  '_x_extension_language_2024_unique_',
  '_x_extension_recent_mode_2024_unique_',
  '_x_extension_recent_count_2024_unique_',
  '_x_extension_newtab_width_mode_2026_unique_',
  '_x_extension_newtab_search_width_2026_unique_',
  '_x_extension_newtab_input_auto_focus_enabled_2026_unique_',
  '_x_extension_newtab_quote_prefs_2026_unique_',
  '_x_extension_newtab_theme_mode_2026_unique_',
  '_x_extension_newtab_theme_scope_2026_unique_',
  '_x_extension_newtab_zen_mode_2026_unique_',
  '_x_extension_newtab_wallpaper_2026_unique_',
  '_x_extension_newtab_online_wallpaper_2026_unique_',
  '_x_extension_newtab_link_wallpapers_2026_unique_',
  '_x_extension_newtab_daily_wallpaper_picks_2026_unique_',
  '_x_extension_newtab_curated_mix_excluded_2026_unique_',
  '_x_extension_newtab_wallpaper_overlay_2026_unique_',
  '_x_extension_newtab_wallpaper_effect_2026_unique_',
  '_x_extension_newtab_favicon_2026_unique_',
  '_x_extension_overlay_size_mode_2026_unique_',
  '_x_extension_overlay_width_2026_unique_',
  '_x_extension_overlay_enter_animation_2026_unique_',
  '_x_extension_overlay_page_theme_adaptation_enabled_2026_unique_',
  '_x_extension_bookmark_count_2024_unique_',
  '_x_extension_bookmark_columns_2024_unique_',
  '_x_extension_bookmark_view_mode_2026_unique_',
  '_x_extension_bookmark_folder_icons_visible_2026_unique_',
  '_x_extension_bookmark_folder_color_refs_2026_unique_',
  '_x_extension_bookmark_folder_color_presets_2026_unique_',
  '_x_extension_newtab_pinned_recent_sites_2026_unique_',
  '_x_extension_newtab_hidden_recent_sites_2026_unique_',
  '_x_extension_newtab_shortcuts_2026_unique_',
  '_x_extension_newtab_shortcuts_chunk_2_2026_unique_',
  '_x_extension_newtab_shortcuts_chunk_3_2026_unique_',
  '_x_extension_newtab_shortcuts_v2_2026_unique_',
  '_x_extension_newtab_shortcuts_v2_chunk_2_2026_unique_',
  '_x_extension_newtab_shortcuts_v2_chunk_3_2026_unique_',
  '_x_extension_newtab_shortcuts_visible_2026_unique_',
  '_x_extension_newtab_shortcut_add_visible_2026_unique_',
  '_x_extension_newtab_shortcut_dock_magnification_enabled_2026_unique_',
  '_x_extension_newtab_shortcut_group_auto_fill_2026_unique_',
  '_x_extension_newtab_feedback_button_visible_2026_unique_',
  '_x_extension_newtab_appearance_button_visible_2026_unique_',
  '_x_extension_newtab_glass_style_2026_unique_',
  '_x_extension_newtab_glass_theme_2026_unique_',
  '_x_extension_newtab_shortcut_width_2026_unique_',
  '_x_extension_newtab_shortcut_columns_2026_unique_',
  '_x_extension_newtab_shortcut_size_2026_unique_',
  '_x_extension_newtab_shortcut_gap_2026_unique_',
  '_x_extension_update_notice_enabled_2026_unique_',
  '_x_extension_motion_effects_enabled_2026_unique_',
  '_x_extension_simple_mode_enabled_2026_unique_',
  '_x_extension_number_shortcut_instant_enabled_2026_unique_',
  '_x_extension_macos_ctrl_suggestion_navigation_enabled_2026_unique_',
  '_x_extension_site_search_space_trigger_enabled_2026_unique_',
  '_x_extension_auto_pip_enabled_2026_unique_',
  '_x_extension_tab_switcher_enabled_2026_unique_',
  '_x_extension_tab_switcher_current_window_only_2026_unique_',
  '_x_extension_document_pip_enabled_2026_unique_',
  '_x_extension_pinned_tab_recovery_enabled_2026_unique_',
  '_x_extension_link_preview_enabled_2026_unique_',
  '_x_extension_selection_quick_actions_enabled_2026_unique_',
  '_x_extension_selection_quick_actions_provider_2026_unique_',
  '_x_extension_selection_quick_actions_group_enabled_2026_unique_',
  '_x_extension_overlay_tab_priority_2024_unique_',
  '_x_extension_newtab_wordmark_visible_2026_unique_',
  '_x_extension_newtab_time_font_weight_2026_unique_',
  '_x_extension_newtab_time_font_size_2026_unique_',
  '_x_extension_newtab_time_opacity_2026_unique_',
  '_x_extension_newtab_time_ink_2026_unique_',
  '_x_extension_newtab_time_font_2026_unique_',
  '_x_extension_newtab_time_seconds_visible_2026_unique_',
  '_x_extension_newtab_time_12_hour_2026_unique_',
  '_x_extension_restricted_action_2024_unique_',
  '_x_extension_search_result_priority_2026_unique_',
  '_x_extension_search_result_source_types_2026_unique_',
  '_x_extension_search_result_display_limit_2026_unique_',
  '_x_extension_search_result_tab_position_2026_unique_',
  '_x_extension_search_fuzzy_pinyin_enabled_2026_unique_',
  '_x_extension_overlay_open_tabs_default_visible_2026_unique_',
  '_x_extension_overlay_open_in_current_tab_2026_unique_',
  '_x_extension_fallback_hotkey_2024_unique_',
  '_x_extension_site_search_custom_2024_unique_',
  '_x_extension_site_search_disabled_2024_unique_',
  '_x_extension_aggregate_searches_2026_unique_',
  '_x_extension_aggregate_search_auto_group_enabled_2026_unique_',
  '_x_extension_search_source_order_2026_unique_',
  '_x_extension_progress_tracking_enabled_2026_unique_',
  '_x_extension_newtab_open_in_new_tab_2026_unique_',
  '_x_extension_newtab_search_prefill_2026_unique_',
  '_x_extension_search_blacklist_2026_unique_',
  '_x_extension_favicon_request_blacklist_2026_unique_',
  '_x_extension_favicon_enhanced_fetch_enabled_2026_unique_',
  '_x_extension_default_search_engine_2024_unique_'
];

const ROOT = process.cwd();

function listSourceFiles(directory: string): string[] {
  return readdirSync(join(ROOT, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return listSourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('settings registry', () => {
  it('gives every setting its own key', () => {
    const keys = ALL_SETTINGS.map((setting) => setting.key);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it('keeps every key browser sync carried in the last release unless it is removed', () => {
    expect(RELEASED_BROWSER_SYNC_KEYS.filter((key) => !BROWSER_SYNC_KEYS.includes(key))).toEqual([
      '_x_extension_newtab_glass_theme_2026_unique_'
    ]);
    RELEASED_BROWSER_SYNC_KEYS.filter((key) => !BROWSER_SYNC_KEYS.includes(key))
      .forEach((key) => expect(REMOVED_KEYS).toContain(key));
    expect(BROWSER_SYNC_KEYS.filter((key) => !RELEASED_BROWSER_SYNC_KEYS.includes(key))).toEqual([
      '_x_extension_icon_style_2026_unique_',
      '_x_extension_newtab_glass_adaptive_2026_unique_',
      '_x_extension_newtab_liquid_glass_tint_dark_2026_unique_',
      '_x_extension_newtab_liquid_glass_tint_light_2026_unique_',
      '_x_extension_newtab_presentation_mode_2026_unique_',
      '_x_extension_newtab_shortcut_icon_scale_2026_unique_',
      '_x_extension_page_shortcut_menu_enabled_2026_unique_',
      '_x_extension_newtab_dynamic_wallpaper_time_2026_unique_',
      '_x_extension_bookmark_topbar_layout_2026_unique_',
      '_x_extension_read_later_menu_enabled_2026_unique_',
      '_x_extension_read_later_removal_effect_2026_unique_',
      '_x_extension_last_site_search_prefill_enabled_2026_unique_',
      '_x_extension_overlay_open_tabs_order_2026_unique_'
    ]);
  });

  it('carries only preferences through browser sync and only device values through WebDAV alone', () => {
    BROWSER_SYNC_KEYS.forEach((key) => expect(getSetting(key)?.area).toBe('preferences'));
    WEBDAV_ONLY_KEYS.forEach((key) => expect(getSetting(key)?.area).toBe('device'));
  });

  it('spells each key only in its declaration', () => {
    const outside = listSourceFiles('src')
      .filter((path) => !path.startsWith('src/domain/settings/'))
      .flatMap((path) => {
        const text = readFileSync(join(ROOT, path), 'utf8');
        return ALL_SETTINGS.filter((setting) => text.includes(`'${setting.key}'`) || text.includes(`"${setting.key}"`))
          .map((setting) => `${path}: ${setting.key}`);
      });
    expect(outside).toEqual([]);
  });

  // The registry cannot see what an opaque value holds, so each one that
  // travels is either declared as content or listed here as an option.
  it('resets an opaque value only when it is known to be an option', () => {
    const opaqueOptions = RESETTABLE_SETTINGS
      .filter((setting) => setting.sync !== 'none' && setting.default === undefined)
      .map((setting) => setting.key);
    expect(opaqueOptions).toEqual([
      '_x_extension_newtab_curated_mix_excluded_2026_unique_',
      '_x_extension_newtab_daily_wallpaper_picks_2026_unique_',
      '_x_extension_newtab_dynamic_wallpaper_time_2026_unique_',
      '_x_extension_newtab_favicon_2026_unique_',
      '_x_extension_newtab_local_wallpaper_2026_unique_',
      '_x_extension_newtab_online_wallpaper_2026_unique_',
      '_x_extension_newtab_wallpaper_2026_unique_',
      '_x_extension_newtab_wallpaper_effect_2026_unique_',
      '_x_extension_newtab_wallpaper_overlay_2026_unique_',
      '_x_extension_bookmark_topbar_layout_2026_unique_',
      '_x_extension_bookmark_topbar_surface_color_dark_2026_unique_',
      '_x_extension_bookmark_topbar_surface_color_light_2026_unique_',
      '_x_extension_bookmark_topbar_surface_mode_2026_unique_',
      '_x_extension_default_search_engine_2024_unique_',
      '_x_extension_fallback_hotkey_2024_unique_'
    ]);
  });

  it('keeps content and this device\'s own records out of a reset', () => {
    const keys = RESETTABLE_SETTINGS.map((setting) => setting.key);
    expect(new Set(keys).size).toBe(keys.length);
    ALL_SETTINGS.filter((setting) => setting.content || ['cache', 'session', 'browserSync'].includes(setting.area))
      .forEach((setting) => expect(keys).not.toContain(setting.key));
    ['_x_extension_newtab_shortcuts_v2_2026_unique_', '_x_extension_site_search_custom_2024_unique_', '_x_extension_read_later_pages_2026_unique_',
      '_x_extension_local_primary_2026_unique_', '_x_extension_settings_schema_version_2026_unique_']
      .forEach((key) => expect(keys).not.toContain(key));
  });

  it('reads nothing stored as the default', () => {
    ALL_SETTINGS.forEach((setting) => expect(setting.parse(undefined)).toEqual(setting.default));
  });
});
