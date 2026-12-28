import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import manifest from '../../manifest.json';
import { isRecord } from './repository';

// The path matching scripts/check/check-manifest-resources.js checks the
// manifest's resources with.
interface ManifestResourceCheck {
  normalizeManifestResourcePath(path: string): string;
  manifestResourcePatternMatchesPath(pattern: string, path: string): boolean;
}

function isManifestResourceCheck(value: unknown): value is ManifestResourceCheck {
  return isRecord(value) && typeof value.normalizeManifestResourcePath === 'function' &&
    typeof value.manifestResourcePatternMatchesPath === 'function';
}

const exported: unknown = createRequire(import.meta.url)('../../scripts/check/check-manifest-resources.js');
if (!isManifestResourceCheck(exported)) {
  throw new Error('scripts/check/check-manifest-resources.js exports no path matchers');
}
const check = exported;

describe('manifest resource paths', () => {
  it('normalizes Windows paths to the manifest form', () => {
    expect(check.normalizeManifestResourcePath('assets\\images\\site-search\\tile-gg.png')).toBe('assets/images/site-search/tile-gg.png');
  });

  it('matches a wildcard resource against a Windows path by extension', () => {
    expect(check.manifestResourcePatternMatchesPath('assets/images/site-search/*.png', 'assets\\images\\site-search\\tile-gg.png')).toBe(true);
    expect(check.manifestResourcePatternMatchesPath('assets/images/site-search/*.svg', 'assets\\images\\site-search\\tile-gg.png')).toBe(false);
  });
});

// Sites look for installed extensions by requesting an image at a known
// extension id (#173). use_dynamic_url takes the images off that address.
// Scripts, stylesheets and fonts stay on it: Chrome does not load what a
// file on a dynamic URL imports, nor such a script on an extension page.
describe('web-accessible files a site could look for', () => {
  const isDynamic = (entry: object) => 'use_dynamic_url' in entry && entry.use_dynamic_url === true;
  const resources = (dynamic: boolean) => manifest.web_accessible_resources
    .filter((entry) => isDynamic(entry) === dynamic)
    .flatMap((entry) => entry.resources);

  it('serves every image under assets/images/ from a dynamic URL only', () => {
    expect(resources(true)).toContain('assets/images/lumno.png');
    expect(resources(false).filter((resource) => resource.startsWith('assets/images/'))).toEqual([]);
  });

  it('serves only images from a dynamic URL', () => {
    expect(resources(true).filter((resource) => !/\.(?:png|svg)$/.test(resource))).toEqual([]);
  });
});
