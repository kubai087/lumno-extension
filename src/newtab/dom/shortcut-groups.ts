// The shortcut groups' elements in the grid: their headers, the header a
// press can drag (not its menu button or title field), a dragged header's
// ghost and the line showing where it lands, and the placeholder that keeps
// a lifted tile's slot.
import { isElementNode, isHtmlElement } from '../../shared/dom-guards';
import { queryHtmlElement, queryHtmlElements, queryHtmlTags } from '../../shared/dom-lookup';
import { prefersReducedMotion } from '../cross-surface-drag';

// As long as the bookmarks' insertion line takes.
const DROP_LINE_GROW_MS = 140;

function getShortcutGroupHeaders(grid: HTMLElement): HTMLElement[] {
  return queryHtmlElements(grid, '.x-nt-shortcut-group-header');
}

function getShortcutGroupHeader(grid: HTMLElement, groupId: string | undefined): HTMLElement | null {
  return groupId ? queryHtmlElement(grid, `.x-nt-shortcut-group-header[data-shortcut-group-id="${groupId}"]`) : null;
}

function getDraggableShortcutGroupHeader(target: EventTarget | null): HTMLElement | null {
  if (!isElementNode(target) || target.closest('.x-nt-shortcut-group-more, .x-nt-shortcut-group-input')) {
    return null;
  }
  const header = target.closest('.x-nt-shortcut-group-header');
  return isHtmlElement(header) ? header : null;
}

// Marks a group's title, tiles and empty slot while the group is dragged.
function setShortcutGroupDragging(grid: HTMLElement, groupId: string, dragging: boolean): void {
  queryHtmlElements(grid, '[data-shortcut-group-id]')
    .filter((element) => element.dataset.shortcutGroupId === groupId)
    .forEach((element) => {
      if (dragging) element.setAttribute('data-shortcut-group-dragging', 'true');
      else element.removeAttribute('data-shortcut-group-dragging');
    });
}

// Wakes the title of the group whose bare space the pointer is on, as
// pointing at the title itself does; null lets it go.
function wakeShortcutGroupHeader(grid: HTMLElement, awake: HTMLElement | null): void {
  getShortcutGroupHeaders(grid).forEach((header) => {
    if (header === awake) header.setAttribute('data-shortcut-group-awake', 'true');
    else header.removeAttribute('data-shortcut-group-awake');
  });
  if (awake) grid.setAttribute('data-shortcut-group-handle', 'true');
  else grid.removeAttribute('data-shortcut-group-handle');
}

// A copy of the header without its menu button, placed where the header is.
// A group without a title shows `untitledName` instead of its placeholder.
function createShortcutGroupGhost(header: HTMLElement, untitledName: string): HTMLElement | null {
  const rect = header.getBoundingClientRect();
  const ghost = header.cloneNode(true);
  if (!isHtmlElement(ghost)) {
    return null;
  }
  ghost.querySelectorAll('button.x-nt-shortcut-group-more').forEach((button) => button.remove());
  const placeholder = queryHtmlElement(ghost, '.x-nt-shortcut-group-title--placeholder');
  if (placeholder) {
    const name = document.createElement('span');
    name.className = 'x-nt-shortcut-group-title';
    name.textContent = untitledName;
    placeholder.replaceWith(name);
  }
  ghost.classList.add('x-nt-shortcut-group-ghost');
  ghost.removeAttribute('data-shortcut-group-id');
  ['data-shortcut-group-dragging', 'data-shortcut-group-awake', 'data-shortcut-group-untitled'].forEach((name) => ghost.removeAttribute(name));
  // It brings its own background, so its text no longer follows the wallpaper.
  ['data-wallpaper-ink', 'data-wallpaper-icon-bg', 'data-wallpaper-overlay-cover', 'style'].forEach((name) => ghost.removeAttribute(name));
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  return ghost;
}

interface ShortcutGroupDropSpot {
  // The dragged group's place among the other groups.
  index: number;
  line: { left: number; top: number; width: number; height: number };
}

// The line lies on the wallpaper like the dragged title and takes its ink.
function createShortcutGroupDropLine(doc: Document, header: HTMLElement): HTMLElement {
  const line = doc.createElement('div');
  const ink = header.getAttribute('data-wallpaper-ink');
  if (ink) line.setAttribute('data-wallpaper-ink', ink);
  line.className = 'x-nt-shortcut-group-drop-line';
  line.setAttribute('aria-hidden', 'true');
  return line;
}

// Puts the line at its place, growing out from its middle when that is a new
// one. A scrolling area keeps it inside: an upright line is cut off at the
// area's edges, a level one stops at them.
function showShortcutGroupDropLine(
  line: HTMLElement,
  { index, line: box }: ShortcutGroupDropSpot,
  area: { top: number; bottom: number } | null
): void {
  const upright = box.height > box.width;
  let { top, height } = box;
  if (area && upright) {
    top = Math.max(area.top, box.top);
    height = Math.max(0, Math.min(area.bottom, box.top + box.height) - top);
  } else if (area) {
    top = Math.max(area.top + 1, Math.min(area.bottom - 1 - height, top));
  }
  // Scrolling moves the line without making it a new one.
  const place = `${index} ${upright} ${Math.round(box.left)}`;
  line.style.left = `${Math.round(box.left)}px`;
  line.style.top = `${Math.round(top)}px`;
  line.style.width = `${Math.round(box.width)}px`;
  line.style.height = `${Math.round(height)}px`;
  if (line.dataset.place === place) return;
  line.dataset.place = place;
  if (typeof line.animate !== 'function' || prefersReducedMotion(window)) return;
  line.animate([
    { opacity: 0, scale: upright ? '1 0' : '0 1' },
    { opacity: 1, scale: '1 1' }
  ], { duration: DROP_LINE_GROW_MS, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

function createShortcutDragPlaceholder(doc: Document): HTMLElement {
  const placeholder = doc.createElement('span');
  placeholder.className = 'x-nt-shortcut-drag-placeholder';
  placeholder.setAttribute('aria-hidden', 'true');
  return placeholder;
}

// The slots of the groups that hold no tile.
function getEmptyShortcutGroupSlots(grid: HTMLElement): HTMLButtonElement[] {
  return queryHtmlTags(grid, '.x-nt-shortcut-group-empty', 'button');
}

export {
  getEmptyShortcutGroupSlots,
  createShortcutDragPlaceholder,
  createShortcutGroupDropLine,
  createShortcutGroupGhost,
  getDraggableShortcutGroupHeader,
  getShortcutGroupHeader,
  getShortcutGroupHeaders,
  setShortcutGroupDragging,
  showShortcutGroupDropLine,
  wakeShortcutGroupHeader
};
export type { ShortcutGroupDropSpot };
