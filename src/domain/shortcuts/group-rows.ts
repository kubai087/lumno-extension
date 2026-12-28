// Where shortcut groups sit when they share rows: a grid with one column per
// icon, filled in the groups' order. A group is as wide as its icons, and
// one that no longer fits beside the groups before it starts the next row.

interface ShortcutGroupSize {
  // The icons it shows, with the slot of an empty group or the add tile.
  slots: number;
  titled: boolean;
}

interface ShortcutGroupPlace {
  // The row its title is on, from 1. Its icons start on the row below.
  row: number;
  column: number;
  // Its width in columns; more icons than that wrap under each other.
  span: number;
}

interface ShortcutGroupRows {
  // The columns the widest row takes.
  columns: number;
  places: ShortcutGroupPlace[];
}

// One icon's width cuts off most titles.
const MIN_GROUP_SPAN = 2;

// The columns left free before each group that has another on its left: one
// when the row has room for it at every group. Without a title nothing else
// marks where a group starts, so it always needs one.
function getRowGaps(groups: readonly ShortcutGroupSize[], spans: readonly number[], columns: number): number[] {
  const width = spans.reduce((sum, span) => sum + span, 0);
  const roomy = width + spans.length - 1 <= columns;
  return groups.map((group, index) => (index > 0 && (roomy || !group.titled) ? 1 : 0));
}

function getRowWidth(groups: readonly ShortcutGroupSize[], spans: readonly number[], columns: number): number {
  return [...spans, ...getRowGaps(groups, spans, columns)].reduce((sum, size) => sum + size, 0);
}

// `held` keeps every group on the row it had, for a drag that is still
// moving icons: a group that outgrows its row wraps its icons instead of
// moving away from under the pointer.
function planShortcutGroupRows(
  groups: readonly ShortcutGroupSize[],
  availableColumns: number,
  held: readonly ShortcutGroupPlace[] | null = null
): ShortcutGroupRows {
  const columns = Math.max(1, Math.floor(availableColumns));
  const heldPlaces = held && held.length === groups.length ? held : null;
  const spans = groups.map((group) => Math.min(columns, Math.max(MIN_GROUP_SPAN, group.slots)));
  const rows: number[][] = [];
  groups.forEach((_group, index) => {
    const current = rows[rows.length - 1];
    const joins = current && (heldPlaces
      ? heldPlaces[index].row === heldPlaces[index - 1].row
      : getRowWidth([...current, index].map((item) => groups[item]),
        [...current, index].map((item) => spans[item]), columns) <= columns);
    if (joins) current.push(index);
    else rows.push([index]);
  });
  const places: ShortcutGroupPlace[] = [];
  let row = 1;
  let usedColumns = 1;
  rows.forEach((members) => {
    const rowGroups = members.map((index) => groups[index]);
    let rowSpans = members.map((index) => spans[index]);
    if (heldPlaces && getRowWidth(rowGroups, rowSpans, columns) > columns) {
      rowSpans = members.map((index) => Math.min(spans[index], heldPlaces[index].span));
    }
    const gaps = getRowGaps(rowGroups, rowSpans, columns);
    let column = 1;
    let iconRows = 1;
    rowGroups.forEach((group, position) => {
      const span = rowSpans[position];
      column += gaps[position];
      places.push({ row, column, span });
      column += span;
      iconRows = Math.max(iconRows, Math.ceil(group.slots / span));
    });
    usedColumns = Math.max(usedColumns, column - 1);
    row += 1 + iconRows;
  });
  return { columns: usedColumns, places };
}

export { planShortcutGroupRows };
export type { ShortcutGroupPlace, ShortcutGroupRows, ShortcutGroupSize };
