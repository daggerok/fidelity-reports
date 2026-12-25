/// <reference lib="esnext" />
// The Guide (owner 2026-12-04: "similarly to Stocks or investments we must add a guide ... and we will be doing the same
// everywhere"; workspace pattern in-app-guide): "How it works" topics and a reference of every report column, found by one
// search. Pure, no DOM: main.tsx draws it, `bun test` checks it. The reference is read from the definitions the reports and
// the tables use (REPORT_KINDS, REPORT_COLUMNS, the required input columns, the filter grammar), never a second list.
import {
  COMBINED_WATCHLISTS, DIVIDEND_MULTIPLIERS, INVESTMENT_TARGETS, REPORT_COLUMNS, REPORT_KINDS, WATCHLIST_BLACKLIST,
  requiredColumnNames, watchlistOptionalColumns, type ReportKind,
} from './reports';
import { ALL_COL_TYPES, COL_TYPE_HELP, COL_TYPE_LABELS, COL_TYPE_NAMES } from './filter-engine';

export type GuideTopic = { id: string; title: string; body: string[] };
export type GuideItem = { name: string; about: string };
export type GuideGroup = { id: string; title: string; items: GuideItem[] };

/** "How it works", in the order a newcomer meets the page (the app is English only, no i18n). */
export const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: 'what',
    title: 'What this page does',
    body: [
      'It turns Fidelity Portfolio_Positions CSV exports into four reports: Dividends, DRIPs, Investments and Watchlist, the same reports as the scio-examples Scala jobs.',
      'Everything is built in this browser right after the input changes. Nothing is uploaded.',
    ],
  },
  {
    id: 'data',
    title: 'Where the data comes from',
    body: [
      'At start the page loads the files kept in this browser from your last visit. While nothing is kept, it shows the sample files of the repo data/ folder, with account numbers masked to the last 4 characters.',
      'The badge next to the theme button counts the files, its tooltip says which source is shown; on wide screens the line next to the title says Repo data or Loaded files.',
    ],
  },
  {
    id: 'load',
    title: 'Load your own CSV files',
    body: [
      'The tray icon with the arrow up (Load files) picks Portfolio_Positions CSV files: they replace the shown ones. Dropping files on the page does the same over the repo data and adds them over loaded files.',
      'Add files adds to the loaded files (a file with the same name is replaced), the ✕ on a file tab of Input removes one, Repo data goes back to the data/ files and forgets the kept ones.',
      'Loaded files are kept in this browser (IndexedDB) for the next visit and shown as they are, with your real account numbers. A file that cannot be read is named in the status line, the others still load.',
    ],
  },
  {
    id: 'input',
    title: 'Input tab',
    body: [
      'Every input file as a table, one tab per file. The preamble, blank lines and the quoted disclaimers at the end are skipped; an all-accounts export is split by account.',
      'A CSV that is not a Fidelity positions export is shown with a ⚠ and not used in the reports.',
    ],
  },
  {
    id: 'output',
    title: 'Output tab: per file or per report',
    body: [
      'Output per: file shows the accounts 1, 2, ... (in file name order, like scio) and under each the four reports, plus All with the watchlists over every account.',
      'Output per: report shows the four reports first and the accounts under each; Watchlist then has All, All ETFs, All Stocks and one list per account by its scio name (Demo ROTH IRA -> Demo Roth).',
      'The reports are built in the background; a spinner sits on a report tab until it is ready.',
    ],
  },
  {
    id: 'dividends',
    title: 'Dividends',
    body: [
      'How much more each position needs so one dividend payout buys 0.001 share, then 2x, 3x and more of that. Only positions with a yield, a known payment frequency, a price, a cost and a value are listed.',
      'The rows are sorted by the first gap shown, smallest first. Every column is in the reference below.',
    ],
  },
  {
    id: 'drips',
    title: 'DRIPs and Dates after',
    body: [
      'Positions that still need more shares so one payout reinvests at least 0.001 share (a dividend reinvestment that really buys something), with the gap in dollars and in shares.',
      'The minimum is the one of the accounts app (its Positions): the cents that buy 0.001 share, rounded up, over the dividend of one payment, plus 0.001 share of margin, rounded up to 0.001 share; the dollars are those shares at the last price, rounded up to a cent.',
      'Dates after (in the toolbar while DRIPs is shown) hides the ex-dividend and payment dates that are not after that day. It is today by default, like the Scala job on the day it runs.',
    ],
  },
  {
    id: 'investments',
    title: 'Investments',
    body: [
      'How much to add to each position so its cost basis reaches round dollar targets ($2 to $100). A target column appears once some position needs at least $1, the Fidelity minimum order.',
      'The rows are sorted by the last gap shown, smallest first, then by market cap, largest first.',
    ],
  },
  {
    id: 'watchlist',
    title: 'Watchlists',
    body: [
      'The tickers of an account, or of every account (All), sorted by market cap, largest first. A position without a Sector counts as an ETF, so All ETFs and All Stocks split by it.',
      'The money market and cash-like tickers of the blacklist are left out. A few tickers are listed in both spellings (BRKB and BRK.B, TTE and NYSE:TTE).',
    ],
  },
  {
    id: 'table',
    title: 'Sort, filter, search, columns',
    body: [
      'Click a header to sort: ascending, descending, off. The badge next to a header shows the column type; a click cycles it, Shift+click goes back to the detected one.',
      'The row under the headers filters each column (grammar in the reference below), Filters hides that row, the search field keeps the rows that hold every word in any column, Columns hides columns, Clear filters resets the filters, the search and the sort.',
      'Filters, column types and hidden columns are kept per report (and for Input) in this browser; the sort is not kept.',
    ],
  },
  {
    id: 'export',
    title: 'Copy and export',
    body: [
      'Copy Tickers copies the tickers of the shown rows. The tray icon with the arrow down opens Export .csv (the shown rows in the shown order, in the scio format plus Market cap), Export .txt (the tickers) and Download all.',
      'Download all saves every report, unfiltered, in one zip with the folders and file names of scio-examples target/: dividends/1.csv, DRIPs/1.csv, investments/1.csv, watchlist/All.csv and All.txt, and so on.',
    ],
  },
  {
    id: 'warnings',
    title: 'Warnings ⚠',
    body: [
      'A file whose header lacks a column a report needs does not give an empty report: the report shows which columns are missing and its tabs get a ⚠, like the scio job that fails with the same message.',
      'A file without Market cap or Sector still gets its watchlists, with a ⚠ on the tabs and an amber notice above the rows that says what the lists lose.',
    ],
  },
  {
    id: 'scio',
    title: 'Same numbers as scio-examples',
    body: [
      'Money math uses 34 significant digits with HALF_EVEN, like Scala BigDecimal; money is printed HALF_UP to cents, shares held HALF_UP to 0.001 and shares to buy CEILING to 0.001, so a buy never falls short.',
      'The compare check of the repo builds every report from the scio-examples input files and compares it with the scio output, file by file.',
    ],
  },
  {
    id: 'theme',
    title: 'Theme and what this browser keeps',
    body: [
      'The ☀️ or 🌙 button shows the theme in use. A click moves Light, then Dark, then Auto. An A on the icon means Auto: the page follows the theme of your system (macOS, Windows, phone) and changes with it at once, without a reload. The choice is kept for this app only.',
      'The theme, the view and the table settings are kept in localStorage, the loaded files in IndexedDB of this browser.',
      'A browser that blocks storage (private mode) still shows the files; only the next visit starts from data/ again.',
    ],
  },
  {
    id: 'advice',
    title: 'Not investment advice',
    body: [
      'The reports are arithmetic over your own export at the moment it was downloaded: prices, yields and dates come from Fidelity and may have changed since. They do not say what to buy; check the numbers on Fidelity before you trade.',
    ],
  },
];

