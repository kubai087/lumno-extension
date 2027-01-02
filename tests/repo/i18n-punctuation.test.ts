import { describe, expect, it } from 'vitest';
import { readLocaleMessages, type LocaleMessages } from './repository';

// Punctuation rules for UI copy:
// - Labels, titles, buttons, placeholders and aria labels never end with a period.
// - A line that already contains more than one sentence ends with a period
//   (or a colon / ellipsis when it leads into what follows).
// - The small text on the settings page is the exception: in Chinese it never
//   ends with a period. Tooltips, errors and confirmations keep theirs.
// - zh_CN and zh_TW agree on whether each line ends with a period.
// - Ellipses use "…", and English copy never uses full-width punctuation.

const LOCALES = ['zh_CN', 'zh_TW', 'en', 'ja'];
const FRAGMENT_KEY_PATTERN = /_(title|label|placeholder|aria|button)$/;
const SENTENCE_END_PATTERN = /[。.？?！!:：…]$/;
// Lead-ins that are completed by surrounding UI (links, buttons) rather than by the copy itself.
const SENTENCE_LEAD_IN_KEYS = new Set(['engagement_notice_text']);
// The small text on the settings page, by how its keys are named, and the few that are named otherwise.
const SETTINGS_TEXT_KEY_PATTERN = /^(settings_.*_desc|options_shortcut_sync_.*|webdav_.*_hint(_synced)?)(__firefox)?$/;
const SETTINGS_TEXT_KEYS = new Set([
  'blacklist_section_desc',
  'settings_help_center_desc_with_ask',
  'settings_language_machine_note',
  'settings_translation_help_download_hint'
]);
// Named like small text, but shown in a tooltip.
const SETTINGS_TOOLTIP_KEYS = new Set([
  'settings_favicon_enhanced_fetch_desc',
  'settings_newtab_liquid_glass_tint_desc',
  'settings_search_result_sources_order_desc',
  'settings_search_source_group_order_desc',
  'webdav_beta_hint',
  'webdav_credentials_hint'
]);

const messages: Record<string, LocaleMessages> = Object.fromEntries(LOCALES.map((locale) => [locale, readLocaleMessages(locale)]));

function lines(text: string | undefined): string[] {
  return String(text || '').split('\n').map((line) => line.trimEnd());
}

function endsWithPeriod(line: string): boolean {
  return /[。.]$/.test(line) && !/(\.\.\.|…)$/.test(line);
}

function hasInnerSentenceBreak(locale: string, line: string): boolean {
  if (/^\d+\.\s?/.test(line)) {
    return false;
  }
  const body = line.slice(0, -1);
  if (locale === 'en') {
    return /[.?!]\s+[A-Z“"]/.test(body.replace(/\b(e\.g|i\.e)\./g, ''));
  }
  return /[。？！]/.test(body);
}

function isChineseSettingsText(locale: string, key: string): boolean {
  return locale.startsWith('zh_') && !SETTINGS_TOOLTIP_KEYS.has(key) &&
    (SETTINGS_TEXT_KEYS.has(key) || SETTINGS_TEXT_KEY_PATTERN.test(key));
}

// Every line of copy a locale has for a key zh_CN has, with where it is.
function eachMessage(): Array<[string, string, string]> {
  return Object.keys(messages.zh_CN).flatMap((key) => LOCALES
    .filter((locale) => key in messages[locale])
    .map((locale): [string, string, string] => [locale, key, messages[locale][key]]));
}

describe('UI copy punctuation', () => {
  it('writes ellipses as "…"', () => {
    expect(eachMessage().filter(([, , text]) => /\.\.\.$/.test(text)).map(([locale, key]) => `${locale}.${key}`)).toEqual([]);
  });

  it('keeps full-width punctuation out of English copy', () => {
    expect(eachMessage().filter(([locale, , text]) => locale === 'en' && /[。，：；（）！？]/.test(text))
      .map(([locale, key, text]) => `${locale}.${key}: ${text}`)).toEqual([]);
  });

  it('ends no label, title, button, placeholder or aria label with a period', () => {
    expect(eachMessage().filter(([locale, key, text]) => FRAGMENT_KEY_PATTERN.test(key) && !text.includes('\n') &&
      !hasInnerSentenceBreak(locale, text) && endsWithPeriod(text))
      .map(([locale, key, text]) => `${locale}.${key}: ${text}`)).toEqual([]);
  });

  it('ends a line of several sentences with a period', () => {
    expect(eachMessage().flatMap(([locale, key, text]) => lines(text)
      .filter((line) => line && !SENTENCE_LEAD_IN_KEYS.has(key) && !isChineseSettingsText(locale, key) && hasInnerSentenceBreak(locale, line) &&
        !SENTENCE_END_PATTERN.test(line))
      .map((line) => `${locale}.${key}: ${line}`))).toEqual([]);
  });

  it('ends no small text on the settings page with a period in Chinese', () => {
    expect(eachMessage().filter(([locale, key, text]) => isChineseSettingsText(locale, key) && endsWithPeriod(text))
      .map(([locale, key, text]) => `${locale}.${key}: ${text}`)).toEqual([]);
  });

  it('agrees between zh_CN and zh_TW on every trailing period', () => {
    const disagreements = Object.keys(messages.zh_CN).flatMap((key) => {
      const zhCN = lines(messages.zh_CN[key]);
      const zhTW = lines(messages.zh_TW[key]);
      if (zhCN.length !== zhTW.length) {
        return [];
      }
      return zhCN.flatMap((line, index) => (endsWithPeriod(line) !== endsWithPeriod(zhTW[index])
        ? [`${key}: ${line} vs ${zhTW[index]}`]
        : []));
    });
    expect(disagreements).toEqual([]);
  });
});
