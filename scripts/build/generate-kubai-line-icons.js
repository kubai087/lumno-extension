'use strict';

// Writes assets/kubai-icons/line.css: the Kubai Icons line style drawn in
// place of the Remix Icon glyphs it has a counterpart for. The rules apply
// under [data-lumno-icons="kubai-line"] (on a page's root, or on the
// overlay's host for its shadow root), the default style. The Remix font
// keeps drawing every icon this table leaves out (brand marks and
// shapes the line set has no equal for).
//   node scripts/build/generate-kubai-line-icons.js
// Each icon becomes a mask over the glyph box, painted in currentColor, so
// the existing sizes and colours apply unchanged.
//
// Also writes assets/kubai-icons/overlay.css and the SVG files in
// assets/kubai-icons/line/ it draws from: the same rules for the search
// overlay. A web page whose Content Security Policy leaves data: out of
// img-src blocks the data URLs of line.css in the overlay too, but not files
// of the extension. The extension's own pages keep the data URLs, which need
// no further request.
//
// Also writes src/shared/ui/kubai-line-motion-icons.generated.ts: the icons
// that move on hover (the settings tabs and some New Tab buttons), as SVG data with the layers the
// Kubai motion animates, beside the icon modules that carry the motion.

const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..');
const outputPath = path.join(repoRoot, 'assets/kubai-icons/line.css');
const overlayOutputPath = path.join(repoRoot, 'assets/kubai-icons/overlay.css');
const iconFilesDirectory = path.join(repoRoot, 'assets/kubai-icons/line');
const motionOutputPath = path.join(repoRoot, 'src/shared/ui/kubai-line-motion-icons.generated.ts');

// The page attribute that switches the icons, and its value.
const ICON_STYLE_ATTRIBUTE = 'data-lumno-icons';
const KUBAI_LINE_STYLE = 'kubai-line';

// The stroke width every icon shows on the 24-unit grid once scaled, the
// Remix line weight.
const STROKE_WIDTH = 2;

