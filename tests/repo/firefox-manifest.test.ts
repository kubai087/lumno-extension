// scripts/build/firefox-manifest.js, which makes the Firefox package's
// manifest from the Chrome one.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import manifest from '../../manifest.json';

interface FirefoxManifest {
  permissions: string[];
  background: { scripts: string[] };
  web_accessible_resources: Array<{ resources: string[] }>;
  sidebar_action?: { default_panel: string; open_at_install: boolean };
}

type ToFirefoxManifest = (chromeManifest: unknown, options: { lazyBackgroundDeps: string[]; importShim: string }) => FirefoxManifest;

function isConverter(value: unknown): value is ToFirefoxManifest {
  return typeof value === 'function';
}

const script: unknown = createRequire(import.meta.url)('../../scripts/build/firefox-manifest.js');
const convert = typeof script === 'object' && script !== null && 'toFirefoxManifest' in script &&
  isConverter(script.toFirefoxManifest) ? script.toFirefoxManifest : null;

function toFirefox(lazyBackgroundDeps: string[]): FirefoxManifest {
  if (!convert) {
    throw new Error('scripts/build/firefox-manifest.js exports no toFirefoxManifest.');
  }
  return convert(manifest, { lazyBackgroundDeps, importShim: 'build/firefox-import-shim.js' });
}

describe('the Firefox manifest', () => {
  // Firefox lets an extension set the web's colour scheme through
  // browserSettings, which it asks for at install; Chromium has no such API.
  it('asks for browserSettings, which the Chromium package does not', () => {
    expect(manifest.permissions).not.toContain('browserSettings');
    expect(toFirefox([]).permissions).toContain('browserSettings');
  });

  // Chrome's side panel is Firefox's sidebar, closed until the person opens it.
  it('shows the read later list in the sidebar', () => {
    const firefox = toFirefox([]);
    expect(firefox.sidebar_action).toMatchObject({ default_panel: manifest.side_panel.default_path, open_at_install: false });
    expect(firefox).not.toHaveProperty('side_panel');
    expect(firefox.permissions).not.toContain('sidePanel');
  });

  // Firefox warns about the key; its extension hosts are random already.
  it('lists the same web-accessible files without use_dynamic_url', () => {
    const entries = toFirefox([]).web_accessible_resources;
    expect(entries.map((entry) => entry.resources)).toEqual(manifest.web_accessible_resources.map((entry) => entry.resources));
    entries.forEach((entry) => expect(entry).not.toHaveProperty('use_dynamic_url'));
  });

  // Firefox event pages have no importScripts: the shim, then the scripts the
  // service worker imports on first use, run before the background bundle.
  it('runs the import shim and the lazily loaded scripts before the background bundle', () => {
    expect(toFirefox(['build/pinyin-data.js']).background.scripts)
      .toEqual(['build/firefox-import-shim.js', 'build/pinyin-data.js', manifest.background.service_worker]);
  });
});
