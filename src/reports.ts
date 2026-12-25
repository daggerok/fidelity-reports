/// <reference lib="esnext" />
// Fidelity portfolio-position exports -> the four reports of scio-examples (Main.scala runs
// BuildFidelityAccountsWatchlistScioApp, ...InvestmentsScioApp, ...DividendsScioApp, ...DRIPsScioApp).
// Pure code, no DOM: the web worker runs it in the background and `bun test` checks it.
// Money math uses decimal.js with 34 significant digits and HALF_EVEN, the MathContext of
// Scala's BigDecimal (DECIMAL128), so every printed cent matches the Scala output.
import Decimal from 'decimal.js';

const D = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 60 });
type Dec = InstanceType<typeof D>;

const ZERO = new D(0);

// ---- reading files --------------------------------------------------------------------

/** Same quote-aware split as Commons.CsvSplit: a comma followed by an even number of quotes. */
const CSV_SPLIT = /,(?=(?:[^"]*"[^"]*")*[^"]*$)/;

export function normalizeRow(row: string): string {
  return row.replace(/﻿/g, '').trim();
}

export function isFidelityHeaderRow(row: string): boolean {
  return normalizeRow(row).toLowerCase().startsWith('account number,');
}

/** Java String.split drops trailing empty strings; the Scala length checks depend on it. */
function javaSplit(row: string): string[] {
  const parts = row.split(CSV_SPLIT);
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  if (parts.length === 1 && parts[0] === '') return [''];
  return parts;
}

/** Commons.splitRow: split, trim, drop every quote. */
export function splitRow(row: string): string[] {
  return javaSplit(row).map(part => part.trim().replace(/"/g, ''));
}

export type FidelitySchema = {
  commas: number;
  symbol: number;
  costBasisTotal: number;
  currentValue: number;
  lastPrice: number;
  distYield: number;
  paymentFrequency: number;
  marketCap: number;
  exDate: number;
  payDate: number;
  sector: number;
  quantity: number;
  estAnnualIncome: number;
};

export function schemaFromHeader(headerRow: string): FidelitySchema {
  const headers = javaSplit(normalizeRow(headerRow)).map(h => h.trim().replace(/"/g, ''));
  const col = (name: string): number => {
    const exact = headers.indexOf(name);
    return exact >= 0 ? exact : headers.findIndex(h => h.toLowerCase() === name.toLowerCase());
  };
  const col2 = (preferred: string, fallback: string): number => {
    const p = col(preferred);
    return p >= 0 ? p : col(fallback);
  };
  return {
    commas: Math.max(headers.length - 1, 0),
    symbol: col('Symbol'),
    costBasisTotal: col('Cost basis total'),
    currentValue: col('Current value'),
    lastPrice: col('Last price'),
    distYield: col2('Dist. rate', 'Dist. yield'),
    paymentFrequency: col('Payment frequency'),
    marketCap: col('Market cap'),
    exDate: col('Ex-date'),
    payDate: col('Pay date'),
    sector: col('Sector'),
    quantity: col('Quantity'),
    estAnnualIncome: col('Est. annual income'),
  };
}

/** One account of one imported Fidelity export: the header line and the account's own lines. */
export type Account = {
  id: string;
  fileName: string;
  number: string;
  name: string;
  header: string;
  lines: string[];
};

/** Lines like Beam's TextIO reads them: \n, \r\n and \r all end a line. */
export function textLines(text: string): string[] {
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The accounts inside a Fidelity positions export (one file per account, or an all-accounts file).
 * Null when the file has no Fidelity header row. Lines that do not reach the Symbol column
 * (blank lines, the quoted disclaimers at the end) belong to no account: every report drops them anyway.
 */
export function readFidelityAccounts(fileName: string, text: string): Account[] | null {
  const lines = textLines(text);
  const header = lines.find(isFidelityHeaderRow);
  if (header === undefined) return null;
  const schema = schemaFromHeader(header);
  const nameIndex = javaSplit(normalizeRow(header)).findIndex(h => h.trim().replace(/"/g, '').toLowerCase() === 'account name');
  const accounts = new Map<string, Account>();
  for (const raw of lines) {
    const row = raw.trim();
    if (!row || isFidelityHeaderRow(row)) continue;
    const parts = splitRow(row);
    // without a Symbol column keep every multi-field row: the reports then name the missing column instead of staying empty
    if (schema.symbol < 0 ? parts.length < 2 : parts.length <= schema.symbol) continue;
    const number = parts[0];
    let account = accounts.get(number);
    if (!account) {
      const name = nameIndex >= 0 && parts.length > nameIndex && parts[nameIndex] ? parts[nameIndex] : number;
      account = { id: `${fileName}#${number}`, fileName, number, name, header, lines: [] };
      accounts.set(number, account);
    }
    account.lines.push(row);
  }
  return Array.from(accounts.values());
}

// ---- Commons helpers --------------------------------------------------------------------

const DECIMAL_TEXT = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

/** BigDecimal(text) or null when Java would throw. */
export function parseDecimal(text: string): Dec | null {
  return DECIMAL_TEXT.test(text) ? new D(text) : null;
}

export function parseMoney(raw: string | undefined, fallback: Dec = ZERO): Dec {
  if (raw == null || raw.trim() === '') return fallback;
  return parseDecimal(raw.trim().replace(/\$/g, '').replace(/,/g, '')) ?? fallback;
}

/** BigDecimalOps.toMoney + toString: two decimals, HALF_UP. */
export function money(value: Dec): string {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function isExcludedTicker(ticker: string): boolean {
  const t = ticker.trim();
  return t === '' || t === 'SPAXX' || t === 'Pending activity';
}

/** Mega cap ($401.47B) -> 401.47B */
export function formatMarketCap(raw: string | undefined): string {
  if (raw == null || raw === '' || raw === '--') return '';
  const start = raw.indexOf('($');
  const end = raw.indexOf(')');
  if (start !== -1 && end !== -1) return raw.substring(start + 2, end).trim();
  return raw.trim();
}

const CAP_SCALE: Record<string, string> = { t: '1000000000000', b: '1000000000', m: '1000000' };

export function parseMarketCap(raw: string | undefined): number {
  const content = formatMarketCap(raw);
  if (content === '') return 0;
  const suffix = content[content.length - 1].toLowerCase();
  const value = parseDecimal(content.slice(0, -1));
  if (!value) return 0;
  const scaled = CAP_SCALE[suffix] ? value.times(CAP_SCALE[suffix]) : value;
  return scaled.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber();
}

/**
 * Commons.activeColumnLabels: walk the ordered labels, keep active ones, stop after the first kept
 * column without a zero (columns to its right would only repeat zeros); inactive ones are skipped.
 */
export function activeColumnLabels(ordered: string[], info: Map<string, [boolean, boolean]>): Set<string> {
  const kept: string[] = [];
  for (const label of ordered) {
    const [hasActive, hasAnyZero] = info.get(label) ?? [false, false];
    if (hasActive) {
      kept.push(label);
      if (!hasAnyZero) break;
    }
  }
  return new Set(kept);
}

/** Header -> schema, the trimmed data lines (no header), split. Throws like the Scala job when there is no header. */
function parsedRows(account: Account, report: string): { schema: FidelitySchema; rows: string[][] } {
  if (!isFidelityHeaderRow(account.header)) throw new Error(`Fidelity header row not found; cannot determine column indices (${report}).`);
  const schema = schemaFromHeader(account.header);
  const rows = account.lines
    .map(line => line.trim())
    .filter(line => line !== '' && !isFidelityHeaderRow(line))
    .map(splitRow);
  return { schema, rows };
}

/** Columns each report cannot work without: [header name, resolved index] (BuildFidelity*ScioApp.requiredColumns). */
const REQUIRED_COLUMNS: Record<'Investments' | 'Dividends' | 'DRIPs' | 'Watchlist', (s: FidelitySchema) => [string, number][]> = {
  Investments: s => [['Symbol', s.symbol], ['Cost basis total', s.costBasisTotal], ['Current value', s.currentValue], ['Last price', s.lastPrice], ['Market cap', s.marketCap]],
  Dividends: s => [['Symbol', s.symbol], ['Dist. rate (or Dist. yield)', s.distYield], ['Payment frequency', s.paymentFrequency], ['Last price', s.lastPrice], ['Cost basis total', s.costBasisTotal], ['Current value', s.currentValue]],
  // Pay date is optional
  DRIPs: s => [['Symbol', s.symbol], ['Current value', s.currentValue], ['Last price', s.lastPrice], ['Dist. rate (or Dist. yield)', s.distYield], ['Payment frequency', s.paymentFrequency], ['Ex-date', s.exDate]],
  // Market cap and Sector are optional (no market cap, counted as an ETF)
  Watchlist: s => [['Symbol', s.symbol]],
};

/**
 * Commons.requireColumns: a report whose header lacks a required column fails with every missing name,
 * instead of dropping every row and showing an empty report.
 */
export function requireColumns(report: keyof typeof REQUIRED_COLUMNS, schema: FidelitySchema): void {
  const missing = REQUIRED_COLUMNS[report](schema).filter(([, index]) => index < 0).map(([name]) => name);
  if (missing.length) throw new Error(`Fidelity header is missing required column(s) for ${report}: ${missing.join(', ')}.`);
}

/**
 * Columns the watchlist works without, at a cost: [header name, resolved index, what the lists lose without it]
 * (BuildFidelityAccountsWatchlistScioApp.optionalColumns). Without Market cap every ticker has market cap 0,
 * without Sector every ticker counts as an ETF.
 */
const WATCHLIST_OPTIONAL_COLUMNS = (s: FidelitySchema): [string, number, string][] => [
  ['Market cap', s.marketCap, 'no ticker has a market cap, so the lists are not sorted by market cap'],
  ['Sector', s.sector, 'every ticker counts as an ETF'],
];

/** The warning for a file whose header lacks Market cap or Sector (same text as the scio WARN line); null when both are there. */
export function watchlistWarning(fileName: string, headerRow: string): string | null {
  const missing = WATCHLIST_OPTIONAL_COLUMNS(schemaFromHeader(headerRow)).filter(([, index]) => index < 0);
  if (!missing.length) return null;
  return `Fidelity header of ${fileName} is missing optional column(s) for Watchlist: ${missing.map(([name]) => name).join(', ')}. `
    + `The watchlists are still built, but ${missing.map(([, , loss]) => loss).join(' and ')}.`;
}

/** One warning per file of the accounts (an all-accounts file holds several accounts with one header), in account order. */
export function watchlistWarnings(accounts: Account[]): string[] {
  const byFile = new Map<string, string | null>();
  for (const a of accounts) if (!byFile.has(a.fileName)) byFile.set(a.fileName, watchlistWarning(a.fileName, a.header));
  return Array.from(byFile.values()).filter((w): w is string => w !== null);
}

/** Stable sort that keeps input order for ties (Beam gives no tie order, the comparison treats ties as a set). */
function sortBy<T>(items: T[], compare: (a: T, b: T) => number): T[] {
  return items.map((item, i) => ({ item, i })).sort((a, b) => compare(a.item, b.item) || a.i - b.i).map(x => x.item);
}

export type ReportTable = {
  columns: string[];
  rows: string[][];
  /** Trailing columns the app adds that the scio output does not have (Market cap of dividends and DRIPs). */
  extra?: number;
};

/**
 * One output column of a report: its header, what it holds (the Guide reads it), perThreshold = one column per target or
 * multiplier, N in the name is the number (`$N Diff` -> `$5 Diff`); consecutive perThreshold columns repeat as a group per
 * number; extra = a column the app adds that the scio output does not have (left out of Download all).
 */
export type ColumnDef = { name: string; about: string; perThreshold?: true; extra?: true };

const SYMBOL_COLUMN: ColumnDef = { name: 'Symbol', about: 'The ticker of the position (Symbol of the export).' };
const MARKET_CAP_ABOUT = 'Market cap of the company or fund from the export (Mega cap ($5.56T) -> 5.56T); blank when the export has none (ETFs, funds).';

/** The output columns of every report, in table order: the reports build their headers from it and the Guide lists it. */
export const REPORT_COLUMNS: Record<ReportKind, ColumnDef[]> = {
  dividends: [
    SYMBOL_COLUMN,
    { name: 'Yield %', about: 'Dist. rate (or Dist. yield) of the export: the yearly distribution as a percent of the price.' },
    { name: 'Value $', about: 'Current value of the position.' },
    { name: '0.001 Costs $', about: 'The price of 0.001 share: Last price x 0.001.' },
    { name: 'Baseline $', about: 'The smaller of Current value and Cost basis total.' },
    { name: 'Shares', about: 'Shares held: Current value / Last price, HALF_UP to 0.001.' },
    { name: 'Nx Diff $', about: 'Money to add so one payout buys N x 0.001 share: N x 0.001 x Last price x payments per year / yield - Current value, never below 0. Shown from the first N with a gap, up to the first N where every position has one.', perThreshold: true },
    { name: 'Nx Diff Shares', about: 'The same gap in shares to buy: Nx Diff $ / Last price, CEILING to 0.001, so a buy never falls short.', perThreshold: true },
    { name: 'Market cap', about: `${MARKET_CAP_ABOUT} Added by this app, not in the scio output.`, extra: true },
  ],
  drips: [
    SYMBOL_COLUMN,
    { name: 'Yield %', about: 'Dist. rate (or Dist. yield) of the export: the yearly distribution as a percent of the price.' },
    { name: 'Value $', about: 'Current value of the position.' },
    { name: 'Minimal DRIP $', about: 'Minimal DRIP Shares x Last price, rounded up to a cent.' },
    { name: 'Amount Needed $', about: 'Amount Needed Shares x Last price, rounded up to a cent.' },
    { name: 'Value Shares', about: 'Shares held: Quantity of the export (without it Value $ / Last price), HALF_UP to 0.001.' },
    { name: 'Minimal DRIP Shares', about: 'The fewest shares whose next payout reinvests 0.001 share, the rule of the accounts app: cash = Last price x 0.001 rounded up to a cent; cash / dividend per payment + 0.001 share of margin, rounded up to 0.001. The dividend per payment is Est. annual income / Quantity / payments per year when Est. annual income is at least $1, else Last price x yield / payments per year.' },
    { name: 'Amount Needed Shares', about: 'Shares to buy: the unrounded need of Minimal DRIP Shares - Value Shares, rounded up to 0.001. Only positions with a gap are listed.' },
    { name: 'Frequency', about: 'Payment frequency of the export: Annually, Semi-annually, Quarterly, Monthly or Weekly (52 payments a year; other values are skipped).' },
    { name: 'Payments/Year', about: 'Payouts per year: 01, 02, 04 or 12. The rows are sorted by it, most first, then by Minimal DRIP $.' },
    { name: 'Ex. Dividend Date', about: 'Ex-date of the export, shown only when it is after Dates after (today by default).' },
    { name: 'Payment Date', about: 'Pay date of the export, shown only when it is after Dates after (today by default).' },
    { name: 'Market cap', about: `${MARKET_CAP_ABOUT} Added by this app, not in the scio output.`, extra: true },
  ],
  investments: [
    SYMBOL_COLUMN,
    { name: 'Current $', about: 'Current value of the position.' },
    { name: 'Costs $', about: 'Cost basis total: the money put into the position.' },
    { name: 'Shares', about: 'Shares held: Current $ / Last price, HALF_UP to 0.001.' },
    { name: 'Market cap', about: MARKET_CAP_ABOUT },
    { name: '$N Diff', about: 'Money to add so Costs $ reaches $N: N - Costs $, never below 0. Shown from the first target where some position needs at least $1 (the Fidelity minimum order), up to the first target where every position needs money. Positions with costs of $100 or more are left out.', perThreshold: true },
    { name: '$N Shares Diff', about: 'The same gap in shares to buy: $N Diff / Last price, CEILING to 0.001.', perThreshold: true },
  ],
  watchlist: [
    SYMBOL_COLUMN,
    { name: 'Market cap', about: `${MARKET_CAP_ABOUT} The list is sorted by it, largest first.` },
  ],
};

/** The header of a report: the fixed columns, and each perThreshold group once per number, in order. */
export function reportColumns(kind: ReportKind, numbers: number[]): string[] {
  const defs = REPORT_COLUMNS[kind];
  const out: string[] = [];
  for (let i = 0; i < defs.length;) {
    if (!defs[i].perThreshold) { out.push(defs[i].name); i += 1; continue; }
    let end = i;
    while (end < defs.length && defs[end].perThreshold) end += 1;
    const group = defs.slice(i, end);
    for (const n of numbers) for (const d of group) out.push(d.name.replace('N', String(n)));
    i = end;
  }
  return out;
}

/** The label of target or multiplier n: the first perThreshold column of the report with N filled in. */
function thresholdLabel(kind: ReportKind, n: number): string {
  return (REPORT_COLUMNS[kind].find(d => d.perThreshold)?.name ?? 'N').replace('N', String(n));
}

/** How many trailing columns the app adds to a report (ReportTable.extra). */
function extraColumns(kind: ReportKind): number {
  return REPORT_COLUMNS[kind].filter(d => d.extra).length;
}

/** The input columns a report cannot work without (the Guide lists them; a missing one fails the report). */
export function requiredColumnNames(report: keyof typeof REQUIRED_COLUMNS): string[] {
  return REQUIRED_COLUMNS[report](schemaFromHeader('')).map(([name]) => name);
}

/** The input columns the watchlist works without, and what the lists lose without each. */
export function watchlistOptionalColumns(): { name: string; loss: string }[] {
  return WATCHLIST_OPTIONAL_COLUMNS(schemaFromHeader('')).map(([name, , loss]) => ({ name, loss }));
}

/** Fractional shares, 3 decimals, rounded like scio (current shares HALF_UP, shares to buy CEILING; 0 -> 0.000). */
function shares(value: Dec, lastPrice: Dec, rounding: Decimal.Rounding): string {
  if (!value.gt(0) || !lastPrice.gt(0)) return '0.000';
  return value.div(lastPrice).toDecimalPlaces(3, rounding).toFixed(3);
}

/** Market cap as the reports print it (Mega cap ($5.56T) -> 5.56T), blank when the row has no such column. */
function marketCapOf(parts: string[], idx: FidelitySchema): string {
  return idx.marketCap >= 0 && parts.length > idx.marketCap ? formatMarketCap(parts[idx.marketCap].trim()) : '';
}

// ---- watchlist ----------------------------------------------------------------------------

export type Security = 'Stock' | 'ETF';

const TICKER_ALIASES: Record<string, string[]> = {
  BRKB: ['BRKB', 'BRK.B'], 'BRK.B': ['BRKB', 'BRK.B'],
  TTE: ['TTE', 'NYSE:TTE'], 'NYSE:TTE': ['TTE', 'NYSE:TTE'],
  BNS: ['BNS', 'NYSE:BNS'], 'NYSE:BNS': ['BNS', 'NYSE:BNS'],
  PTC: ['PTC', 'NASDAQ:PTC'], 'NASDAQ:PTC': ['PTC', 'NASDAQ:PTC'],
  OR: ['OR', 'NYSE:OR'], 'NYSE:OR': ['OR', 'NYSE:OR'],
  MC: ['MC', 'NYSE:MC'], 'NYSE:MC': ['MC', 'NYSE:MC'],
  AMP: ['AMP', 'NYSE:AMP'], 'NYSE:AMP': ['AMP', 'NYSE:AMP'],
};

/** Commons.watchlistBlacklist: removed from every watchlist; a rule ending with * is a prefix (SPAXX, SPAXX**). */
export const WATCHLIST_BLACKLIST = ['SPAXX*', 'SGOV'];

export function isWatchlistBlacklisted(ticker: string): boolean {
  const t = ticker.trim();
  return WATCHLIST_BLACKLIST.some(rule => (rule.endsWith('*') ? t.startsWith(rule.slice(0, -1)) : t === rule));
}

function securityOf(sector: string): Security {
  const s = sector == null || sector.trim() === '' ? '--' : sector.trim();
  return s === '--' ? 'ETF' : 'Stock';
}

/** Watchlist over one or more accounts: tickers by market cap, largest first. Columns: Symbol, Market cap. */
export function watchlistReport(accounts: Account[], securities: Security[]): ReportTable {
  const seen = new Map<string, { cap: number; capText: string }>();
  for (const account of accounts) {
    const { schema: idx, rows } = parsedRows(account, 'Watchlist');
    requireColumns('Watchlist', idx);
    for (const parts of rows) {
      if (parts.length <= idx.symbol) continue;
      if (parts.length < idx.commas && parts.length <= Math.max(idx.marketCap, idx.sector)) continue;
      const sector = idx.sector >= 0 && parts.length > idx.sector ? parts[idx.sector] : '--';
      if (!securities.includes(securityOf(sector))) continue;
      const ticker = parts[idx.symbol].trim();
      if (!/^[A-Z0-9.:]+$/.test(ticker) || isWatchlistBlacklisted(ticker)) continue;
      const capRaw = idx.marketCap >= 0 && parts.length > idx.marketCap ? parts[idx.marketCap] : '';
      const cap = parseMarketCap(capRaw);
      for (const t of TICKER_ALIASES[ticker] ?? [ticker]) {
        if (!seen.has(t)) seen.set(t, { cap, capText: formatMarketCap(capRaw) });
      }
    }
  }
  const sorted = sortBy(Array.from(seen.entries()), (a, b) => b[1].cap - a[1].cap);
  return { columns: reportColumns('watchlist', []), rows: sorted.map(([t, v]) => [t, v.capText]) };
}

// ---- investments ----------------------------------------------------------------------

/** The dollar targets of Investments: $2..$40, then $45..$100 by 5 (one `$N Diff` column each). */
export const INVESTMENT_TARGETS: number[] = [
  ...Array.from({ length: 39 }, (_, i) => i + 2),
  45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100,
];
const INVESTMENT_THRESHOLDS: [string, Dec][] = INVESTMENT_TARGETS.map(n => [thresholdLabel('investments', n), new D(n)]);

const MIN_FIDELITY_ORDER = new D('1.00');

export function investmentsReport(account: Account): ReportTable {
  const { schema: idx, rows } = parsedRows(account, 'Investments');
  requireColumns('Investments', idx);
  const positions: { ticker: string; currentValue: Dec; costBasis: Dec; lastPrice: Dec; rawCap: string; diffs: Map<string, Dec> }[] = [];
  for (const parts of rows) {
    if (parts.length <= idx.symbol || parts.length <= idx.marketCap || parts.length <= idx.costBasisTotal || parts.length <= idx.currentValue
      || parts.length <= idx.lastPrice) continue;
    const ticker = parts[idx.symbol].trim();
    if (ticker === 'SPAXX**' || isExcludedTicker(ticker)) continue;
    const costBasis = parseMoney(parts[idx.costBasisTotal]);
    const currentValue = parseMoney(parts[idx.currentValue]);
    const lastPrice = parseMoney(parts[idx.lastPrice]);
    const diffs = new Map(INVESTMENT_THRESHOLDS.map(([label, target]) => [label, D.max(target.minus(costBasis), ZERO)]));
    if (Array.from(diffs.values()).every(v => v.isZero())) continue;
    positions.push({ ticker, currentValue, costBasis, lastPrice, rawCap: parts[idx.marketCap].trim(), diffs });
  }

  const labels = INVESTMENT_THRESHOLDS.map(([label]) => label);
  let active = new Set<string>();
  if (positions.length) {
    const info = new Map<string, [boolean, boolean]>();
    for (const label of labels) {
      const values = positions.map(p => p.diffs.get(label) ?? ZERO);
      info.set(label, [values.some(v => v.gte(MIN_FIDELITY_ORDER)), values.some(v => v.isZero())]);
    }
    active = activeColumnLabels(labels, info);
  }
  const activeLabels = labels.filter(l => active.has(l));
  const lastActive = activeLabels[activeLabels.length - 1] ?? '';
  const body = positions.map(p => ({
    cap: parseMarketCap(p.rawCap),
    key: p.diffs.get(lastActive) ?? ZERO,
    // every $N Diff is followed by $N Shares Diff: the fewest shares (CEILING to 0.001) that bring Costs to at least $N
    row: [p.ticker, money(p.currentValue), money(p.costBasis), shares(p.currentValue, p.lastPrice, Decimal.ROUND_HALF_UP), formatMarketCap(p.rawCap),
      ...activeLabels.flatMap(l => { const diff = p.diffs.get(l) ?? ZERO; return [money(diff), shares(diff, p.lastPrice, Decimal.ROUND_CEIL)]; })],
  }));
  const sorted = sortBy(body, (a, b) => a.key.comparedTo(b.key) || b.cap - a.cap);
  const columns = reportColumns('investments', INVESTMENT_THRESHOLDS.filter(([l]) => active.has(l)).map(([, n]) => n.toNumber()));
  return { columns, rows: sorted.map(x => x.row) };
}

// ---- dividends ----------------------------------------------------------------------------

/** The multipliers of Dividends (one `Nx Diff $` column each). */
export const DIVIDEND_MULTIPLIERS: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000, 30000, 50000, 100000];
const DIVIDEND_THRESHOLDS: [string, Dec][] = DIVIDEND_MULTIPLIERS.map(n => [thresholdLabel('dividends', n), new D(n)]);

const DIVIDEND_FREQUENCY: Record<string, string> = { annually: '1.0', 'semi-annually': '2.0', quarterly: '4.0', monthly: '12.0', weekly: '52.0' };

function parsePercent(raw: string): Dec | null {
  return parseDecimal(raw.trim().replace(/%/g, '').replace(/,/g, ''));
}

export function dividendsReport(account: Account): ReportTable {
  const { schema: idx, rows } = parsedRows(account, 'Dividends');
  requireColumns('Dividends', idx);
  const positions: { symbol: string; yieldPercent: Dec; currentValue: Dec; lastPrice: Dec; minValue: Dec; baseValue: Dec; diffs: Map<string, Dec>; cap: string }[] = [];
  for (const parts of rows) {
    if (parts.length <= idx.symbol || parts.length <= idx.distYield || parts.length <= idx.paymentFrequency
      || parts.length <= idx.lastPrice || parts.length <= idx.costBasisTotal || parts.length <= idx.currentValue) continue;
    const yieldPercent = parsePercent(parts[idx.distYield]);
    if (!yieldPercent || !yieldPercent.gt(0)) continue;
    const frequencyText = DIVIDEND_FREQUENCY[parts[idx.paymentFrequency].trim().toLowerCase()];
    if (!frequencyText) continue;
    const frequency = new D(frequencyText);
    const lastPrice = parseMoney(parts[idx.lastPrice]);
    if (!lastPrice.gt(0)) continue;
    const ticker = parts[idx.symbol].trim();
    if (isExcludedTicker(ticker)) continue;
    const costBasis = parseMoney(parts[idx.costBasisTotal]);
    const currentValue = parseMoney(parts[idx.currentValue]);
    if (costBasis.isZero() || currentValue.isZero()) continue;
    const minValue = lastPrice.times('0.001');
    const neededValue = minValue.times(frequency).div(yieldPercent.div('100.0'));
    const diffs = new Map(DIVIDEND_THRESHOLDS.map(([label, multiplier]) => [label, D.max(neededValue.times(multiplier).minus(currentValue), ZERO)]));
    if (Array.from(diffs.values()).every(v => v.isZero())) continue;
    positions.push({ symbol: ticker, yieldPercent, currentValue, lastPrice, minValue, baseValue: D.min(currentValue, costBasis), diffs, cap: marketCapOf(parts, idx) });
  }

  const labels = DIVIDEND_THRESHOLDS.map(([label]) => label);
  let active = new Set<string>();
  if (positions.length) {
    const info = new Map<string, [boolean, boolean]>();
    for (const label of labels) {
      const values = positions.map(p => p.diffs.get(label) ?? ZERO);
      info.set(label, [values.some(v => v.gt(0)), values.some(v => v.isZero())]);
    }
    active = activeColumnLabels(labels, info);
  }
  const activeLabels = labels.filter(l => active.has(l));
  const firstActive = activeLabels[0] ?? '';
  const body = positions.map(p => ({
    key: p.diffs.get(firstActive) ?? ZERO,
    // every Nx Diff $ is followed by Nx Diff Shares: the shares to buy (CEILING to 0.001) to close that gap
    row: [p.symbol, money(p.yieldPercent), money(p.currentValue), money(p.minValue), money(p.baseValue), shares(p.currentValue, p.lastPrice, Decimal.ROUND_HALF_UP),
      ...activeLabels.flatMap(l => { const diff = p.diffs.get(l) ?? ZERO; return [money(diff), shares(diff, p.lastPrice, Decimal.ROUND_CEIL)]; }), p.cap],
  }));
  const sorted = sortBy(body, (a, b) => a.key.comparedTo(b.key));
  const columns = reportColumns('dividends', DIVIDEND_THRESHOLDS.filter(([l]) => active.has(l)).map(([, n]) => n.toNumber()));
  return { columns, rows: sorted.map(x => x.row), extra: extraColumns('dividends') };
}

// ---- DRIPs ------------------------------------------------------------------------------

export function parseFrequency(raw: string): [string, Dec] | null {
  switch (raw.trim().toLowerCase()) {
    case 'annually': case 'annual': return ['Annually', new D('1.0')];
    case 'semi-annually': case 'semi-annual': case 'semiannually': case 'semi annually': return ['Semi-annually', new D('2.0')];
    case 'quarterly': return ['Quarterly', new D('4.0')];
    case 'monthly': return ['Monthly', new D('12.0')];
    case 'weekly': return ['Weekly', new D('52.0')];
    default: return null;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Fidelity `MMM-dd-yyyy` (Sep-10-2026) -> ISO yyyy-MM-dd, null when it is not a date. */
export function parseFidelityDate(raw: string | undefined): string | null {
  const m = /^([A-Z][a-z]{2})-(\d{2})-(\d{4})$/.exec((raw ?? '').trim());
  if (!m) return null;
  const month = MONTHS.indexOf(m[1]) + 1;
  const day = Number(m[2]);
  if (month === 0 || day < 1 || day > 31) return null;
  // Java's SMART resolver moves 29-31 past the month end to the last day of the month.
  const last = new Date(Date.UTC(Number(m[3]), month, 0)).getUTCDate();
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** Today in the local time zone as yyyy-MM-dd (LocalDate.now()). */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** The smallest piece DRIP buys (Fidelity reinvests to 3 decimal places), also the margin on top of the need. */
const DRIP_STEP = new D('0.001');

/** An optional number cell (Quantity, Est. annual income): $ and commas dropped; null when absent, blank or not a number. */
function optionalNumber(parts: string[], index: number): Dec | null {
  if (index < 0 || parts.length <= index) return null;
  return parseDecimal(parts[index].trim().replace(/\$/g, '').replace(/,/g, ''));
}

export type DripInput = { lastPrice: Dec; yieldPercent: Dec; ppy: Dec; currentValue: Dec; quantity: Dec | null; estAnnualIncome: Dec | null };
export type DripMath = { held: Dec; perPayment: Dec; cash: Dec; need: Dec; minimalShares: Dec; minimalDrip: Dec; gap: Dec; neededShares: Dec; needed: Dec };

/**
 * One DRIP minimum everywhere (owner 2026-12-08, FIN4 answer a): the rule of the accounts app (Positions Min. DRIP and
 * DRIP, accounts PR 596), the same steps as scio-examples' DripPosition, exact decimals so both print the same cents.
 * D = the dividend per share of one payment: the export has no dividend amount, so Est. annual income / Quantity /
 * payments a year when Quantity is above 0 and Est. annual income is at least $1 (Fidelity rounds income to cents, so
 * below $1 it is too coarse), else Last price x Dist. rate / 100 / payments a year.
 * cash = Last price x 0.001 up to a cent; need = cash / D + 0.001; Minimal DRIP Shares = need up to 0.001, Minimal DRIP $
 * = those shares x price up to a cent; Amount Needed Shares = need - held up to 0.001, Amount Needed $ = those shares x
 * price up to a cent. held = Quantity, else Current value / Last price. Null: no price or no D (no line).
 */
export function dripMath({ lastPrice, yieldPercent, ppy, currentValue, quantity, estAnnualIncome }: DripInput): DripMath | null {
  if (!lastPrice.gt(0)) return null;
  const fromIncome = quantity && quantity.gt(0) && estAnnualIncome && estAnnualIncome.gte(1) ? estAnnualIncome.div(quantity).div(ppy) : null;
  const perPayment = fromIncome ?? (yieldPercent.gt(0) ? lastPrice.times(yieldPercent).div(100).div(ppy) : null);
  if (!perPayment || !perPayment.gt(0)) return null;
  const held = quantity ?? currentValue.div(lastPrice);
  const cash = lastPrice.times(DRIP_STEP).toDecimalPlaces(2, Decimal.ROUND_CEIL);
  const need = cash.div(perPayment).plus(DRIP_STEP);
  const toBuy = (shares: Dec): Dec => shares.times(lastPrice).toDecimalPlaces(2, Decimal.ROUND_CEIL);
  const minimalShares = need.toDecimalPlaces(3, Decimal.ROUND_CEIL);
  const gap = need.minus(held);
  const neededShares = gap.gt(0) ? gap.toDecimalPlaces(3, Decimal.ROUND_CEIL) : ZERO;
  return { held, perPayment, cash, need, minimalShares, minimalDrip: toBuy(minimalShares), gap, neededShares, needed: toBuy(neededShares) };
}

/**
 * Positions that still need more shares so one dividend payout reinvests at least 0.001 share (dripMath).
 * Date columns show only dates strictly after `runDate` (yyyy-MM-dd), like the Scala job run on that day.
 */
export function dripsReport(account: Account, runDate: string = todayIso()): ReportTable {
  const { schema: idx, rows } = parsedRows(account, 'DRIPs');
  requireColumns('DRIPs', idx);
  const out: { ppy: Dec; minimalDrip: Dec; line: string; row: string[] }[] = [];
  for (const parts of rows) {
    if (parts.length <= idx.symbol || parts.length <= idx.currentValue || parts.length <= idx.lastPrice
      || parts.length <= idx.distYield || parts.length <= idx.paymentFrequency || parts.length <= idx.exDate) continue;
    const ticker = parts[idx.symbol].trim();
    if (isExcludedTicker(ticker)) continue;
    const yieldPercent = parsePercent(parts[idx.distYield]);
    if (!yieldPercent || !yieldPercent.gt(0)) continue;
    const frequency = parseFrequency(parts[idx.paymentFrequency]);
    if (!frequency) continue;
    const [frequencyLabel, ppy] = frequency;
    const lastPrice = parseDecimal(parts[idx.lastPrice].trim().replace(/\$/g, '').replace(/,/g, ''));
    if (!lastPrice || !lastPrice.gt(0)) continue;
    const ex = parseFidelityDate(parts[idx.exDate]);
    if (!ex) continue;
    let payRaw = idx.payDate >= 0 && parts.length > idx.payDate ? parts[idx.payDate].trim() : '';
    if (payRaw === '--') payRaw = '';
    const pay = parseFidelityDate(payRaw);
    const currentValue = parseMoney(parts[idx.currentValue]);
    const drip = dripMath({
      lastPrice, yieldPercent, ppy, currentValue,
      quantity: optionalNumber(parts, idx.quantity), estAnnualIncome: optionalNumber(parts, idx.estAnnualIncome),
    });
    if (!drip || !drip.gap.gt(0)) continue;
    const future = (iso: string | null): string => (iso && iso > runDate ? iso : '');
    const row = [
      ticker, money(yieldPercent), money(currentValue), money(drip.minimalDrip), money(drip.needed),
      drip.held.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3), drip.minimalShares.toFixed(3), drip.neededShares.toFixed(3),
      frequencyLabel, String(ppy.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()).padStart(2, '0'),
      future(ex), future(pay),
    ];
    out.push({ ppy, minimalDrip: drip.minimalDrip, line: row.join(','), row: [...row, marketCapOf(parts, idx)] });
  }
  // Payments/Year most first, then Minimal DRIP $ (whole cents, so ties happen), then the scio line, like scio's sort
  const byLine = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const sorted = sortBy(out, (a, b) => b.ppy.comparedTo(a.ppy) || a.minimalDrip.comparedTo(b.minimalDrip) || byLine(a.line, b.line));
  return {
    columns: reportColumns('drips', []),
    rows: sorted.map(x => x.row),
    extra: extraColumns('drips'),
  };
}

// ---- all reports ----------------------------------------------------------------------------

export type ReportKind = 'dividends' | 'drips' | 'investments' | 'watchlist';

/** The four reports in the order of the output tabs; folder = the scio-examples target/ folder. */
export const REPORT_KINDS: { kind: ReportKind; label: string; folder: string }[] = [
  { kind: 'dividends', label: 'Dividends', folder: 'dividends' },
  { kind: 'drips', label: 'DRIPs', folder: 'DRIPs' },
  { kind: 'investments', label: 'Investments', folder: 'investments' },
  { kind: 'watchlist', label: 'Watchlist', folder: 'watchlist' },
];

/** Ids of the three watchlists over every account (scio target/watchlist/All, All ETFs, All Stocks). */
export const COMBINED_WATCHLISTS: { id: string; title: string; securities: Security[] }[] = [
  { id: 'all', title: 'All', securities: ['Stock', 'ETF'] },
  { id: 'all-etfs', title: 'All ETFs', securities: ['ETF'] },
  { id: 'all-stocks', title: 'All Stocks', securities: ['Stock'] },
];

/** Watchlist file name of an account like scio-examples names it: "Demo ROTH IRA" -> "Demo Roth". */
export function watchlistName(accountName: string): string {
  return accountName.replace(/\s+ROTH IRA$/i, ' Roth');
}

/**
 * One tab of a report: a whole-portfolio watchlist or one account (id = the account id).
 * error: the report failed (no table); warnings: the report was built, but its input lacks something (watchlistWarnings).
 */
export type ReportSheet = { id: string; title: string; table: ReportTable; error?: string; warnings?: string[] };

function warned(sheet: ReportSheet, warnings: string[]): ReportSheet {
  return warnings.length ? { ...sheet, warnings } : sheet;
}

function guarded(id: string, title: string, run: () => ReportTable): ReportSheet {
  try {
    return { id, title, table: run() };
  } catch (e) {
    return { id, title, table: { columns: [], rows: [] }, error: e instanceof Error ? e.message : String(e) };
  }
}

export function buildReport(kind: ReportKind, accounts: Account[], runDate: string = todayIso()): ReportSheet[] {
  if (kind === 'watchlist') {
    const warnings = watchlistWarnings(accounts);
    const all = COMBINED_WATCHLISTS.map(w => warned(guarded(w.id, w.title, () => watchlistReport(accounts, w.securities)), warnings));
    return all.concat(accounts.map(a => warned(guarded(a.id, watchlistName(a.name), () => watchlistReport([a], ['Stock', 'ETF'])), watchlistWarnings([a]))));
  }
  const run = kind === 'investments' ? investmentsReport : kind === 'dividends' ? dividendsReport : (a: Account) => dripsReport(a, runDate);
  return accounts.map(a => guarded(a.id, a.name, () => run(a)));
}

/**
 * Report text in the Scala output format: watchlists are one ticker per line, the others CSV with a header.
 * The columns the app adds (`extra`, e.g. Market cap of dividends and DRIPs) are left out unless withExtra.
 */
export function reportText(kind: ReportKind, table: ReportTable, withExtra: boolean = false): string {
  const width = table.columns.length - (withExtra ? 0 : table.extra ?? 0);
  const cut = (cells: string[]) => cells.slice(0, width).join(',');
  const lines = kind === 'watchlist' ? table.rows.map(r => r[0]) : [cut(table.columns), ...table.rows.map(cut)];
  return lines.map(l => `${l}\n`).join('');
}

// ---- any CSV as a table (the Files tab) -------------------------------------------------------

/**
 * RFC 4180 rows: a quote opens a quoted field only as the first character of a field (a bare " inside
 * a value stays text), "" is a quote, quoted fields may hold commas and newlines; \n, \r\n and \r end a row.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let started = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.trim() === '') { quoted = true; started = true; field = ''; }
    else if (c === ',') { row.push(field.trim()); field = ''; started = true; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field.trim());
      rows.push(row);
      row = []; field = ''; started = false;
    } else { field += c; started = true; }
  }
  if (started || field !== '' || row.length) { row.push(field.trim()); rows.push(row); }
  return rows;
}

/**
 * The table inside a CSV export: rows are cut into blocks at blank lines, the block with the most
 * multi-column rows wins (preambles, totals and quoted disclaimers fall away), its first row is the header.
 * Columns that are empty in every row (the trailing comma of Fidelity data rows) are dropped.
 */
export function readTable(text: string): ReportTable {
  const blocks: string[][][] = [[]];
  for (const r of parseCsv(text)) {
    if (r.every(f => f === '')) { if (blocks[blocks.length - 1].length) blocks.push([]); }
    else blocks[blocks.length - 1].push(r);
  }
  const score = (b: string[][]) => b.filter(r => r.length >= 2).length;
  const best = blocks.reduce((a, b) => (score(b) > score(a) ? b : a), blocks[0]).filter(r => r.length >= 2);
  if (!best.length) return { columns: [], rows: [] };
  const [header, ...body] = best;
  const lastFilled = (r: string[]) => { let n = r.length; while (n > 0 && r[n - 1] === '') n -= 1; return n; };
  const width = Math.max(lastFilled(header), ...body.map(lastFilled));
  const columns = Array.from({ length: width }, (_, i) => header[i] || `Column ${i + 1}`);
  const rows = body.map(r => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  return { columns, rows };
}