// Remix class → Kubai line icon. The Remix glyphs listed in SOLID_ICONS
// mark a state (pinned, active) and take the line icon's solid variant;
// every other icon, including the settings tabs' solid Remix glyphs, is
// drawn as a line.
const KUBAI_LINE_ICONS = {
  'ri-add-large-line': 'plus',
  'ri-add-line': 'plus',
  'ri-apps-2-add-line': 'blocks',
  'ri-arrow-down-s-line': 'chevron-down',
  'ri-arrow-go-back-line': 'undo',
  'ri-arrow-left-s-line': 'chevron-left',
  'ri-arrow-right-line': 'arrow-right',
  'ri-arrow-right-s-line': 'chevron-right',
  'ri-arrow-up-s-line': 'chevron-up',
  'ri-asterisk': 'asterisk',
  'ri-book-open-line': 'book-open',
  'ri-book-shelf-line': 'library',
  'ri-bookmark-3-line': 'bookmark',
  'ri-bookmark-line': 'bookmark',
  'ri-brush-2-line': 'brush',
  'ri-chat-smile-2-line': 'message-circle',
  'ri-check-line': 'check',
  'ri-checkbox-circle-line': 'circle-check',
  'ri-close-line': 'x',
  'ri-cloud-line': 'cloud',
  'ri-command-fill': 'command',
  'ri-compass-3-line': 'navigation',
  'ri-contrast-2-line': 'contrast',
  'ri-delete-bin-4-line': 'trash',
  'ri-delete-bin-6-line': 'trash',
  'ri-download-2-line': 'download',
  'ri-download-line': 'download',
  'ri-draggable': 'grip-vertical',
  'ri-dropper-line': 'pipette',
  'ri-edit-line': 'pencil',
  'ri-error-warning-line': 'circle-alert',
  'ri-external-link-line': 'external-link',
  'ri-eye-line': 'eye',
  'ri-eye-off-line': 'eye-off',
  'ri-feedback-line': 'message-square-text',
  'ri-file-copy-line': 'copy',
  'ri-file-excel-2-line': 'file-spreadsheet',
  'ri-file-line': 'file',
  'ri-file-text-line': 'file-text',
  'ri-focus-3-line': 'target',
  'ri-forbid-2-fill': 'ban',
  'ri-global-line': 'globe',
  'ri-history-line': 'history',
  'ri-information-line': 'info',
  'ri-keyboard-box-line': 'keyboard',
  'ri-link': 'link',
  'ri-link-m': 'link',
  'ri-lock-line': 'lock',
  'ri-magic-line': 'wand-sparkles',
  'ri-message-3-line': 'message-square',
  'ri-moon-clear-fill': 'moon-star',
  'ri-more-fill': 'more-horizontal',
  'ri-more-line': 'more-horizontal',
  'ri-palette-line': 'palette',
  'ri-picture-in-picture-2-line': 'picture-in-picture',
  'ri-pushpin-2-fill': 'pin',
  'ri-pushpin-2-line': 'pin',
  'ri-pushpin-fill': 'pin',
  'ri-pushpin-line': 'pin',
  'ri-puzzle-line': 'puzzle',
  'ri-qr-code-line': 'qr-code',
  'ri-question-line': 'circle-help',
  'ri-radar-fill': 'radar',
  'ri-radar-line': 'radar',
  'ri-refresh-line': 'rotate-cw',
  'ri-reset-left-line': 'rotate-ccw',
  'ri-scissors-cut-line': 'scissors',
  'ri-screenshot-2-line': 'scan',
  'ri-search-ai-line': 'sparkles',
  'ri-search-line': 'search',
  'ri-settings-3-line': 'settings-hexagon',
  'ri-settings-line': 'settings-hexagon',
  'ri-shield-check-line': 'shield-check',
  'ri-shuffle-line': 'shuffle',
  'ri-sparkling-2-line': 'sparkles',
  'ri-stack-line': 'layers',
  'ri-star-line': 'star',
  'ri-subtract-line': 'minus',
  'ri-t-shirt-2-line': 'shirt',
  'ri-test-tube-fill': 'test-tube',
  'ri-time-line': 'clock',
  'ri-translate-2': 'languages',
  'ri-unpin-line': 'pin-off',
  'ri-upload-line': 'upload',
  'ri-user-3-line': 'user',
  'ri-vip-diamond-line': 'gem',
  'ri-window-2-line': 'app-window',
  'ri-window-line': 'app-window'
};

const SOLID_ICONS = new Set([
  'ri-pushpin-2-fill',
  'ri-pushpin-fill',
  'ri-radar-fill'
]);

