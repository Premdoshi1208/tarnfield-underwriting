/** What the submission page works out for itself, without asking the server. */
import { describe, expect, it } from 'vitest';
import type { SubmissionDetail } from '../../src/shared/domain';
import { claimCell, locationCell, sameCorrectable } from '../../src/web/pages/submission/correctable';
import { failedRerun, hasEarlierVersion, versionBefore } from '../../src/web/pages/submission/versions';
import { rowBlocks, rowsIn } from '../../src/web/pages/submission/viewer/sheet-rows';
import { buildRun, delmar } from './reporting-fixtures';

const { detail } = delmar();
const analysis = detail.analysis!;

describe('a value in a newer version of the analysis', () => {
  const [row, ...otherRows] = analysis.locations;
  const [claim] = analysis.losses.claims;

  it('is found again with what is on file now', () => {
    const fact = analysis.facts[0]!;
    const newer = {
      ...analysis,
      facts: [{ ...fact, display: 'Something else' }, ...analysis.facts.slice(1)],
      locations: [{ ...row!, building: 5_250_000 }, ...otherRows],
      losses: { ...analysis.losses, claims: [{ ...claim!, status: 'open' as const }] },
    };
    expect(sameCorrectable(newer, fact)?.display).toBe('Something else');
    expect(sameCorrectable(newer, locationCell(row!, 'building'))?.display).toBe('$5,250,000');
    expect(sameCorrectable(newer, claimCell(claim!, 'status'))?.display).toBe('Open');
  });

  it('is not confused with the row that took its place', () => {
    const target = locationCell(row!, 'building');
    expect(sameCorrectable({ ...analysis, locations: otherRows }, target)).toBeNull();
    expect(sameCorrectable({ ...analysis, locations: [{ ...otherRows[0]!, id: row!.id }] }, target)).toBeNull();
  });
});

describe('versions of a file', () => {
  const version = (n: number) => ({ ...detail.analysisVersions[0]!, version: n });
  const withGap: SubmissionDetail = { ...detail, analysis: { ...analysis, version: 3 }, analysisVersions: [version(1), version(3)] };

  it('are compared across the number of a run that failed', () => {
    expect([versionBefore(withGap, 3), versionBefore(withGap, 1)]).toEqual([1, null]);
    expect([hasEarlierVersion(withGap), hasEarlierVersion({ ...detail, analysisVersions: [version(1)] })]).toEqual([true, false]);
  });

  it('stay in force only while no later run has succeeded', () => {
    const failed = buildRun(analysis, { status: 'failed', analysisVersion: 2 });
    expect(failedRerun(detail, failed)).toBe(failed);
    expect(failedRerun(withGap, failed)).toBeNull();
    expect(failedRerun(detail, { ...failed, status: 'complete' })).toBeNull();
  });
});

describe('rows of a large sheet', () => {
  it('always include the one that a source points to', () => {
    expect(rowBlocks(12, 400, 6)).toEqual([{ from: 1, to: 12 }]);
    expect(rowBlocks(1300, 400, null)).toEqual([{ from: 1, to: 400 }]);
    expect(rowBlocks(1300, 400, 1290)).toEqual([{ from: 1, to: 400 }, { from: 1270, to: 1300 }]);
    expect(rowBlocks(1300, 400, 415)).toEqual([{ from: 1, to: 435 }]);
    expect(rowBlocks(1300, 1600, 1290)).toEqual([{ from: 1, to: 1300 }]);
  });

  it('stay few when a single cell stands at the very end', () => {
    expect(rowsIn(rowBlocks(1_048_576, 400, 1_048_576))).toBe(421);
  });
});
