// The rows that open a page without searching: a typed address, and the
// browser pages and sites the shortcut rules name; and the page Enter opens
// for a query that leads straight to one.
import type { ShortcutRule } from '../../domain/messages';
import * as SearchDirectNavigation from '../../domain/search/utils/direct-navigation';
import { readLocalFilePath } from '../../domain/search/utils/local-file-path';
import { shortcutRuleMatches } from '../../domain/shortcut-rules-reader';
import * as BROWSER_PROFILE from '../../platform/browser-profile';
import type { SearchLocale } from './labels';
import { loadShortcutRules } from './shortcut-rules';

interface QuickNavigationRow {
  type: 'browserPage' | 'directUrl';
  title: string;
  url: string;
  favicon: string;
}

interface QuickNavigationOptions {
  locale: Pick<SearchLocale, 'formatMessage'>;
  // The icon the surface shows for a page.
  getFaviconUrl(pageUrl: string): string;
  // The browser's name, from the worker, where this page cannot tell it (a
  // content script does not see the browser's own extension APIs).
  browserName?: string;
}

class QuickNavigation {
  private readonly options: QuickNavigationOptions;

  constructor(options: QuickNavigationOptions) {
    this.options = options;
  }

  // The rows of the rules the input is a word of.
  readonly keywordRows = (input: string, rules: readonly ShortcutRule[]): QuickNavigationRow[] => {
    const browserProfile = BROWSER_PROFILE.getBrowserInternalProfile(navigator);
    const scheme = browserProfile.scheme;
    const rows: QuickNavigationRow[] = [];
    rules.forEach((rule) => {
      if (!rule || !shortcutRuleMatches(rule, input)) {
        return;
      }
      if (rule.type === 'browserPage' && rule.path) {
        if (!BROWSER_PROFILE.canOpenBrowserPages(scheme)) {
          return;
        }
        const url = `${scheme}${rule.path}`;
        const browserName = this.options.browserName || browserProfile.name;
        rows.push(this.row('browserPage', url, browserName
          ? this.options.locale.formatMessage('open_browser_url', '打开 {browser}：{url}', { browser: browserName, url })
          : ''));
      } else if (rule.type === 'url' && rule.url) {
        rows.push(this.row('browserPage', rule.url));
      }
    });
    return rows;
  };

  // The row that opens a typed address or file path, or null when it is
  // neither. Firefox never lets an extension open a file URL.
  readonly directUrlRow = (input: string): QuickNavigationRow | null => {
    const url = SearchDirectNavigation.getDirectNavigationUrl(input);
    if (!url || (/^file:/i.test(url) && BROWSER_PROFILE.isFirefoxExtensionRuntime())) {
      return null;
    }
    const path = readLocalFilePath(input);
    return this.row('directUrl', url, path ? this.openTitle(path) : '');
  };

  // The address a query opens without searching: a typed address or a
  // shortcut rule's page; '' when there is none.
  readonly resolve = (query: string): Promise<string> => {
    const direct = this.directUrlRow(query);
    if (direct) {
      return Promise.resolve(direct.url);
    }
    return loadShortcutRules().then((rules) => {
      const keywordRows = this.keywordRows(query, rules);
      return keywordRows.length ? keywordRows[0].url : '';
    });
  };

  private openTitle(address: string): string {
    return this.options.locale.formatMessage('open_url', '打开 {url}', { url: address });
  }

  private row(type: QuickNavigationRow['type'], url: string, title = ''): QuickNavigationRow {
    return {
      type,
      title: title || this.openTitle(url),
      url,
      favicon: this.options.getFaviconUrl(url)
    };
  }
}

export { QuickNavigation };
export type { QuickNavigationRow };
