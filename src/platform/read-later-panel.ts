// Opening the read later list: in the browser's side panel, or as a tab
// where the browser has none or refuses to open it.
import { ROUTE_PATHS, buildExtensionUrl } from '../domain/extension-routes';

interface ReadLaterPanelChromeApi {
  runtime: { getURL(path: string): string };
  sidePanel?: { open?(options: { windowId: number }): Promise<void> };
  tabs: { create(properties: { url: string; windowId?: number }): unknown };
}

// Firefox's sidebar; the chrome types do not know it.
function getSidebarOpen(chromeApi: ReadLaterPanelChromeApi): (() => unknown) | null {
  const sidebar: unknown = Reflect.get(chromeApi, 'sidebarAction');
  const open: unknown = sidebar && typeof sidebar === 'object' ? Reflect.get(sidebar, 'open') : null;
  return typeof open === 'function' ? () => Reflect.apply(open, sidebar, []) : null;
}

// The browser opens a side panel only while it handles something the person
// did, so this asks at once, before anything is awaited.
function requestPanel(chromeApi: ReadLaterPanelChromeApi, windowId: number | undefined): Promise<unknown> | null {
  try {
    if (chromeApi.sidePanel && typeof chromeApi.sidePanel.open === 'function' && typeof windowId === 'number') {
      return Promise.resolve(chromeApi.sidePanel.open({ windowId }));
    }
    const openSidebar = getSidebarOpen(chromeApi);
    return openSidebar ? Promise.resolve(openSidebar()) : null;
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('side-panel-failed'));
  }
}

// Resolves to whether the list opened, in the panel or in a tab.
async function openReadLaterPanel(chromeApi: ReadLaterPanelChromeApi, windowId?: number): Promise<boolean> {
  const request = requestPanel(chromeApi, windowId);
  if (request) {
    try {
      await request;
      return true;
    } catch (_error) {
      // The tab below shows the same list.
    }
  }
  try {
    await chromeApi.tabs.create({
      url: buildExtensionUrl(chromeApi, ROUTE_PATHS.readLater),
      ...(typeof windowId === 'number' ? { windowId } : {})
    });
    return true;
  } catch (_error) {
    return false;
  }
}

export { openReadLaterPanel };
export type { ReadLaterPanelChromeApi };
