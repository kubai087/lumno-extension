import { afterEach, describe, expect, it, vi } from 'vitest';
import { getElement } from '../../../tests/fakes/dom';
import { queryHtmlElements } from '../../shared/dom-lookup';
import { clearShortcutGroupRows, getShortcutGroupDropSpot, getShortcutGroupHandleAt, layOutShortcutGroupRows } from './shortcut-group-rows';
import { createShortcutGroupDropLine, createShortcutGroupGhost, showShortcutGroupDropLine } from './shortcut-groups';
import { getShortcutInsertionSlotAt } from './shortcut-tiles';

// A grid of `columns` 100px columns without gaps, whose elements sit where
// their grid area puts them: a title row is 20px high, a tile row 100px.
// `groups` names each group's tiles; one without tiles shows its empty slot.
function mountGrid(groups: Record<string, string[]>, columns: number) {
  const grid = document.createElement('div');
  const add = (className: string, groupId: string, shortcutId = '') => {
    const element = document.createElement('div');
    element.className = className;
    element.dataset.shortcutGroupId = groupId;
    if (shortcutId) element.dataset.shortcutId = shortcutId;
    grid.append(element);
  };
  Object.entries(groups).forEach(([id, tiles]) => {
    add('x-nt-shortcut-group-header', id);
    tiles.forEach((tile) => add('x-nt-shortcut-tile', id, tile));
    if (!tiles.length) add('x-nt-shortcut-group-empty', id);
  });
  document.body.replaceChildren(grid);
  const place = () => {
    layOutShortcutGroupRows(grid, columns, null);
    const elements = queryHtmlElements(grid, '*');
    const headerRows = new Set(elements.filter((element) => element.hasAttribute('data-shortcut-group-row'))
      .map((element) => Number(element.dataset.shortcutGroupRow)));
    const rowTop = (row: number) => Array.from({ length: row - 1 }, (_, index) => (headerRows.has(index + 1) ? 20 : 100))
      .reduce((sum, height) => sum + height, 0);
    elements.forEach((element) => {
      const [row, column, , end] = element.style.gridArea.split(' / ');
      const box = {
        left: (Number(column) - 1) * 100,
        top: rowTop(Number(row)),
        width: end ? Number(end.replace('span ', '')) * 100 : 100,
        height: end ? 20 : 100
      };
      element.getBoundingClientRect = () => new DOMRect(box.left, box.top, box.width, box.height);
      Object.entries({ offsetLeft: box.left, offsetTop: box.top, offsetWidth: box.width, offsetHeight: box.height, offsetParent: grid })
        .forEach(([name, value]) => Object.defineProperty(element, name, { configurable: true, value }));
    });
    grid.getBoundingClientRect = () => new DOMRect(0, 0, columns * 100, 1000);
  };
  place();
  return { grid, tile: (id: string) => getElement(grid, `[data-shortcut-id="${id}"]`), header: (id: string) => getElement(grid, `.x-nt-shortcut-group-header[data-shortcut-group-id="${id}"]`) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const GROUPS = { work: ['w1', 'w2'], read: ['r1', 'r2', 'r3'], play: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] };

describe('placing groups that share rows', () => {
  it('puts each tile under its title, and clears every place again', () => {
    const { grid, header, tile } = mountGrid(GROUPS, 6);
    expect([header('work'), tile('w2'), header('read'), tile('r1'), header('play'), tile('p6')].map((element) => element.style.gridArea))
      .toEqual(['1 / 1 / auto / span 2', '2 / 2', '1 / 4 / auto / span 3', '2 / 4', '3 / 1 / auto / span 6', '4 / 6']);
    clearShortcutGroupRows(grid);
    expect(grid.querySelectorAll('[data-shortcut-group-row]')).toHaveLength(0);
    expect(Array.from(grid.children).every((element) => !(element.getAttribute('style') || ''))).toBe(true);
  });

  it('counts a lifted tile and its placeholder as one place, and skips what is hidden', () => {
    const { grid, tile } = mountGrid(GROUPS, 6);
    const placeholder = document.createElement('span');
    tile('w1').before(placeholder);
    tile('w1').setAttribute('data-shortcut-lifted', 'true');
    tile('r1').hidden = true;
    layOutShortcutGroupRows(grid, 6, null);
    expect([placeholder, tile('w1'), tile('w2'), tile('r2')].map((element) => element.style.gridArea))
      .toEqual(['2 / 1', '2 / 1', '2 / 2', '2 / 4']);
  });
});

describe('where a dragged tile joins groups on one row', () => {
  it('goes to the group under the pointer, after its last tile past the end', () => {
    const { grid } = mountGrid(GROUPS, 6);
    const at = (x: number, y: number) => {
      const { index, groupId, markerPosition } = getShortcutInsertionSlotAt(grid, x, y, null, null);
      return [index, groupId, markerPosition];
    };
    // The free column between the groups belongs to the nearer one.
    expect(at(220, 60)).toEqual([2, 'work', 'after']);
    expect(at(290, 60)).toEqual([2, 'read', 'before']);
    expect(at(590, 60)).toEqual([5, 'read', 'after']);
    expect(at(10, 200)).toEqual([5, 'play', 'before']);
  });

  it('stays in a group whose only tile is the dragged one', () => {
    const { grid, header, tile } = mountGrid({ work: ['w1', 'w2'], read: ['r1'], play: ['p1'] }, 8);
    const slot = getShortcutInsertionSlotAt(grid, 350, 60, tile('r1'), tile('r1'));
    expect([slot.index, slot.groupId, slot.anchorTile, slot.markerPosition]).toEqual([2, 'read', header('read'), 'after']);
  });
});

describe('where a press takes hold of a group', () => {
  it('is the space over its icons and what its last line leaves free, named or not', () => {
    // work: 1 of 2 columns; read: 3 icons; play: a full line and one icon.
    const { grid, header } = mountGrid({ work: ['w1'], read: ['r1', 'r2', 'r3'], play: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'] }, 6);
    const at = (x: number, y: number) => getShortcutGroupHandleAt(grid, x, y)?.dataset.shortcutGroupId;
    const check = () => {
      expect([at(150, 10), at(150, 70), at(350, 10), at(590, 130), at(300, 290)]).toEqual(['work', 'work', 'read', 'play', 'play']);
      // On the icons, in the column between two groups, and under the grid.
      expect([at(50, 70), at(350, 70), at(250, 10), at(300, 180), at(50, 400)]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    };
    check();
    ['work', 'read', 'play'].forEach((id) => header(id).setAttribute('data-shortcut-group-untitled', 'true'));
    check();
  });
});

describe('where a dragged group title lands', () => {
  it('goes left or right of a group, with an upright line beside it', () => {
    const { grid, header } = mountGrid(GROUPS, 6);
    // Past the ends of the row the line keeps clear of the icons.
    expect(getShortcutGroupDropSpot(grid, header('play'), 20, 60)).toEqual({ index: 0, line: { left: -3, top: 3, width: 2, height: 117 } });
    expect(getShortcutGroupDropSpot(grid, header('work'), 590, 60)).toEqual({ index: 1, line: { left: 601, top: 3, width: 2, height: 117 } });
  });

  it('shows one line in the middle of two groups from either side', () => {
    const { grid, header } = mountGrid(GROUPS, 6);
    const spot = { index: 1, line: { left: 249, top: 3, width: 2, height: 117 } };
    expect(getShortcutGroupDropSpot(grid, header('play'), 190, 60)).toEqual(spot);
    expect(getShortcutGroupDropSpot(grid, header('play'), 310, 60)).toEqual(spot);
  });

  it('goes above or below a group that takes the whole width', () => {
    const { grid, header } = mountGrid(GROUPS, 6);
    expect(getShortcutGroupDropSpot(grid, header('work'), 590, 130)).toEqual({ index: 1, line: { left: 0, top: 108, width: 600, height: 2 } });
    expect(getShortcutGroupDropSpot(grid, header('work'), 10, 230)).toEqual({ index: 2, line: { left: 0, top: 246, width: 600, height: 2 } });
  });

  it('has nowhere to go without another group', () => {
    const { grid, header } = mountGrid({ work: ['w1'] }, 6);
    expect(getShortcutGroupDropSpot(grid, header('work'), 0, 0)).toBeNull();
  });
});

describe('the line where a dragged group lands', () => {
  it('stays inside a scrolling area: an upright line is cut off, a level one stops', () => {
    const line = createShortcutGroupDropLine(document, document.createElement('div'));
    const box = () => [line.style.left, line.style.top, line.style.width, line.style.height];
    showShortcutGroupDropLine(line, { index: 0, line: { left: 10, top: 20, width: 2, height: 100 } }, { top: 50, bottom: 90 });
    expect(box()).toEqual(['10px', '50px', '2px', '40px']);
    showShortcutGroupDropLine(line, { index: 0, line: { left: 10, top: 20, width: 300, height: 2 } }, { top: 50, bottom: 90 });
    expect(box()).toEqual(['10px', '51px', '300px', '2px']);
  });

  it('grows in at each new place, not while the page scrolls under it', () => {
    const line = createShortcutGroupDropLine(document, document.createElement('div'));
    const animate = vi.fn();
    Object.assign(line, { animate });
    const show = (index: number, top: number) => showShortcutGroupDropLine(line, { index, line: { left: 10, top, width: 2, height: 100 } }, null);
    show(0, 20);
    show(0, 60);
    expect(animate).toHaveBeenCalledTimes(1);
    show(1, 60);
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it('takes the ink of the title it lands beside; the dragged copy has its own background', () => {
    const header = document.createElement('div');
    header.setAttribute('data-wallpaper-ink', 'dark');
    expect(createShortcutGroupDropLine(document, header).getAttribute('data-wallpaper-ink')).toBe('dark');
    expect(createShortcutGroupGhost(header, '')?.hasAttribute('data-wallpaper-ink')).toBe(false);
  });

  it('names a dragged group without a title instead of showing its placeholder', () => {
    const header = document.createElement('div');
    header.setAttribute('data-shortcut-group-untitled', 'true');
    const placeholder = document.createElement('button');
    placeholder.className = 'x-nt-shortcut-group-title x-nt-shortcut-group-title--placeholder';
    placeholder.textContent = 'Add a title';
    header.append(placeholder);
    const ghost = createShortcutGroupGhost(header, 'Untitled group');
    expect(ghost?.textContent).toBe('Untitled group');
    expect(ghost?.hasAttribute('data-shortcut-group-untitled')).toBe(false);
  });
});
