// Hosts and direct navigation: normalizing hosts and their aliases,
// the per-site search config, and telling a typed address (with dev hosts,
// numeric hosts and full-width dots) from a search.
import type { SearchSiteConfig } from '../types';
import { getLocalFileUrl } from './local-file-path';

const SEARCH_COMMON_SECOND_LEVEL_DOMAIN_LABELS = new Set([
  'ac',
  'co',
  'com',
  'edu',
  'gov',
  'net',
  'org'
]);

const SEARCH_PRIVATE_DOMAIN_SUFFIXES = new Set([
  'blogspot.com',
  'github.io',
  'netlify.app',
  'notion.site',
  'pages.dev',
  'vercel.app',
  'wordpress.com'
]);

// data: and javascript: are deliberately absent: typed or pasted, they would
// open attacker-chosen content or script as a top-level page, so the input
// is searched for instead.
const DIRECT_NAVIGATION_SINGLE_COLON_PROTOCOLS = new Set([
  'about:',
  'bitcoin:',
  'blob:',
  'ethereum:',
  'filesystem:',
  'geo:',
  'ipfs:',
  'ipns:',
  'magnet:',
  'mailto:',
  'sms:',
  'tel:',
  'urn:',
  'view-source:',
  'webcal:'
]);

const SEARCH_SITE_CONFIG: Record<string, SearchSiteConfig> = {
  'lumno.kubai.design': {
    ignoreAllSearchParamsPaths: new Set(['/', '/release', '/onboarding'])
  },
  'analytics.google.com': {
    directNavigationUrl: 'https://analytics.google.com/analytics/web/',
    directNavigationTitle: 'Google Analytics | 首页'
  },
  'github.com': {
    repoAreaCategories: new Map([
      ['issues', 'repo-issues'],
      ['pulls', 'repo-pulls'],
      ['discussions', 'repo-discussions'],
      ['actions', 'repo-actions'],
      ['wiki', 'repo-wiki'],
      ['releases', 'repo-releases']
    ])
  },
  'x.com': {
    directNavigationUrl: 'https://x.com/',
    directNavigationTitle: 'X'
  }
};

function normalizeHost(hostname: unknown): string {
  return String(hostname || '').toLowerCase().replace(/^www\./, '');
}

// A hash that is the page's route ("#/container/1", "#!/inbox") names a
// different page of a single-page app, so it counts when matching,
// deduplicating and showing an address; any other hash only scrolls within
// the page and is left out. An empty route is none.
function readRouteHash(hash: string): string {
  if (!/^#!?\//.test(hash)) {
    return '';
  }
  const route = hash.replace(/\/+$/, '');
  return route === '#' || route === '#!' ? '' : route;
}

// Host identity for favicons, page themes and site-search providers, as the
// background and New Tab compute it: my.feishu.cn is Feishu's account portal
// and shares feishu.cn's identity. Search ranking, dedup and saved selection
// stats keep the plain host, so their stored keys stay what they were.
const HOST_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'my.feishu.cn': 'feishu.cn'
});

function normalizeHostIdentity(hostname: unknown): string {
  const host = normalizeHost(hostname);
  return Object.prototype.hasOwnProperty.call(HOST_ALIASES, host) ? HOST_ALIASES[host] : host;
}

// Strips control, format, private-use and lone-surrogate code points so
// page titles cannot inject invisible or broken characters into the UI.
function sanitizeDisplayText(text: unknown): string {
  const raw = String(text || '');
  const withoutSpecial = raw.replace(/[\u0000-\u001F\u007F-\u009F\uFEFF\uFFF9-\uFFFD]|\p{Co}/gu, '');
  return withoutSpecial.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
}

