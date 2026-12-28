// Shortcut tiles in the grid: which elements are tiles, the tiles in order,
// a tile's icon, box and group, where a drop between them lands, and the
// dragged tile following the pointer.
import { isElementNode, isHtmlElement } from '../../shared/dom-guards';
import { queryHtmlElement, queryHtmlElements, queryHtmlTag, queryHtmlTags } from '../../shared/dom-lookup';
import * as NEWTAB_CROSS_SURFACE_DRAG from '../cross-surface-drag';
import type { LayoutRect } from '../cross-surface-drag';
import type { ShortcutDragSession } from '../shortcuts/shortcut-drag';
import type { ShortcutInsertionSlot } from '../shortcuts/shortcut-types';
import { getShortcutGroupHeaderAt } from './shortcut-group-rows';

// Whether a folder menu opened from a folder shortcut, not a bookmark.
function isShortcutFolderAnchor(element: Element | null | undefined): boolean {
  return Boolean(element && element.classList.contains('x-nt-shortcut-tile'));
}

function getShortcutTileIcon(tile: HTMLElement | null | undefined): HTMLElement | null {
  return tile ? queryHtmlElement(tile, '.x-nt-shortcut-icon') : null;
}

// The tile an event or a point in the grid falls on.
function getShortcutTileFromNode(grid: HTMLElement, node: EventTarget | null): HTMLElement | null {
  if (!isElementNode(node)) {
    return null;
  }
  const tile = node.closest('.x-nt-shortcut-tile');
  return isHtmlElement(tile) && grid.contains(tile) ? tile : null;
}

function getShortcutTileAtPoint(grid: HTMLElement, x: number, y: number): HTMLElement | null {
  return typeof document.elementFromPoint === 'function'
    ? getShortcutTileFromNode(grid, document.elementFromPoint(x, y))
    : null;
}

function getShortcutTileId(tile: Element | null | undefined): string {
  return tile ? tile.getAttribute('data-shortcut-id') || '' : '';
}

function getShortcutTileById(grid: HTMLElement, shortcutId: unknown): HTMLElement | null {
  const id = String(shortcutId || '');
  return id ? getShortcutReorderTiles(grid).find((tile) => getShortcutTileId(tile) === id) || null : null;
}

// Fills `tiles` with the shortcuts' tiles as drawn now.
function readShortcutTiles(grid: HTMLElement, tiles: HTMLElement[]): void {
  tiles.length = 0;
  tiles.push(...getShortcutReorderTiles(grid));
}

// The shortcuts' tiles in the order they are drawn.
function getShortcutReorderTiles(grid: HTMLElement): HTMLElement[] {
  return queryHtmlElements(grid, '.x-nt-shortcut-tile[data-shortcut-id]');
}

// A tile's box from its layout offsets, which a running transform leaves alone.
function getShortcutTileLayoutRect(grid: HTMLElement, tile: HTMLElement | null): LayoutRect | null {
  if (!tile || typeof tile.offsetLeft !== 'number' ||
      typeof tile.offsetTop !== 'number') {
    return null;
  }
  const offsetParent = tile.offsetParent || grid;
  const parentRect = offsetParent.getBoundingClientRect();
  const width = Number(tile.offsetWidth) || 0;
  const height = Number(tile.offsetHeight) || 0;
  const left = parentRect.left + tile.offsetLeft;
  const top = parentRect.top + tile.offsetTop;
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    centerX: left + (width / 2),
    centerY: top + (height / 2)
  };
}

function getShortcutTileGroupId(tile: HTMLElement): string {
  return String(tile.getAttribute('data-shortcut-group-id') || '');
}

const SHORTCUT_SLOT_SELECTOR = '.x-nt-shortcut-tile[data-shortcut-id], .x-nt-shortcut-group-empty';

