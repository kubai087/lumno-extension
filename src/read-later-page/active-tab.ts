// The tab in front in the list's own window, which tells the page being read.
import { createStore } from '../shared/state/store';
import type { Store } from '../shared/state/store';
import type { ReadLaterActiveTab } from './model';

interface ActiveTabState {
  tab: ReadLaterActiveTab | null;
  windowId: number | undefined;
}

async function readActiveTab(chromeApi: typeof chrome, windowId: number | undefined): Promise<ReadLaterActiveTab | null> {
  const scope = typeof windowId === 'number' ? { windowId } : { currentWindow: true };
  const [tab] = await chromeApi.tabs.query({ active: true, ...scope });
  return tab && typeof tab.id === 'number' ? { id: tab.id, url: String(tab.url || ''), title: String(tab.title || '') } : null;
}

function isSameTab(a: ReadLaterActiveTab | null, b: ReadLaterActiveTab | null): boolean {
  return a === b || Boolean(a && b && a.id === b.id && a.url === b.url && a.title === b.title);
}

// Follows the tab for as long as the page lives; settles once it is known.
async function followActiveTab(chromeApi: typeof chrome): Promise<Store<ActiveTabState>> {
  const windowId = await chromeApi.windows.getCurrent().then((current) => current.id, () => undefined);
  const store = createStore<ActiveTabState>({ tab: null, windowId });
  let request = 0;
  const refresh = async (): Promise<void> => {
    const current = ++request;
    const tab = await readActiveTab(chromeApi, windowId).catch(() => null);
    if (current === request && !isSameTab(tab, store.getSnapshot().tab)) store.setState({ tab });
  };
  chromeApi.tabs.onActivated.addListener((info) => {
    if (info.windowId === windowId) void refresh();
  });
  chromeApi.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tab.active && tab.windowId === windowId && (changeInfo.url || changeInfo.title || changeInfo.status)) void refresh();
  });
  await refresh();
  return store;
}

export { followActiveTab };
export type { ActiveTabState };