function getSearchSuggestionFamilyKey(urlOrHost: unknown): string {
  let host = normalizeHost(urlOrHost);
  try {
    host = normalizeHost(new URL(String(urlOrHost || '')).hostname);
  } catch (e) {
    // Keep host-like inputs as-is.
  }
  if (!host || host === 'localhost' || host.includes(':') || /^\d+(?:\.\d+){3}$/.test(host)) {
    return host;
  }
  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) {
    return host;
  }
  const privateSuffix = Array.from(SEARCH_PRIVATE_DOMAIN_SUFFIXES).find((suffix) => (
    host.endsWith(`.${suffix}`)
  ));
  if (privateSuffix) {
    const suffixLabelCount = privateSuffix.split('.').length;
    return labels.slice(-(suffixLabelCount + 1)).join('.');
  }
  const topLevel = labels[labels.length - 1];
  const secondLevel = labels[labels.length - 2];
  if (
    topLevel.length === 2 &&
    SEARCH_COMMON_SECOND_LEVEL_DOMAIN_LABELS.has(secondLevel) &&
    labels.length >= 3
  ) {
    return labels.slice(-3).join('.');
  }
  return labels.slice(-2).join('.');
}

function getSearchSiteConfig(hostname: unknown): SearchSiteConfig | null {
  const host = normalizeHost(hostname);
  return host ? (SEARCH_SITE_CONFIG[host] || null) : null;
}

function getSearchDirectNavigationUrl(hostname: unknown): string {
  const host = normalizeHost(hostname);
  if (!host) {
    return '';
  }
  const siteConfig = getSearchSiteConfig(host);
  return siteConfig && siteConfig.directNavigationUrl
    ? siteConfig.directNavigationUrl
    : `https://${host}/`;
}

function getSearchDirectNavigationTitle(hostname: unknown, fallbackTitle?: unknown): string {
  const siteConfig = getSearchSiteConfig(hostname);
  const title = siteConfig && siteConfig.directNavigationTitle
    ? siteConfig.directNavigationTitle
    : fallbackTitle;
  return String(title || '').trim();
}

function isNumericDirectNavigationHost(hostname: string): boolean {
  if (!hostname) {
    return false;
  }
  if (!/^(\d{1,3})(\.\d{1,3}){0,3}$/.test(hostname)) {
    return false;
  }
  const parts = hostname.split('.');
  if (parts.length < 1 || parts.length > 4) {
    return false;
  }
  if (parts.length === 1) {
    return parts[0] === '127';
  }
  return parts.every((part) => {
    const value = Number(part);
    return Number.isInteger(value) && value >= 0 && value <= 255;
  });
}