// Empty groups show a slot that takes drops like a tile. `index` counts
// only the tiles before the insertion point; `groupId` is the group of the
// tile or slot the pointer is beside.
// `excludedTile` is the dragged tile, left out; `excludedSpot` holds its
// place (its placeholder while lifted).
function getShortcutInsertionSlotAt(
  grid: HTMLElement,
  pointerX: number,
  pointerY: number,
  excludedTile: HTMLElement | null,
  excludedSpot: HTMLElement | null
): ShortcutInsertionSlot {
  // The dragged tile filling an empty group hides that group's slot.
  // The slot keeps the tile's place, or the group's row would drop out
  // of reach and the next move would send the tile back, every move.
  const getSlotRect = (tile: HTMLElement): LayoutRect | null => (excludedTile && tile.previousElementSibling === excludedTile &&
    tile.classList.contains('x-nt-shortcut-group-empty') && !tile.hidden
    ? getShortcutTileLayoutRect(grid, excludedSpot)
    : getShortcutTileLayoutRect(grid, tile));
  const layoutItems: Array<{ tile: HTMLElement; rect: LayoutRect }> = [];
  queryHtmlElements(grid, SHORTCUT_SLOT_SELECTOR).forEach((tile) => {
    const rect = tile !== excludedTile ? getSlotRect(tile) : null;
    if (rect && rect.width > 0 && rect.height > 0) {
      layoutItems.push({ tile, rect });
    }
  });
  // Groups on one row: the group under the pointer comes first, then the
  // place among its own tiles.
  const header = getShortcutGroupHeaderAt(grid, pointerX, pointerY, (element) => getShortcutTileLayoutRect(grid, element));
  const groupId = header ? getShortcutTileGroupId(header) : '';
  const nearItems = header ? layoutItems.filter((item) => getShortcutTileGroupId(item.tile) === groupId) : layoutItems;
  if (header && !nearItems.length) {
    // The group's only tile is the dragged one.
    return {
      index: getShortcutReorderTiles(grid).filter((tile) => tile !== excludedTile &&
        Boolean(tile.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING)).length,
      markerPosition: 'after',
      anchorRect: getShortcutTileLayoutRect(grid, header),
      anchorTile: header,
      groupId
    };
  }
  const slot = NEWTAB_CROSS_SURFACE_DRAG.getRowInsertionSlot(nearItems, pointerX, pointerY);
  const anchor = slot.anchorIndex >= 0 ? nearItems[slot.anchorIndex] : null;
  const anchorIndex = anchor ? layoutItems.indexOf(anchor) : 0;
  const insertionPoint = anchor && slot.markerPosition === 'after' ? anchorIndex + 1 : anchorIndex;
  return {
    index: layoutItems.slice(0, insertionPoint)
      .filter((item) => item.tile.hasAttribute('data-shortcut-id')).length,
    markerPosition: slot.markerPosition,
    anchorRect: anchor ? anchor.rect : null,
    anchorTile: anchor ? anchor.tile : null,
    groupId: anchor ? getShortcutTileGroupId(anchor.tile) : ''
  };
}

// Puts the dragged tile under the pointer, where it was grabbed.
function placeShortcutDragTile(state: ShortcutDragSession, pointerX: number, pointerY: number): void {
  const rect = state.tile.getBoundingClientRect();
  const currentX = Number(state.translateX) || 0;
  const currentY = Number(state.translateY) || 0;
  const baseLeft = rect.left - currentX;
  const baseTop = rect.top - currentY;
  const nextX = pointerX - state.grabOffsetX - baseLeft;
  const nextY = pointerY - state.grabOffsetY - baseTop;
  state.translateX = nextX;
  state.translateY = nextY;
  state.tile.style.transition = 'none';
  state.tile.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
}

// The shortcuts' tile buttons, and the add tile ending the grid.
function getShortcutTileButtons(grid: HTMLElement): HTMLButtonElement[] {
  return queryHtmlTags(grid, '.x-nt-shortcut-tile[data-shortcut-id]', 'button');
}

function getAddShortcutTile(grid: HTMLElement): HTMLButtonElement | null {
  return queryHtmlTag(grid, '.x-nt-shortcut-tile--add', 'button');
}

export {
  getAddShortcutTile,
  getShortcutTileButtons,
  getShortcutInsertionSlotAt,
  getShortcutReorderTiles,
  getShortcutTileAtPoint,
  getShortcutTileById,
  getShortcutTileFromNode,
  getShortcutTileId,
  readShortcutTiles,
  getShortcutTileGroupId,
  getShortcutTileIcon,
  getShortcutTileLayoutRect,
  isShortcutFolderAnchor,
  placeShortcutDragTile
};
