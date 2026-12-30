import { describe, expect, it } from 'vitest';
import { rowsEverRead, withRowIds } from '../../src/worker/agents/extraction/row-ids';

const claim = (number: string, paid: number) => ({ number, paid });
const known = [{ id: 'claim-1', ...claim('A-1', 100) }, { id: 'claim-2', ...claim('B-2', 200) }];
const naming = { prefix: 'claim', known, isSame: (earlier: { number: string }, row: { number: string }) => earlier.number === row.number, corrected: [] };
const ids = (rows: Array<{ id: string }>) => rows.map(({ id }) => id);

describe('ids of table rows', () => {
  it('count up when nothing was read before', () => {
    expect(ids(withRowIds([claim('A-1', 100), claim('B-2', 200)], { ...naming, known: [] }))).toEqual(['claim-1', 'claim-2']);
  });

  it('stay with their row when others arrive in front of it', () => {
    expect(withRowIds([claim('C-3', 300), claim('B-2', 250), claim('A-1', 100)], naming)).toEqual([
      { id: 'claim-3', ...claim('C-3', 300) }, { id: 'claim-2', ...claim('B-2', 250) }, { id: 'claim-1', ...claim('A-1', 100) },
    ]);
  });

  it('are never given to another row, also when their own row is gone or was corrected', () => {
    expect(ids(withRowIds([claim('C-3', 300)], naming))).toEqual(['claim-3']);
    expect(ids(withRowIds([claim('C-3', 300)], { ...naming, known: [], corrected: ['claim-1', 'loc-2'] }))).toEqual(['claim-2']);
  });

  it('go to one row each when two rows look the same', () => {
    expect(ids(withRowIds([claim('A-1', 100), claim('A-1', 100)], naming))).toEqual(['claim-1', 'claim-3']);
  });

  it('survive a version that could not read the table', () => {
    const versions = [known, [], [{ id: 'claim-3', ...claim('C-3', 300) }, { id: 'claim-1', ...claim('A-1', 150) }]];
    expect(rowsEverRead(versions)).toEqual([{ id: 'claim-1', ...claim('A-1', 150) }, known[1], { id: 'claim-3', ...claim('C-3', 300) }]);
  });
});