/** 2, 3, 4, ..., 40, 45 -> "2..40, 45": runs of 3 or more consecutive numbers become a range. */
export function numberList(numbers: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < numbers.length;) {
    let end = i;
    while (end + 1 < numbers.length && numbers[end + 1] === numbers[end] + 1) end += 1;
    if (end - i >= 2) parts.push(`${numbers[i]}..${numbers[end]}`);
    else for (let j = i; j <= end; j += 1) parts.push(String(numbers[j]));
    i = end + 1;
  }
  return parts.join(', ');
}

/** The numbers N of the perThreshold columns of a report. */
const THRESHOLDS: Partial<Record<ReportKind, readonly number[]>> = { investments: INVESTMENT_TARGETS, dividends: DIVIDEND_MULTIPLIERS };

function reportItems(kind: ReportKind, label: string): GuideItem[] {
  const needs: GuideItem = { name: 'Input columns it needs', about: `${requiredColumnNames(label as Parameters<typeof requiredColumnNames>[0]).join(', ')}. Without one the report shows which are missing and its tabs get a ⚠.` };
  const numbers = THRESHOLDS[kind];
  const columns = REPORT_COLUMNS[kind].map(d => ({ name: d.name, about: d.perThreshold && numbers ? `${d.about} N = ${numberList(numbers)}.` : d.about }));
  if (kind !== 'watchlist') return [needs, ...columns];
  const optional = watchlistOptionalColumns().map(o => `without ${o.name} ${o.loss}`).join('; ');
  return [
    needs,
    { name: 'Optional input columns', about: `${watchlistOptionalColumns().map(o => o.name).join(', ')}: the lists are still built, ${optional}.` },
    { name: 'Lists', about: `${COMBINED_WATCHLISTS.map(w => `${w.title} (${w.securities.join(' and ')})`).join(', ')} over every account, then one list per account.` },
    { name: 'Blacklist', about: `Left out of every watchlist: ${WATCHLIST_BLACKLIST.join(', ')} (a * matches any ending).` },
    ...columns,
  ];
}

/** The reference: the columns of each report in tab order, then the filter grammar of every column type. */
export function guideReference(): GuideGroup[] {
  return [
    ...REPORT_KINDS.map(({ kind, label }) => ({ id: kind, title: label, items: reportItems(kind, label) })),
    { id: 'filters', title: 'Filter grammar', items: ALL_COL_TYPES.map(t => ({ name: `${COL_TYPE_LABELS[t]} ${COL_TYPE_NAMES[t]}`, about: COL_TYPE_HELP[t] })) },
  ];
}

/** The words of a query, lower case; an empty query has none and matches everything. */
export const queryWords = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/** The texts hold every word of the query, in any order and case, inside words too. */
export function matches(words: readonly string[], texts: ReadonlyArray<string | undefined>): boolean {
  if (!words.length) return true;
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}

/** What the Guide shows for a query: the matching topics, and the groups with their matching items (empty groups dropped). */
export function filterGuide(query: string, topics: GuideTopic[] = GUIDE_TOPICS, groups: GuideGroup[] = guideReference()): { topics: GuideTopic[]; groups: GuideGroup[] } {
  const words = queryWords(query);
  return {
    topics: topics.filter(t => matches(words, [t.title, ...t.body])),
    groups: groups.map(g => ({ ...g, items: g.items.filter(i => matches(words, [g.title, i.name, i.about])) })).filter(g => g.items.length),
  };
}
