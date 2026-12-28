// Keeps an empty-state illustration (empty-state-art.ts) in the theme of the
// place it is put in.
import { ensureEmptyStateArtStyles, isDocumentNode, type EmptyStateArtTheme } from './empty-state-art';

// The theme an illustration should take where it is placed, from the nearest
// of: a New Tab glass panel inked for a dark wallpaper, New Tab text laid
// straight on a wallpaper (its sampled ink: dark ink means a light backdrop),
// or a page's data-theme (New Tab, Options, the overlay). Else the system's.
export function resolveEmptyStateArtTheme(element: Element | null | undefined): EmptyStateArtTheme {
  if (!element) {
    return 'auto';
  }
  const doc = element.ownerDocument;
  const wallpaperActive = Boolean(doc && doc.body && doc.body.getAttribute('data-wallpaper-active') === 'true');
  const scope = element.closest(wallpaperActive
    ? '[data-glass-ink-theme], [data-wallpaper-ink], [data-theme]'
    : '[data-glass-ink-theme], [data-theme]');
  if (!scope) {
    return 'auto';
  }
  if (scope.getAttribute('data-glass-ink-theme') === 'dark') {
    return 'dark';
  }
  const ink = wallpaperActive ? scope.getAttribute('data-wallpaper-ink') : null;
  if (ink === 'dark' || ink === 'light') {
    return ink === 'dark' ? 'light' : 'dark';
  }
  const theme = scope.getAttribute('data-theme');
  return theme === 'dark' || theme === 'light' ? theme : 'auto';
}

const THEME_ATTRIBUTES = ['data-theme', 'data-glass-ink-theme', 'data-wallpaper-ink', 'data-wallpaper-active'];

// Follows the illustration placed in `container`, as followEmptyStateArtTheme.
export function followEmptyStateArtIn(container: Element | null | undefined): () => void {
  return followEmptyStateArtTheme(container ? container.querySelector('svg') : null);
}

// Keeps a placed illustration's theme in step with where it sits (a theme
// switch, a new wallpaper sampled to another ink), and makes sure its root
// has the shared stylesheet. Returns a stop function.
export function followEmptyStateArtTheme(svg: Element | null | undefined): () => void {
  if (!svg) {
    return () => {};
  }
  const art = svg;
  ensureEmptyStateArtStyles(art);
  const view = art.ownerDocument.defaultView;
  // Writes only a change: the svg's own data-theme is among the attributes
  // watched, and rewriting the same value would notify again, forever.
  const update = (): void => {
    const theme = resolveEmptyStateArtTheme(art.parentElement || art);
    if (art.getAttribute('data-theme') !== theme) {
      art.setAttribute('data-theme', theme);
    }
  };
  if (!view || typeof view.MutationObserver !== 'function') {
    update();
    return () => {};
  }
  update();
  const observer = new view.MutationObserver(update);
  const root = art.getRootNode();
  observer.observe(isDocumentNode(root) ? root.documentElement : root, {
    subtree: true,
    attributes: true,
    attributeFilter: THEME_ATTRIBUTES
  });
  return () => observer.disconnect();
}
