// Opening URLs, bookmarks, shortcuts and searches from the New Tab with the
// right tab disposition.
import type { DefaultTabOpen, Disposition, OpenEvent } from '../domain/navigation-disposition';
import type { NewtabOpenInNewTabSurface } from '../domain/settings';
import * as LumnoMessaging from '../platform/messaging';
import type { ShowToast, Translate } from './newtab-types';
import type { DefaultSearchEngine } from '../shared/search-panel/default-engine';
import { newtabOpenInNewTab } from '../domain/settings/newtab-page';
import type { SettingsStore } from '../platform/settings-store';
import * as NAVIGATION_DISPOSITION from '../domain/navigation-disposition';
import * as SearchDirectNavigation from '../domain/search/utils/direct-navigation';
import { openReadLaterCard } from './recent/read-later-cards';

// A shortcut as the page opens it: a site, or a bookmark folder.

// The keys a surface's click or Enter was made with.
type SurfaceOpenKeys = Pick<DefaultTabOpen, 'openInBackgroundTab' | 'openInOtherTab'>;

interface PageNavigationDeps {
  settings: Pick<SettingsStore, 'get'>;
  showToast: ShowToast;
  t: Translate;
  searchEngine: Pick<DefaultSearchEngine, 'searchUrl'>;
}

function createPageNavigation(deps: PageNavigationDeps) {
  const {
    settings,
    searchEngine
  } = deps;

  function navigateToUrl(url: string | null | undefined): void {
    if (!url) {
      return;
    }
    // The browser may refuse a local file; the worker then shows why.
    if (/^file:/i.test(url)) {
      LumnoMessaging.sendBackgroundMessage(chrome.runtime, { action: 'createTab', url, disposition: 'currentTab' });
      return;
    }
    if (chrome.tabs && chrome.tabs.getCurrent) {
      chrome.tabs.getCurrent(function(tab) {
        if (chrome.runtime.lastError) {
          window.location.href = url;
          return;
        }
        if (tab && tab.id) {
          chrome.tabs.update(tab.id, { url: url });
        } else {
          window.location.href = url;
        }
      });
    } else {
      window.location.href = url;
    }
  }

  function isMiddleClick(event: OpenEvent | null | undefined): boolean {
    return NAVIGATION_DISPOSITION.isMiddleClick(event);
  }

  function getOpenDisposition(event: OpenEvent | Disposition | null | undefined, fallback?: Disposition): Disposition {
    if (typeof event === 'string') {
      return event === 'backgroundTab' ? 'backgroundTab' : (fallback || event || 'newTab');
    }
    return NAVIGATION_DISPOSITION.getDisposition(event, fallback);
  }

  function openExternalNewTabUrl(url: string | null | undefined, eventOrDisposition?: OpenEvent | Disposition | null): boolean {
    if (!url) {
      return false;
    }
    const disposition = typeof eventOrDisposition === 'string'
      ? eventOrDisposition
      : getOpenDisposition(eventOrDisposition, 'newTab');
    if (chrome && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      LumnoMessaging.sendBackgroundMessage(chrome.runtime, {
        action: 'createTab',
        url,
        disposition
      });
      return true;
    }
    if (chrome && chrome.tabs && typeof chrome.tabs.create === 'function') {
      chrome.tabs.create({ url, active: disposition !== 'backgroundTab' });
      return true;
    }
    window.open(url, '_blank', 'noopener');
    return true;
  }

  // A plain click opens in the current tab unless the surface's "open in a new
  // tab" setting is on; Shift opens in the other one, and a background-open
  // click goes to the background.
  function getSurfaceOpenDisposition(surface: string | undefined, keys: SurfaceOpenKeys): Disposition {
    const prefs = settings.get(newtabOpenInNewTab);
    return NAVIGATION_DISPOSITION.getDefaultTabDisposition({
      ...keys,
      currentTabByDefault: !(prefs && isOpenInNewTabSurface(surface) && prefs[surface] === true)
    });
  }

  function isOpenInNewTabSurface(surface: string | undefined): surface is NewtabOpenInNewTabSurface {
    return surface === 'search' || surface === 'shortcuts' || surface === 'bookmarks' || surface === 'recentSites';
  }

  // Returns where the URL went, so a card can tell whether the New Tab is
  // navigating away or staying behind.
  function openUrlFromNewtabCard(
    url: string | null | undefined,
    options?: (SurfaceOpenKeys & { surface?: string; readLater?: boolean }) | null
  ): Disposition | '' {
    if (!url) {
      return '';
    }
    const config = options && typeof options === 'object' ? options : {};
    const disposition = getSurfaceOpenDisposition(config.surface, config);
    // The worker opens a page of the read later list, in this tab too, to
    // know when it was read.
    if (config.readLater) {
      openReadLaterCard(url, disposition);
      return disposition;
    }
    if (disposition !== 'currentTab' &&
        chrome && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      LumnoMessaging.sendBackgroundMessage(chrome.runtime, {
        action: 'createTab',
        url: url,
        disposition
      });
      return disposition;
    }
    navigateToUrl(url);
    return 'currentTab';
  }

  function markCurrentTabForSearchTracking(): void {
    if (!chrome || !chrome.tabs || !chrome.tabs.getCurrent || !chrome.runtime || !chrome.runtime.sendMessage) {
      return;
    }
    chrome.tabs.getCurrent((tab) => {
      if (tab && typeof tab.id === 'number') {
        LumnoMessaging.sendBackgroundMessage(chrome.runtime, { action: 'trackSearchTab', tabId: tab.id });
      }
    });
  }

  function runBrowserSearch(query: string, disposition: Parameters<typeof chrome.search.query>[0]['disposition'], onFail?: () => void): boolean {
    if (chrome && chrome.search && typeof chrome.search.query === 'function') {
      try {
        chrome.search.query({ text: query, disposition: disposition || 'CURRENT_TAB' }, () => {
          if (chrome.runtime && chrome.runtime.lastError && typeof onFail === 'function') {
            onFail();
          }
        });
        return true;
      } catch {
        if (typeof onFail === 'function') {
          onFail();
        }
        return false;
      }
    }
    return false;
  }

  function navigateToQuery(query: string, forceSearch?: boolean, disposition?: Disposition): void {
    if (disposition && disposition !== 'currentTab' &&
        chrome && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      LumnoMessaging.sendBackgroundMessage(chrome.runtime, {
        action: 'searchOrNavigate',
        query: query,
        forceSearch: Boolean(forceSearch),
        disposition
      });
      return;
    }
    const directUrl = !forceSearch ? SearchDirectNavigation.getDirectNavigationUrl(query) : '';
    let targetUrl = query;
    if (directUrl) {
      navigateToUrl(directUrl);
      return;
    }
    markCurrentTabForSearchTracking();
    const attempted = runBrowserSearch(query, 'CURRENT_TAB', () => {
      const fallbackUrl = searchEngine.searchUrl(query);
      navigateToUrl(fallbackUrl);
    });
    if (attempted) {
      return;
    }
    targetUrl = searchEngine.searchUrl(query);
    navigateToUrl(targetUrl);
  }

  return {
    navigateToUrl,
    isMiddleClick,
    getOpenDisposition,
    openExternalNewTabUrl,
    openUrlFromNewtabCard,
    navigateToQuery
  };
}

type PageNavigation = ReturnType<typeof createPageNavigation>;

export { createPageNavigation };
export type { PageNavigation, PageNavigationDeps, SurfaceOpenKeys };
