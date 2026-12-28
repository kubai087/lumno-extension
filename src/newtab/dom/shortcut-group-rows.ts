// Groups sharing rows in the shortcut grid. The titles and tiles stay
// siblings, so a drag can move a tile between groups; each one is put on
// the row and column its group's place gives it.
import { planShortcutGroupRows } from '../../domain/shortcuts/group-rows';
import type { ShortcutGroupPlace, ShortcutGroupRows } from '../../domain/shortcuts/group-rows';
import { isHtmlElement } from '../../shared/dom-guards';
import { getShortcutGroupHeaders } from './shortcut-groups';
import type { ShortcutGroupDropSpot } from './shortcut-groups';

const AUTO_FILL_ATTRIBUTE = 'data-shortcut-group-auto-fill';
// The row a group's title is on; groups with the same one sit side by side.
const ROW_ATTRIBUTE = 'data-shortcut-group-row';

interface GroupCells {
  header: HTMLElement;
  // What each of the group's columns holds: mostly one element, or a
  // lifted tile and the placeholder that keeps its place.
  cells: HTMLElement[][];
}

function isAutoFilled(grid: HTMLElement): boolean {
  return grid.getAttribute(AUTO_FILL_ATTRIBUTE) === 'true';
}

function readGroupCells(grid: HTMLElement): GroupCells[] {
  const groups: GroupCells[] = [];
  Array.from(grid.children).forEach((element) => {
    if (!isHtmlElement(element)) return;
    if (element.classList.contains('x-nt-shortcut-group-header')) {
      groups.push({ header: element, cells: [] });
      return;
    }
    const group = groups[groups.length - 1];
    if (!group || element.hidden) return;
    const last = group.cells[group.cells.length - 1];
    // A tile dropped into an empty group hides that group's slot.
    const covered = Boolean(last) && element.classList.contains('x-nt-shortcut-group-empty');
    if (last && (covered || element.getAttribute('data-shortcut-lifted') === 'true')) {
      last.push(element);
    } else {
      group.cells.push([element]);
    }
  });
  return groups;
}

// How many columns the section has room for; `fallback` while it is hidden
// and has no size.
function countAvailableColumns(grid: HTMLElement, fallback: number): number {
  const section = grid.parentElement;
  const style = window.getComputedStyle(grid);
  const tileSize = Number.parseFloat(style.gridTemplateColumns);
  const width = section ? section.clientWidth : 0;
  if (!width || !(tileSize > 0)) return fallback;
  const gap = Number.parseFloat(style.columnGap) || 0;
  const padding = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
  // Half a pixel against a section width rounded down.
  return Math.max(1, Math.floor((width - padding + gap + 0.5) / (tileSize + gap)));
}

// Puts every group in its place and returns the plan. `held` is the plan a
// running drag keeps the groups' rows from.
function layOutShortcutGroupRows(
  grid: HTMLElement,
  fallbackColumns: number,
  held: readonly ShortcutGroupPlace[] | null
): ShortcutGroupRows {
  grid.setAttribute(AUTO_FILL_ATTRIBUTE, 'true');
  const groups = readGroupCells(grid);
  const plan = planShortcutGroupRows(groups.map(({ header, cells }) => ({
    slots: cells.length,
    titled: header.getAttribute('data-shortcut-group-untitled') !== 'true'
  })), countAvailableColumns(grid, fallbackColumns), held);
  groups.forEach(({ header, cells }, index) => {
    const { row, column, span } = plan.places[index];
    header.setAttribute(ROW_ATTRIBUTE, String(row));
    header.style.gridArea = `${row} / ${column} / auto / span ${span}`;
    cells.forEach((elements, slot) => {
      const area = `${row + 1 + Math.floor(slot / span)} / ${column + (slot % span)}`;
      elements.forEach((element) => {
        element.style.gridArea = area;
      });
    });
  });
  return plan;
}

function clearShortcutGroupRows(grid: HTMLElement): void {
  if (!isAutoFilled(grid)) return;
  grid.removeAttribute(AUTO_FILL_ATTRIBUTE);
  Array.from(grid.children).forEach((element) => {
    if (!isHtmlElement(element)) return;
    element.removeAttribute(ROW_ATTRIBUTE);
    element.style.removeProperty('grid-area');
  });
}

interface GroupBox {
  header: HTMLElement;
  row: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  cells: HTMLElement[][];
}

// Each group's box, in order. Groups on one row share its top and bottom,
// so a short group reaches as far down as the tallest one beside it.
function readShortcutGroupBoxes(
  grid: HTMLElement,
  measure: (element: HTMLElement) => { left: number; right: number; top: number; bottom: number } | null
): GroupBox[] {
  const boxes: GroupBox[] = [];
  const rows = new Map<string, { top: number; bottom: number }>();
  readGroupCells(grid).forEach(({ header, cells }, index) => {
    const own = measure(header);
    if (!own) return;
    // Without shared rows each group is on its own.
    const row = header.getAttribute(ROW_ATTRIBUTE) || `group ${index}`;
    const extent = rows.get(row) || { top: own.top, bottom: own.bottom };
    extent.top = Math.min(extent.top, own.top);
    cells.forEach(([element]) => {
      const rect = measure(element);
      if (rect && rect.bottom > rect.top) extent.bottom = Math.max(extent.bottom, rect.bottom);
    });
    rows.set(row, extent);
    boxes.push({ header, row, left: own.left, right: own.right, top: own.top, bottom: own.bottom, cells });
  });
  return boxes.map((box) => ({ ...box, ...rows.get(box.row) }));
}

