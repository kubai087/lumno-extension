import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect } from 'vitest';
import { activeTabUrl, defineFlows, delay, focusNewtabSearch, focusTab, openOverlay, type Browser, type PageSession } from './flow';

// A file path pasted into the search box opens the file, where Chrome lets
// the extension open files.
const flow = defineFlows();
const ROW_TYPES = `Array.from(document.querySelectorAll('.x-nt-suggestion-item')).map((row) => row._xSuggestion?.type)`;

let folder = '';
let filePath = '';
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'lumno files-'));
  filePath = join(folder, '设计 稿.html');
  writeFileSync(filePath, '<!doctype html><meta charset="utf-8"><title>Local page</title>');
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function openNewtabWithPath(browser: Browser): Promise<PageSession> {
  const page = await browser.openPage(browser.extensionUrl('newtab.html'));
  await focusNewtabSearch(page);
  await page.type(filePath);
  await page.waitFor(`${ROW_TYPES}[0] === 'directUrl'`, { message: 'the file is not the first row' });
  return page;
}

// An installed extension starts without file access; an unpacked one has it.
// Turning it off restarts the extension, which needs developer mode.
async function turnOffFileAccess(browser: Browser): Promise<void> {
  const page = await browser.openPage('chrome://extensions/');
  await page.evaluate(`(async () => {
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: '${browser.extensionId}', fileAccess: false });
  })()`);
  await page.waitFor(`chrome.developerPrivate.getExtensionInfo('${browser.extensionId}')
    .then((info) => info.state === 'ENABLED' && !info.fileAccess.isActive)`, { message: 'file access is still on' });
  await browser.closePage(page);
}

describe('local files', () => {
  flow('open from a path pasted into New Tab', async ({ browser }) => {
    const page = await openNewtabWithPath(browser);
    expect(await page.evaluate(`document.querySelector('.x-nt-suggestion-item').textContent`)).toContain(filePath);
    await page.press('Enter');
    await page.waitFor(`document.title === 'Local page'`, { message: 'the file did not open' });
  });

  flow('open from a path pasted into the overlay', async ({ browser, fixtures }) => {
    const web = await browser.openPage(fixtures.url('/page.html'));
    await focusTab(browser, web);
    await openOverlay(browser, web);
    await web.type(filePath);
    await web.press('Enter');
    let url = '';
    for (let attempt = 0; attempt < 50 && !url.startsWith('file:'); attempt += 1) {
      await delay(100);
      url = String(await activeTabUrl(browser));
    }
    expect(decodeURIComponent(url)).toBe(`file://${filePath}`);
  });

  flow('show how to turn on file access when Chrome refuses', async ({ browser }) => {
    await turnOffFileAccess(browser);
    const page = await openNewtabWithPath(browser);
    await page.press('Enter');
    await page.waitFor(`Boolean(document.getElementById('_x_extension_newtab_notice_banner_2026_unique_'))`, { message: 'no notice in the New Tab' });

    // A file that was to open in another tab leaves this one alone.
    const noticeTabs = `chrome.tabs.query({}).then((tabs) => tabs.filter((tab) => (tab.pendingUrl || tab.url).includes('notice=file-access')).length)`;
    const before = Number(await page.evaluate(noticeTabs));
    await page.evaluate(`chrome.runtime.sendMessage({ action: 'createTab', url: 'file:///tmp/a.html', disposition: 'newTab' })`);
    await page.waitFor(`${noticeTabs}.then((count) => count === ${before + 1})`, { message: 'no notice in a new tab' });
  });
});
