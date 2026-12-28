import { describe, expect, it } from 'vitest';
import { planShortcutGroupRows } from './group-rows';

const titled = (...slots: number[]) => slots.map((count) => ({ slots: count, titled: true }));
// Each group as row:column+span.
const show = ({ places }: ReturnType<typeof planShortcutGroupRows>) => places.map(({ row, column, span }) => `${row}:${column}+${span}`);

describe('sharing rows between shortcut groups', () => {
  it('fills a row in order and starts the next one with a group that does not fit', () => {
    const plan = planShortcutGroupRows(titled(5, 5, 7, 4), 10);
    expect(show(plan)).toEqual(['1:1+5', '1:6+5', '3:1+7', '5:1+4']);
    expect(plan.columns).toBe(10);
  });

  it('leaves a column between groups when the row has one to spare for each', () => {
    expect(show(planShortcutGroupRows(titled(4, 5), 10))).toEqual(['1:1+4', '1:6+5']);
    expect(show(planShortcutGroupRows(titled(3, 3, 3), 10))).toEqual(['1:1+3', '1:4+3', '1:7+3']);
    expect(show(planShortcutGroupRows(titled(3, 3, 3), 11))).toEqual(['1:1+3', '1:5+3', '1:9+3']);
  });

  it('always leaves a column before an untitled group', () => {
    const groups = [{ slots: 5, titled: true }, { slots: 5, titled: false }];
    expect(show(planShortcutGroupRows(groups, 10))).toEqual(['1:1+5', '3:1+5']);
    expect(show(planShortcutGroupRows(groups, 11))).toEqual(['1:1+5', '1:7+5']);
  });

  it('gives a group wider than the grid its own rows and the next group the row below them', () => {
    expect(show(planShortcutGroupRows(titled(23, 2), 10))).toEqual(['1:1+10', '5:1+2']);
  });

  it('keeps room for the title of a group with one icon, or none', () => {
    expect(show(planShortcutGroupRows(titled(1, 0), 4))).toEqual(['1:1+2', '1:3+2']);
    expect(show(planShortcutGroupRows(titled(1), 1))).toEqual(['1:1+1']);
    expect(planShortcutGroupRows([], 10)).toEqual({ columns: 1, places: [] });
  });

  it('keeps the groups on their rows while a drag holds them', () => {
    const { places } = planShortcutGroupRows(titled(5, 5, 4), 10);
    // A tile from the third group joins the first: it wraps inside its columns.
    expect(show(planShortcutGroupRows(titled(6, 5, 3), 10, places))).toEqual(['1:1+5', '1:6+5', '4:1+3']);
    expect(show(planShortcutGroupRows(titled(6, 5, 3), 10))).toEqual(['1:1+6', '3:1+5', '3:7+3']);
    // From the first to the second, the row still holds both.
    expect(show(planShortcutGroupRows(titled(4, 6, 4), 10, places))).toEqual(['1:1+4', '1:5+6', '3:1+4']);
    // A smaller group does not pull up the next row.
    expect(show(planShortcutGroupRows(titled(2, 2, 4), 10, places)).at(-1)).toBe('3:1+4');
  });
});