const getDistance = (value: number, start: number, end: number): number => Math.max(start - value, value - end, 0);

// The group at a point: on the nearest row first, then the nearest in it.
function findNearestGroupBox(boxes: readonly GroupBox[], x: number, y: number): GroupBox | null {
  return boxes.reduce<GroupBox | null>((nearest, box) => {
    if (!nearest) return box;
    const rowCloser = getDistance(y, box.top, box.bottom) - getDistance(y, nearest.top, nearest.bottom);
    const closer = rowCloser || getDistance(x, box.left, box.right) - getDistance(x, nearest.left, nearest.right);
    return closer < 0 ? box : nearest;
  }, null);
}

const DROP_LINE_PX = 2;
// Past the edge of the row: half the space two neighboring icons leave.
const ROW_END_OFFSET_PX = 2;
// Halfway between a row's icons and the title below them, from that title's
// top and, under the last row, from the icons' tiles.
const ABOVE_TITLE_OFFSET_PX = 11;
const BELOW_ROW_OFFSET_PX = 7;
// The space over a title's letters.
const TITLE_INSET_PX = 3;

// Where a dragged group lands: left or right of the group the pointer is
// on, or above or below one that takes the whole width. The line runs down
// the middle of the space it opens.
function getShortcutGroupDropSpot(
  grid: HTMLElement,
  draggedHeader: HTMLElement,
  x: number,
  y: number
): ShortcutGroupDropSpot | null {
  const boxes = readShortcutGroupBoxes(grid, (element) => element.getBoundingClientRect());
  const others = boxes.filter((box) => box.header !== draggedHeader);
  const nearest = findNearestGroupBox(others, x, y);
  if (!nearest) return null;
  const position = others.indexOf(nearest);
  const style = window.getComputedStyle(grid);
  const innerWidth = grid.getBoundingClientRect().width -
    (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0);
  if (nearest.right - nearest.left >= innerWidth - DROP_LINE_PX) {
    const below = y >= (nearest.top + nearest.bottom) / 2;
    const next = boxes[boxes.indexOf(nearest) + 1];
    const middle = !below ? nearest.top - ABOVE_TITLE_OFFSET_PX
      : next ? next.top - ABOVE_TITLE_OFFSET_PX : nearest.bottom + BELOW_ROW_OFFSET_PX;
    const inset = getTilePadding(nearest.header);
    return {
      index: position + (below ? 1 : 0),
      line: {
        left: nearest.left + inset,
        top: middle - DROP_LINE_PX / 2,
        width: nearest.right - nearest.left - inset * 2,
        height: DROP_LINE_PX
      }
    };
  }
  const after = x >= (nearest.left + nearest.right) / 2;
  const neighbor = boxes[boxes.indexOf(nearest) + (after ? 1 : -1)];
  const edge = after ? nearest.right : nearest.left;
  const middle = neighbor && neighbor.row === nearest.row
    ? (edge + (after ? neighbor.left : neighbor.right)) / 2
    : edge + (after ? ROW_END_OFFSET_PX : -ROW_END_OFFSET_PX);
  const top = nearest.top + TITLE_INSET_PX;
  return {
    index: position + (after ? 1 : 0),
    line: {
      left: middle - DROP_LINE_PX / 2,
      top,
      width: DROP_LINE_PX,
      height: nearest.bottom - getTilePadding(nearest.header) - top
    }
  };
}

// The space between a tile's edge and its icon, read from the group's first.
function getTilePadding(header: HTMLElement): number {
  const tile = header.nextElementSibling;
  return tile ? Number.parseFloat(window.getComputedStyle(tile).paddingLeft) || 0 : 0;
}

// The title of the group whose bare space a point is in: the whole space
// over its icons, as wide as the group and up to the icons above, and what
// its last line of icons leaves free. Named or not, a group is taken hold of
// there as by its title. The slits between its icons are not part of it.
function getShortcutGroupHandleAt(grid: HTMLElement, x: number, y: number): HTMLElement | null {
  const boxes = readShortcutGroupBoxes(grid, (element) => element.getBoundingClientRect());
  let above = grid.getBoundingClientRect().top;
  for (const [index, box] of boxes.entries()) {
    const previous = boxes[index - 1];
    if (previous && previous.row !== box.row) above = previous.bottom;
    if (x < box.left || x > box.right || y < above || y > box.bottom) continue;
    const icons = box.cells.map(([element]) => element.getBoundingClientRect()).filter((rect) => rect.height > 0);
    const last = icons[icons.length - 1];
    const free = !last || y < icons[0].top || y > last.bottom || (y >= last.top && x > last.right);
    return free ? box.header : null;
  }
  return null;
}

// The title of the group at a point, for a tile being dragged; null while
// groups do not share rows.
function getShortcutGroupHeaderAt(
  grid: HTMLElement,
  x: number,
  y: number,
  measure: Parameters<typeof readShortcutGroupBoxes>[1]
): HTMLElement | null {
  if (!isAutoFilled(grid) || !getShortcutGroupHeaders(grid).length) return null;
  const box = findNearestGroupBox(readShortcutGroupBoxes(grid, measure), x, y);
  return box ? box.header : null;
}

export { clearShortcutGroupRows, getShortcutGroupDropSpot, getShortcutGroupHandleAt, getShortcutGroupHeaderAt, layOutShortcutGroupRows };
