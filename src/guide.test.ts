/// <reference types="bun" />
/// <reference lib="esnext" />
import { describe, expect, it } from 'bun:test';
import { filterGuide, guideReference, GUIDE_TOPICS, matches, numberList, queryWords } from './guide';
import { REPORT_COLUMNS, REPORT_KINDS, reportColumns } from './reports';

describe('the Guide', () => {
  it('search: every word typed, in any order and case, inside words too; an empty query matches everything', () => {
    expect(queryWords('  Shares  DIFF ')).toEqual(['shares', 'diff']);
    expect(queryWords('')).toEqual([]);
    const texts = ['$N Shares Diff', 'The same gap in shares to buy', undefined];
    expect(matches(queryWords('diff shares'), texts)).toBe(true);
    expect(matches(queryWords('shar'), texts)).toBe(true);
    expect(matches(queryWords('diff yield'), texts)).toBe(false);
    expect(matches([], texts)).toBe(true);
  });

  it('has 8-15 short topics with unique ids, ending with not investment advice', () => {
    expect(GUIDE_TOPICS.length).toBeGreaterThanOrEqual(8);
    expect(GUIDE_TOPICS.length).toBeLessThanOrEqual(15);
    expect(new Set(GUIDE_TOPICS.map(t => t.id)).size).toBe(GUIDE_TOPICS.length);
    expect(GUIDE_TOPICS.at(-1)?.title).toBe('Not investment advice');
    for (const t of GUIDE_TOPICS) expect(t.body.length).toBeGreaterThan(0);
  });

  it('the reference is read from the report definitions: one group per report in tab order, every column, then the filter grammar', () => {
    const groups = guideReference();
    expect(groups.map(g => g.title)).toEqual([...REPORT_KINDS.map(k => k.label), 'Filter grammar']);
    for (const { kind } of REPORT_KINDS) {
      const names = groups.find(g => g.id === kind)?.items.map(i => i.name) ?? [];
      for (const d of REPORT_COLUMNS[kind]) expect(names).toContain(d.name);
    }
    const investments = groups.find(g => g.id === 'investments')?.items ?? [];
    expect(investments.find(i => i.name === 'Input columns it needs')?.about).toContain('Cost basis total');
    expect(investments.find(i => i.name === '$N Diff')?.about).toContain('N = 2..40, 45, 50');
    expect(groups.at(-1)?.items.length).toBe(7);
  });

  it('the report headers come from the same definitions', () => {
    expect(reportColumns('investments', [5, 6])).toEqual(['Symbol', 'Current $', 'Costs $', 'Shares', 'Market cap', '$5 Diff', '$5 Shares Diff', '$6 Diff', '$6 Shares Diff']);
    expect(reportColumns('dividends', [1]).slice(-3)).toEqual(['1x Diff $', '1x Diff Shares', 'Market cap']);
    expect(reportColumns('watchlist', [])).toEqual(['Symbol', 'Market cap']);
  });

  it('one search narrows topics and the reference together; nothing left = nothing found', () => {
    const all = filterGuide('');
    expect(all.topics.length).toBe(GUIDE_TOPICS.length);
    const drip = filterGuide('minimal drip');
    expect(drip.topics).toEqual([]);
    expect(drip.groups.map(g => g.id)).toEqual(['drips']);
    expect(drip.groups[0].items.map(i => i.name)).toEqual(['Minimal DRIP $', 'Minimal DRIP Shares', 'Amount Needed Shares', 'Payments/Year']);
    const dates = filterGuide('DATES after');
    expect(dates.topics.map(t => t.id)).toContain('drips');
    expect(filterGuide('zzzz qqqq')).toEqual({ topics: [], groups: [] });
  });

  it('number lists: runs of 3 or more become a range', () => {
    expect(numberList([1, 2, 3, 4, 10, 20, 21])).toBe('1..4, 10, 20, 21');
    expect(numberList([])).toBe('');
  });
});
