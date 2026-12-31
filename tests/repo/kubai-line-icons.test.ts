import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { ICON_STYLE_ATTRIBUTE, ICON_STYLES } from '../../src/domain/settings/appearance';
import { REMIX_ICON_NAMES } from '../../src/shared/ui/remix-icon';
import { readRepoJson, readRepoText, recordField, repoPath } from './repository';

// The stylesheets in assets/kubai-icons, the SVG files the overlay's one draws
// from and the moving icons' module are written by a script from the
// kubai-icons package. A stale file, a Remix name the extension no longer
// draws or an attribute the pages no longer set would leave icons in the
// wrong style.

interface KubaiLineGenerator {
  ICON_STYLE_ATTRIBUTE: string;
  KUBAI_LINE_ICONS: Record<string, string>;
  KUBAI_LINE_STYLE: string;
  MOTION_ICONS: string[];
  renderKubaiLineCss(): Promise<string>;
  renderKubaiLineFiles(): Promise<Map<string, string>>;
  renderKubaiLineOverlayCss(): Promise<string>;
  renderKubaiLineMotionModule(): Promise<string>;
}

const require = createRequire(import.meta.url);
const generator: KubaiLineGenerator = require(repoPath('scripts/build/generate-kubai-line-icons.js'));

describe('Kubai line icons', () => {
  it('matches what the generator writes from the installed package', async () => {
    expect(readRepoText('assets/kubai-icons/line.css')).toBe(await generator.renderKubaiLineCss());
    expect(readRepoText('assets/kubai-icons/overlay.css')).toBe(await generator.renderKubaiLineOverlayCss());
  });

  it('keeps exactly the SVG files the overlay stylesheet draws from', async () => {
    const files = await generator.renderKubaiLineFiles();
    expect(readdirSync(repoPath('assets/kubai-icons/line')).sort()).toEqual(Array.from(files.keys()).sort());
    files.forEach((svg, name) => {
      expect(readRepoText(`assets/kubai-icons/line/${name}`), name).toBe(svg);
      expect(readRepoText('assets/kubai-icons/overlay.css')).toContain(`url("line/${name}")`);
    });
  });

  it('writes the moving icons the generator draws from the installed package', async () => {
    expect(readRepoText('src/shared/ui/kubai-line-motion-icons.generated.ts')).toBe(await generator.renderKubaiLineMotionModule());
  });

  it('replaces only Remix glyphs the extension draws', () => {
    const remixNames: readonly string[] = REMIX_ICON_NAMES;
    expect(Object.keys(generator.KUBAI_LINE_ICONS).filter((name) => !remixNames.includes(name))).toEqual([]);
    expect(generator.MOTION_ICONS.filter((name) => !(name in generator.KUBAI_LINE_ICONS))).toEqual([]);
  });

  it('applies under the attribute and value the icon style setting sets', () => {
    expect(generator.ICON_STYLE_ATTRIBUTE).toBe(ICON_STYLE_ATTRIBUTE);
    expect(ICON_STYLES).toContain(generator.KUBAI_LINE_STYLE);
  });

  it('is loaded wherever the Remix icon stylesheet is', () => {
    ['newtab.html', 'src/options/options.html', 'src/popup/popup.html', 'src/onboarding/onboarding.html'].forEach((page) => {
      expect(readRepoText(page), page).toContain('assets/kubai-icons/line.css');
    });
    expect(readRepoText('src/overlay/style-urls.ts')).toContain('assets/kubai-icons/overlay.css');
  });

  // A web page's CSP can leave data: out of img-src, which blocks such images
  // in the overlay on it; files of the extension still load.
  it('leaves no data: image in the stylesheets the overlay loads on web pages', () => {
    const stylesheets = Array.from(readRepoText('src/overlay/style-urls.ts').matchAll(/'([^']+\.css)'/g), ([, file]) => file);
    expect(stylesheets).toContain('src/shared/search/search-input.css');
    stylesheets.forEach((file) => expect(readRepoText(file), file).not.toMatch(/url\(\s*["']?data:image/));
  });

  it('pins the package version the stylesheet names', () => {
    const version = recordField(readRepoJson('package.json'), 'dependencies')['kubai-icons'];
    expect(readRepoText('assets/kubai-icons/line.css')).toContain(`kubai-icons ${String(version)} `);
  });
});
