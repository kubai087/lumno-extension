import { describe, expect } from 'vitest';
import * as SETTINGS from '../../src/domain/settings';
import { defineFlows } from './flow';

const flow = defineFlows();

const RESET_BUTTON = '#_x_extension_settings_reset_2026_unique_';
const ENGINE = { id: 'e2e', key: 'zz', name: 'Reset test', template: 'https://example.com/?q={query}' };

describe('resetting settings', () => {
  // The Account tab's reset puts changed options back to their defaults on
  // open pages and keeps what the person added.
  flow('puts the options back and keeps the site searches', async ({ browser }) => {
    const page = await browser.openPage(browser.extensionUrl('src/options/options.html#account'));
    await page.waitFor(`Boolean(document.querySelector('${RESET_BUTTON}'))`, { timeout: 8000, message: 'the reset button did not show' });
    await page.evaluate(`chrome.storage.sync.set(${JSON.stringify({
      [SETTINGS.themeMode.key]: 'dark',
      [SETTINGS.newtabZenMode.key]: true,
      [SETTINGS.siteSearchCustom.key]: [ENGINE]
    })})`);
    const themed = `document.querySelector('#_x_extension_settings_panel_2024_unique_').dataset.theme`;
    await page.waitFor(`${themed} === 'dark'`, { message: 'the page did not turn dark' });
    await page.evaluate(`document.querySelector('${RESET_BUTTON}').click()`);
    const confirm = `document.querySelector('${RESET_BUTTON}_popconfirm ._x_extension_shortcut_save_2024_unique_')`;
    await page.waitFor(`Boolean(${confirm})`, { message: 'the reset did not ask first' });
    await page.evaluate(`${confirm}.click()`);
    await page.waitFor(`${themed} !== 'dark'`, { message: 'the page kept the dark theme' });
    const stored = `chrome.storage.sync.get(${JSON.stringify([SETTINGS.themeMode.key, SETTINGS.newtabZenMode.key, SETTINGS.siteSearchCustom.key])})`;
    const values = JSON.parse(String(await page.evaluate(`${stored}.then(JSON.stringify)`)));
    expect(SETTINGS.themeMode.parse(values[SETTINGS.themeMode.key])).toBe('system');
    expect(SETTINGS.newtabZenMode.parse(values[SETTINGS.newtabZenMode.key])).toBe(false);
    expect(values[SETTINGS.siteSearchCustom.key]).toEqual([ENGINE]);
    await browser.closePage(page);
  });
});
