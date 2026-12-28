// The browser's tabs as the read later list uses them.
import { getReadLaterUrl } from '../../domain/read-later';
import { groupTabs, openBackgroundTabs } from '../bookmark-tab-groups';
import { createSearchResultTab, getResolvedTabUrl, isBrowserNewtabUrl, isLumnoNewtabUrl } from '../browser-urls-service';
import { focusWindowAndActivateTab } from '../tab-switcher/open';
import type { ReadLaterTabActions } from './service';

// The group's name in the person's language.
type GetGroupTitle = () => Promise<string>;

async function findGroup(title: string, windowId: number | undefined): Promise<number | undefined> {
  if (!title || typeof windowId !== 'number') return undefined;
  const groups = await chrome.tabGroups.query({ title, windowId }).catch(() => []);
  return groups.length ? groups[0].id : undefined;
}

function createReadLaterTabActions(getGroupTitle: GetGroupTitle): ReadLaterTabActions {
  return {
    get: (tabId) => chrome.tabs.get(tabId).then((tab) => tab || null, () => null),
    async getActive(windowId) {
      const scope = typeof windowId === 'number' ? { windowId } : { lastFocusedWindow: true };
      const tabs = await chrome.tabs.query({ active: true, ...scope }).catch(() => []);
      return tabs[0] || null;
    },
    async findByUrl(url) {
      const tabs = await chrome.tabs.query({}).catch(() => []);
      return tabs.find((tab) => tab.incognito !== true && getReadLaterUrl(tab.url) === url) || null;
    },
    show: (tab) => new Promise((resolve) => {
      if (typeof tab.id !== 'number') {
        resolve(false);
        return;
      }
      focusWindowAndActivateTab(tab.id, tab.windowId, (result) => resolve(result.ok === true));
    }),
    navigate: (tabId, url) => chrome.tabs.update(tabId, { url, active: true }).then((tab) => Boolean(tab), () => false),
    create: (url, sourceTab, active) => new Promise((resolve) => {
      createSearchResultTab({ url, active }, sourceTab, (tab) => resolve(tab));
    }),
    async createGroup(urls, windowId) {
      const tabs = await openBackgroundTabs(chrome, urls, { windowId });
      const tabIds = tabs.map((tab) => tab.id);
      // Where the browser has no tab groups the tabs stay on their own.
      if (tabIds.length && chrome.tabGroups && typeof chrome.tabs.group === 'function') {
        const title = await getGroupTitle();
        await groupTabs(chrome, tabIds, title, await findGroup(title, tabs[0].windowId));
      }
      return urls.map((url) => {
        const index = tabs.findIndex((tab) => tab.requestedUrl === url);
        return index >= 0 ? tabs[index].id : null;
      });
    },
    isNewtab(tab) {
      const url = getResolvedTabUrl(tab);
      return isLumnoNewtabUrl(url) || isBrowserNewtabUrl(url);
    }
  };
}

export { createReadLaterTabActions };