// How far each icon is drawn below full size so its ink covers about as
// much of the box as the Remix glyph it replaces; icons left out keep their
// full size. Line icons match the glyph's extent; the dot icons, which have
// no stroke, match its ink area. The small plus is drawn larger than its
// glyph, whose square ends make it look bigger than round ones do. A scaled
// icon's stroke grows by the same factor, so every icon shows STROKE_WIDTH.
const OPTICAL_SCALE = {
  'ri-add-large-line': 0.92,
  'ri-add-line': 0.8,
  'ri-apps-2-add-line': 0.96,
  'ri-arrow-down-s-line': 0.71,
  'ri-arrow-go-back-line': 0.95,
  'ri-arrow-left-s-line': 0.72,
  'ri-arrow-right-line': 0.81,
  'ri-arrow-right-s-line': 0.72,
  'ri-arrow-up-s-line': 0.71,
  'ri-asterisk': 0.91,
  'ri-book-open-line': 0.92,
  'ri-book-shelf-line': 0.92,
  'ri-bookmark-3-line': 0.95,
  'ri-bookmark-line': 0.95,
  'ri-brush-2-line': 0.91,
  'ri-chat-smile-2-line': 0.92,
  'ri-check-line': 0.85,
  'ri-checkbox-circle-line': 0.92,
  'ri-close-line': 0.72,
  'ri-command-fill': 0.91,
  'ri-compass-3-line': 0.94,
  'ri-contrast-2-line': 0.92,
  'ri-delete-bin-4-line': 0.92,
  'ri-delete-bin-6-line': 0.92,
  'ri-download-line': 0.96,
  'ri-draggable': 0.75,
  'ri-dropper-line': 0.95,
  'ri-edit-line': 0.93,
  'ri-error-warning-line': 0.92,
  'ri-external-link-line': 0.91,
  'ri-feedback-line': 0.92,
  'ri-file-line': 0.91,
  'ri-file-text-line': 0.91,
  'ri-forbid-2-fill': 0.92,
  'ri-global-line': 0.92,
  'ri-information-line': 0.92,
  'ri-keyboard-box-line': 0.92,
  'ri-link': 0.9,
  'ri-link-m': 0.81,
  'ri-lock-line': 0.91,
  'ri-magic-line': 0.9,
  'ri-message-3-line': 0.92,
  'ri-more-line': 0.77,
  'ri-palette-line': 0.92,
  'ri-picture-in-picture-2-line': 0.92,
  'ri-pushpin-2-fill': 0.91,
  'ri-pushpin-2-line': 0.91,
  'ri-pushpin-fill': 0.87,
  'ri-pushpin-line': 0.87,
  'ri-qr-code-line': 0.91,
  'ri-question-line': 0.92,
  'ri-radar-fill': 0.93,
  'ri-radar-line': 0.93,
  'ri-screenshot-2-line': 0.91,
  'ri-settings-3-line': 0.91,
  'ri-subtract-line': 0.65,
  'ri-test-tube-fill': 0.91,
  'ri-time-line': 0.92,
  'ri-translate-2': 0.95,
  'ri-unpin-line': 0.87,
  'ri-upload-line': 0.96,
  'ri-window-2-line': 0.92,
  'ri-window-line': 0.92
};

// The icons that move on hover, drawn as SVG elements instead of masks.
const MOTION_ICONS = [
  'ri-command-fill',
  'ri-user-3-line',
  'ri-moon-clear-fill',
  'ri-search-line',
  'ri-forbid-2-fill',
  'ri-test-tube-fill',
  'ri-message-3-line',
  'ri-t-shirt-2-line',
  'ri-settings-line',
  'ri-brush-2-line',
  'ri-add-line',
  'ri-shuffle-line'
];

const LINE_STROKE_MAX = 3;