function extractDirectNavigationHost(rawInput: string): string {
  const withoutScheme = String(rawInput || '').replace(/^https?:\/\//i, '');
  const authority = withoutScheme.split(/[/?#]/)[0] || '';
  if (!authority) {
    return '';
  }
  if (authority.startsWith('[')) {
    const endBracket = authority.indexOf(']');
    if (endBracket > 1) {
      return authority.slice(1, endBracket).toLowerCase();
    }
    return '';
  }
  if (authority.includes('::') && !authority.includes('.')) {
    return authority.toLowerCase();
  }
  return (authority.split(':')[0] || '').toLowerCase();
}

function isDevDirectNavigationHost(hostname: string): boolean {
  if (!hostname) {
    return false;
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return true;
  }
  if (hostname === 'host.docker.internal') {
    return true;
  }
  if (
    hostname.endsWith('.local') ||
    hostname.endsWith('.test') ||
    hostname.endsWith('.localdev') ||
    hostname.endsWith('.internal')
  ) {
    return true;
  }
  return hostname === '::1' || hostname === '0:0:0:0:0:0:0:1';
}

function getDirectNavigationProtocol(input: unknown): string {
  const value = String(input || '').trim();
  const match = value.match(/^([a-z][a-z0-9+.-]*):/i);
  if (!match) {
    return '';
  }
  const scheme = String(match[1] || '').toLowerCase();
  if (!scheme || scheme.includes('.')) {
    return '';
  }
  return `${scheme}:`;
}

function isExplicitDirectNavigationUrl(input: unknown): boolean {
  const value = String(input || '').trim();
  if (!value || /\s/.test(value)) {
    return false;
  }
  const protocol = getDirectNavigationProtocol(value);
  if (!protocol || value.length <= protocol.length) {
    return false;
  }
  if (value.slice(protocol.length).startsWith('//')) {
    return true;
  }
  return DIRECT_NAVIGATION_SINGLE_COLON_PROTOCOLS.has(protocol);
}

// A CJK input method types "baidu。com" for "baidu.com". Read the full-width
// stops in the host as dots, but only when that yields a plain ASCII domain,
// so a sentence ending in "。" still searches.
function normalizeFullWidthHostDots(input: string): string {
  if (!/[。．｡]/.test(input)) {
    return input;
  }
  const match = input.match(/^([^/?#\s]+)([/?#].*)?$/);
  if (!match) {
    return input;
  }
  const authority = match[1].replace(/[。．｡]/g, '.');
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?$/i.test(authority)) {
    return input;
  }
  return `${authority}${match[2] || ''}`;
}

// An IP address typed with spaces or doubled dots ("192 168 1 1").
function normalizeTypedAddress(raw: string): string {
  return raw.match(/^(\d{1,3})([.\s]\d{1,3}){0,3}(?::\d{1,5})?(?:[/?#].*)?$/)
    ? raw.replace(/\s+/g, '.').replace(/\.{2,}/g, '.')
    : raw;
}

// Whether input without a scheme names a host: a dotted name, a dev host or
// an address. A scheme other than http(s) is only allowed for those last two.
function looksLikeNavigableHost(normalizedInput: string, hostOnly: string): boolean {
  const isDevHost = isDevDirectNavigationHost(hostOnly);
  const isNumericLike = isNumericDirectNavigationHost(hostOnly);
  if (getDirectNavigationProtocol(normalizedInput) && !isDevHost && !isNumericLike) {
    return false;
  }
  return (normalizedInput.includes('.') && !normalizedInput.includes(' ')) || isDevHost || isNumericLike;
}

// An IPv6 address gets brackets, and a URL without a scheme gets https.
function withNavigationScheme(normalizedInput: string, hostOnly: string): string {
  const bracketed = hostOnly.includes(':') && !/^https?:\/\//i.test(normalizedInput) && !normalizedInput.startsWith('[')
    ? `[${normalizedInput}]`
    : normalizedInput;
  return bracketed.startsWith('http://') || bracketed.startsWith('https://') ? bracketed : `https://${bracketed}`;
}

function getDirectNavigationUrl(input: unknown): string {
  const trimmed = String(input || '').trim();
  if (!trimmed) {
    return '';
  }
  if (isExplicitDirectNavigationUrl(trimmed)) {
    return trimmed;
  }
  const localFileUrl = getLocalFileUrl(trimmed);
  if (localFileUrl) {
    return localFileUrl;
  }
  const normalizedInput = normalizeTypedAddress(normalizeFullWidthHostDots(trimmed));
  const hostOnly = extractDirectNavigationHost(normalizedInput);
  return looksLikeNavigableHost(normalizedInput, hostOnly) ? withNavigationScheme(normalizedInput, hostOnly) : '';
}

// Input that names a page or a local resource rather than words to search:
// any scheme URL (such as the prefilled current page), a host, an IP, or a
// file path. It can carry intranet hosts, tokens or local paths, so it never
// goes to a remote suggestion provider.
function isUrlLikeSearchQuery(input: unknown): boolean {
  const value = String(input || '').trim();
  if (!value) {
    return false;
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^(?:[a-z]:)?[\\/]/i.test(value)) {
    return true;
  }
  const protocol = getDirectNavigationProtocol(value);
  if (protocol && (DIRECT_NAVIGATION_SINGLE_COLON_PROTOCOLS.has(protocol) ||
      protocol === 'data:' || protocol === 'javascript:' || protocol === 'file:')) {
    return true;
  }
  return Boolean(getDirectNavigationUrl(value));
}

export {
  getDirectNavigationUrl,
  getSearchDirectNavigationTitle,
  getSearchDirectNavigationUrl,
  getSearchSiteConfig,
  getSearchSuggestionFamilyKey,
  isUrlLikeSearchQuery,
  normalizeHost,
  normalizeHostIdentity,
  readRouteHash,
  sanitizeDisplayText
};