// How one icon is drawn: its viewBox (shrunk around the centre by its
// scale), its stroke and its variant.
function getIconLook(remixClass) {
  const scale = OPTICAL_SCALE[remixClass] || 1;
  const inset = round(12 - 12 / scale);
  return {
    viewBox: `${inset} ${inset} ${round(24 / scale)} ${round(24 / scale)}`,
    strokeWidth: Math.min(LINE_STROKE_MAX, round(STROKE_WIDTH / scale)),
    variant: SOLID_ICONS.has(remixClass) ? 'fill' : 'outline'
  };
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

// An SVG as a CSS url(): quotes become single quotes and only the
// characters a data URL cannot carry are escaped.
function toDataUrl(svg) {
  const encoded = svg
    .replace(/"/g, '\'')
    .replace(/\s+/g, ' ')
    .replace(/[\r\n%#()<>?[\\\]^`{|}]/g, encodeURIComponent);
  return `url("data:image/svg+xml,${encoded}")`;
}

function readPackageVersion() {
  return JSON.parse(fs.readFileSync(require.resolve('kubai-icons/package.json'), 'utf8')).version;
}

async function loadLineIcon(remixClass) {
  const { default: icon } = await import(`kubai-icons/line/icons/${KUBAI_LINE_ICONS[remixClass]}`);
  return icon;
}

// Each icon's SVG, by the Remix class it replaces.
async function renderKubaiLineSvgs() {
  const { lineStill } = await import('kubai-icons');
  const svgs = new Map();
  for (const remixClass of Object.keys(KUBAI_LINE_ICONS)) {
    const icon = await loadLineIcon(remixClass);
    const look = getIconLook(remixClass);
    svgs.set(remixClass, lineStill(icon.line, { s: look.strokeWidth, variant: look.variant, color: '#000', id: `k-${icon.name}` })
      .replace('viewBox="0 0 24 24"', `viewBox="${look.viewBox}"`));
  }
  return svgs;
}

function getIconFileName(remixClass) {
  return `${remixClass.replace(/^ri-/, '')}.svg`;
}

// The stylesheet, with each icon's CSS image from toImage(remixClass, svg).
async function renderIconCss(toImage) {
  const attribute = `[${ICON_STYLE_ATTRIBUTE}="${KUBAI_LINE_STYLE}"]`;
  const scoped = (selector) => `${attribute} ${selector}, :host(${attribute}) ${selector}`;
  const classes = Object.keys(KUBAI_LINE_ICONS);
  const iconRules = Array.from(await renderKubaiLineSvgs(), ([remixClass, svg]) => (
    `${scoped(`.${remixClass}`)} { --lumno-kubai-line: ${toImage(remixClass, svg)}; }`
  ));
  return [
    `/* Generated by scripts/build/generate-kubai-line-icons.js from kubai-icons ${readPackageVersion()} (MIT, https://icons.kubai.design/). */`,
    `${scoped(`:is(${classes.map((name) => `.${name}`).join(', ')})::before`)} {`,
    '  content: "";',
    '  display: inline-block;',
    '  width: 1em;',
    '  height: 1em;',
    '  vertical-align: -0.125em;',
    '  background-color: currentColor;',
    '  -webkit-mask: var(--lumno-kubai-line) center / contain no-repeat;',
    '  mask: var(--lumno-kubai-line) center / contain no-repeat;',
    '}',
    ...iconRules,
    ''
  ].join('\n');
}

function renderKubaiLineCss() {
  return renderIconCss((_remixClass, svg) => toDataUrl(svg));
}

function renderKubaiLineOverlayCss() {
  return renderIconCss((remixClass) => `url("line/${getIconFileName(remixClass)}")`);
}

// The files overlay.css draws from, by file name.
async function renderKubaiLineFiles() {
  return new Map(Array.from(await renderKubaiLineSvgs(), ([remixClass, svg]) => [getIconFileName(remixClass), `${svg}\n`]));
}

// Reads the line style's markup, which is flat SVG with double-quoted
// attributes, into [tag, attributes, children] nodes.
function parseSvgMarkup(markup) {
  const root = ['root', {}, []];
  const stack = [root];
  const tagPattern = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"]*")*)\s*(\/?)>/g;
  let match;
  let consumed = 0;
  while ((match = tagPattern.exec(markup))) {
    if (markup.slice(consumed, match.index).trim()) {
      throw new Error(`Unexpected text in line markup near ${match.index}`);
    }
    consumed = tagPattern.lastIndex;
    const [, closing, tag, attributeText, selfClosing] = match;
    if (closing) {
      const done = stack.pop();
      if (done[0] !== tag) throw new Error(`Mismatched </${tag}> in line markup`);
      continue;
    }
    const attributes = {};
    for (const [, name, value] of attributeText.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) {
      attributes[name] = value;
    }
    const node = [tag, attributes, []];
    stack[stack.length - 1][2].push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length !== 1 || markup.slice(consumed).trim()) {
    throw new Error('Unbalanced line markup');
  }
  return root[2];
}

// A node as TypeScript source, children left out when there are none.
function formatNode([tag, attributes, children], indent) {
  const attributeText = `{ ${Object.entries(attributes).map(([name, value]) => `${/^[a-zA-Z]+$/.test(name) ? name : `'${name}'`}: '${value}'`).join(', ')} }`;
  if (!children.length) return `${indent}['${tag}', ${attributeText}]`;
  return `${indent}['${tag}', ${attributeText}, [\n${children.map((child) => formatNode(child, `${indent}  `)).join(',\n')}\n${indent}]]`;
}

function toIdentifier(name) {
  return name.replace(/-([a-z0-9])/g, (_match, letter) => letter.toUpperCase()).replace(/^[a-z]/, (letter) => letter.toUpperCase());
}

async function renderKubaiLineMotionModule() {
  const { lineIconMarkup } = await import('kubai-icons/runtime');
  const imports = [];
  const entries = [];
  for (const remixClass of MOTION_ICONS) {
    const icon = await loadLineIcon(remixClass);
    const look = getIconLook(remixClass);
    const markup = lineIconMarkup(icon, { strokeWidth: look.strokeWidth, variant: look.variant })
      .replace(/__K__/g, `lumno-kubai-${icon.name}`);
    const svg = ['svg', {
      viewBox: look.viewBox,
      width: '1em',
      height: '1em',
      fill: 'none',
      overflow: 'visible',
      class: `kubai-icon kubai-line kubai-icon-${icon.name}`,
      'aria-hidden': 'true'
    }, parseSvgMarkup(markup)];
    const identifier = toIdentifier(icon.name);
    imports.push(`import ${identifier} from 'kubai-icons/line/icons/${icon.name}';`);
    entries.push(`  '${remixClass}': {\n    icon: ${identifier},\n    variant: '${look.variant}',\n    node:\n${formatNode(svg, '      ')}\n  }`);
  }
  return [
    `// Generated by scripts/build/generate-kubai-line-icons.js from kubai-icons ${readPackageVersion()}. Do not edit.`,
    '// The Kubai line icons that move on hover, by the Remix glyph each replaces:',
    '// the drawing, with the layers the motion animates, and the icon module that',
    '// carries the motion.',
    ...imports,
    "import type { KubaiLineMotionIcon } from './kubai-line-motion-icon';",
    '',
    'export const KUBAI_LINE_MOTION_ICONS = {',
    entries.join(',\n'),
    '} as const satisfies Record<string, KubaiLineMotionIcon>;',
    ''
  ].join('\n');
}

module.exports = {
  ICON_STYLE_ATTRIBUTE,
  KUBAI_LINE_ICONS,
  KUBAI_LINE_STYLE,
  MOTION_ICONS,
  iconFilesDirectory,
  motionOutputPath,
  outputPath,
  overlayOutputPath,
  renderKubaiLineCss,
  renderKubaiLineFiles,
  renderKubaiLineOverlayCss,
  renderKubaiLineMotionModule
};

if (require.main === module) {
  Promise.all([
    renderKubaiLineCss(),
    renderKubaiLineOverlayCss(),
    renderKubaiLineFiles(),
    renderKubaiLineMotionModule()
  ]).then(([css, overlayCss, files, motionModule]) => {
    // Emptied first, so an icon taken out of the table leaves no file behind.
    fs.rmSync(iconFilesDirectory, { recursive: true, force: true });
    fs.mkdirSync(iconFilesDirectory, { recursive: true });
    fs.writeFileSync(outputPath, css);
    fs.writeFileSync(overlayOutputPath, overlayCss);
    files.forEach((svg, name) => fs.writeFileSync(path.join(iconFilesDirectory, name), svg));
    fs.writeFileSync(motionOutputPath, motionModule);
    console.log(`Wrote ${path.relative(repoRoot, outputPath)} (${files.size} icons, ${css.length} bytes).`);
    console.log(`Wrote ${path.relative(repoRoot, overlayOutputPath)} (${overlayCss.length} bytes) and its ${files.size} SVG files.`);
    console.log(`Wrote ${path.relative(repoRoot, motionOutputPath)} (${MOTION_ICONS.length} icons).`);
  });
}
