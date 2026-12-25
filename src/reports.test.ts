/// <reference types="bun" />
import { describe, it, expect } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  readFidelityAccounts, splitRow, schemaFromHeader, parseDecimal, parseMoney, money, formatMarketCap, parseMarketCap,
  activeColumnLabels, watchlistReport, investmentsReport, dividendsReport, dripsReport, dripMath, parseFidelityDate, parseFrequency,
  buildReport, requireColumns, reportText, readTable, watchlistName, isWatchlistBlacklisted, REPORT_KINDS,
  watchlistWarning, watchlistWarnings,
} from './reports';

const HEADER = '﻿Account number,Account name,Symbol,Description,Cost basis total,Current value,Last price,Dist. rate,Payment frequency,Market cap,Ex-date,Pay date,Sector';
const row = (acct: string, sym: string, cost: string, value: string, price: string, rate: string, freq: string, cap: string, ex: string, pay: string, sector: string) =>
  `${acct},Main,${sym},DESC,${cost},${value},${price},${rate},${freq},${cap},${ex},${pay},${sector},`;
const SAMPLE = [
  HEADER,
  'Z1,Main,SPAXX,HELD IN MONEY MARKET,,$94.32,,--,--,--,--,--,--,',
  row('Z1', 'NVDA', '$5699.05', '$6744.54', '$233.95', '0.43%', 'Quarterly', 'Mega cap ($5.56T)', 'Sep-10-2026', 'Oct-01-2026', 'Information technology'),
  row('Z1', 'ITW', '$20.00', '$26.55', '$262.50', '2.64%', 'Quarterly', 'Large cap ($76.10B)', 'Sep-30-2026', 'Oct-09-2026', 'Industrials'),
  row('Z1', 'SCHD', '$3.10', '$2.05', '$27.10', '3.80%', 'Quarterly', '--', 'Dec-10-2026', 'Dec-15-2026', '--'),
  row('Z1', 'BRKB', '$4.00', '$4.10', '$500.00', '--', '--', 'Mega cap ($1.05T)', '--', '--', 'Financials'),
  'Z1,Main,Pending activity,,,,,,,,-$91.40,,,,,',
  '',
  '"The data and information in this spreadsheet is provided to you solely for your use, not for distribution."',
  '"Date downloaded Oct-02-2026 8:26 p.m ET"',
].join('\r\n');

const [account] = readFidelityAccounts('positions.csv', SAMPLE) ?? [];

describe('parsing', () => {
  it('splits like Java: quotes protect commas, trailing empty fields are dropped', () => {
    expect(splitRow('a,"1,234",b,,')).toEqual(['a', '1,234', 'b']);
    expect(splitRow(' x , "y" ')).toEqual(['x', 'y']);
  });

  it('finds columns by name, BOM and case tolerant, Dist. yield as a fallback', () => {
    const schema = schemaFromHeader('﻿ACCOUNT NUMBER,symbol,Dist. yield,Sector');
    expect([schema.symbol, schema.distYield, schema.sector, schema.marketCap]).toEqual([1, 2, 3, -1]);
  });

  it('keeps only rows of the table and groups an all-accounts file by account', () => {
    expect(account.name).toBe('Main');
    expect(account.lines.length).toBe(6);
    const two = readFidelityAccounts('all.csv', `${HEADER}\nA1,One,X,,,,,,,,,,\nB2,Two,Y,,,,,,,,,,\nA1,One,Z,,,,,,,,,,`) ?? [];
    expect(two.map(a => [a.name, a.lines.length])).toEqual([['One', 2], ['Two', 1]]);
    expect(readFidelityAccounts('other.csv', 'Symbol,Account\nAAPL,x')).toBeNull();
  });

  it('reads money, market caps and dates like the Scala helpers', () => {
    expect(money(parseMoney('+$1,045.495'))).toBe('1045.50');
    expect(money(parseMoney('--'))).toBe('0.00');
    expect(money(parseMoney('-$91.40'))).toBe('-91.40');
    expect(formatMarketCap('Mega cap ($401.47B)')).toBe('401.47B');
    expect(parseMarketCap('Mega cap ($5.56T)')).toBe(5_560_000_000_000);
    expect(parseMarketCap('--')).toBe(0);
    expect(parseFidelityDate('Sep-10-2026')).toBe('2026-09-10');
    expect(parseFidelityDate('SEP-10-2026')).toBeNull();
    expect(parseFidelityDate('Feb-30-2026')).toBe('2026-02-28');
  });

  it('reads any CSV as a table: skips preamble and disclaimers, keeps the header when rows end with a comma', () => {
    const table = readTable(SAMPLE);
    expect(table.columns[0]).toBe('Account number');
    expect(table.columns.length).toBe(13);
    expect(table.rows.length).toBe(6);
    const plain = readTable('Report for, Q3, 2026\n\nname,value\na,1\nb,"2,5"\n');
    expect(plain).toEqual({ columns: ['name', 'value'], rows: [['a', '1'], ['b', '2,5']] });
  });
});

describe('reports', () => {
  it('active columns stop after the first kept column without zeros', () => {
    const info = new Map<string, [boolean, boolean]>([['a', [false, true]], ['b', [true, true]], ['c', [true, false]], ['d', [true, false]]]);
    expect(Array.from(activeColumnLabels(['a', 'b', 'c', 'd'], info))).toEqual(['b', 'c']);
  });

  it('watchlist: tickers by market cap, ETFs have no sector, aliases expanded, blacklist (SPAXX*, SGOV) left out', () => {
    expect(watchlistReport([account], ['Stock', 'ETF']).rows.map(r => r[0])).toEqual(['NVDA', 'BRKB', 'BRK.B', 'ITW', 'SCHD']);
    expect(watchlistReport([account], ['ETF']).rows.map(r => r[0])).toEqual(['SCHD']);
    expect(['SPAXX', 'SPAXX**', 'SGOV', 'SGOVX', 'XSPAXX'].map(isWatchlistBlacklisted)).toEqual([true, true, true, false, false]);
  });

  it('investments: dollars still missing to each target, header shows only useful columns', () => {
    const table = investmentsReport(account);
    expect(table.columns.slice(0, 8)).toEqual(['Symbol', 'Current $', 'Costs $', 'Shares', 'Market cap', '$5 Diff', '$5 Shares Diff', '$6 Diff']);
    expect(table.rows.map(r => r[0])).toEqual(['ITW', 'BRKB', 'SCHD']);
    // shares held 2.05/27.10 = 0.0756 (HALF_UP), to buy 1.90/27.10 = 0.0701 -> 0.071 (CEILING, never under-buys)
    expect(table.rows[2].slice(0, 8)).toEqual(['SCHD', '2.05', '3.10', '0.076', '', '1.90', '0.071', '2.90']);
    expect(table.columns.at(-1)).toBe('$21 Shares Diff');
  });

  it('dividends: money needed so a payout buys 0.001 share, at 1x and up', () => {
    const table = dividendsReport(account);
    expect(table.columns.slice(0, 8)).toEqual(['Symbol', 'Yield %', 'Value $', '0.001 Costs $', 'Baseline $', 'Shares', '1x Diff $', '1x Diff Shares']);
    const itw = table.rows.find(r => r[0] === 'ITW');
    // shares held 26.55/262.50 = 0.1011, to buy 13.2227/262.50 = 0.0504 -> 0.051
    expect(itw?.slice(0, 8)).toEqual(['ITW', '2.64', '26.55', '0.26', '20.00', '0.101', '13.22', '0.051']);
  });

  it('DRIPs: shortfall in dollars and shares, dates only when after the run date', () => {
    const table = dripsReport(account, '2026-10-02');
    expect(table.rows.map(r => r[0])).toEqual(['SCHD', 'ITW']);
    // no Quantity or Est. annual income in this header: D = 262.50 x 2.64% / 4 = 1.7325, cash 0.2625 -> 0.27,
    // need 0.27 / 1.7325 + 0.001 = 0.15684 -> 0.157 share, $41.22; held 26.55 / 262.50 = 0.10114, gap 0.0557 -> 0.056, $14.70
    expect(table.rows[1]).toEqual(['ITW', '2.64', '26.55', '41.22', '14.70', '0.101', '0.157', '0.056', 'Quarterly', '04', '', '2026-10-09', '76.10B']);
    expect(table.columns.at(-1)).toBe('Market cap');
    expect(reportText('drips', table).split('\n')[0].endsWith('Payment Date')).toBe(true);
    expect(reportText('drips', table, true).split('\n')[0].endsWith('Payment Date,Market cap')).toBe(true);
    expect(dividendsReport(account).columns.at(-1)).toBe('Market cap');
    expect(investmentsReport(account).columns.indexOf('Market cap')).toBe(4);
  });

  it('DRIPs: the worked examples of the accounts rule (one DRIP minimum everywhere, accounts PR 596)', () => {
    const d = (x: string) => parseDecimal(x)!; // the 34-digit HALF_EVEN decimals of reports.ts
    // price 45.50, quarterly D 0.2275 (2.00%), 0.2 share held
    const one = dripMath({ lastPrice: d('45.50'), yieldPercent: d('2.00'), ppy: d('4'), currentValue: d('9.10'), quantity: d('0.2'), estAnnualIncome: null });
    expect([one?.perPayment.toString(), one?.cash.toFixed(2), one?.minimalShares.toFixed(3), one?.minimalDrip.toFixed(2), one?.neededShares.toFixed(3), one?.needed.toFixed(2)])
      .toEqual(['0.2275', '0.05', '0.221', '10.06', '0.021', '0.96']);
    // Est. annual income 25.00 / 10 shares / 4 payments = 0.625 (the yield is then not used)
    const fromIncome = dripMath({ lastPrice: d('45.50'), yieldPercent: d('9.99'), ppy: d('4'), currentValue: d('455.00'), quantity: d('10'), estAnnualIncome: d('25.00') });
    expect(fromIncome?.perPayment.toString()).toBe('0.625');
    // income exactly 1.00 is still from income: 1.00 / 2 / 4 = 0.125
    expect(dripMath({ lastPrice: d('45.50'), yieldPercent: d('9.99'), ppy: d('4'), currentValue: d('91.00'), quantity: d('2'), estAnnualIncome: d('1.00') })?.perPayment.toString()).toBe('0.125');
    // income 0.80 (below $1, Fidelity rounds to cents) from the rate: 100.40 x 6 / 100 / 12 = 0.502
    expect(dripMath({ lastPrice: d('100.40'), yieldPercent: d('6.00'), ppy: d('12'), currentValue: d('20.08'), quantity: d('0.2'), estAnnualIncome: d('0.80') })?.perPayment.toString()).toBe('0.502');
    // price 100.40, monthly 6% (D = 0.502), nothing held
    const two = dripMath({ lastPrice: d('100.40'), yieldPercent: d('6.00'), ppy: d('12'), currentValue: d('0'), quantity: d('0'), estAnnualIncome: null });
    expect([two?.perPayment.toString(), two?.cash.toFixed(2), two?.minimalShares.toFixed(3), two?.minimalDrip.toFixed(2), two?.neededShares.toFixed(3), two?.needed.toFixed(2)])
      .toEqual(['0.502', '0.11', '0.221', '22.19', '0.221', '22.19']);
  });

  it('weekly payers count 52 payments a year, any spelling of Weekly, in DRIPs and Dividends', () => {
    const d = (x: string) => parseDecimal(x)!;
    expect(parseFrequency(' WEEKLY ')?.[0]).toBe('Weekly');
    expect(parseFrequency('Weekly')?.[1].toString()).toBe('52');
    expect(parseFrequency('Daily')).toBeNull();
    // price 20.00, 26%, 50 held, income 260.00: D = 260 / 50 / 52 = 0.1; cash 0.02, need 0.02 / 0.1 + 0.001 = 0.201, $4.02
    const fromIncome = dripMath({ lastPrice: d('20.00'), yieldPercent: d('26.00'), ppy: d('52'), currentValue: d('1000.00'), quantity: d('50'), estAnnualIncome: d('260.00') });
    expect([fromIncome?.perPayment.toString(), fromIncome?.minimalShares.toFixed(3), fromIncome?.minimalDrip.toFixed(2), fromIncome?.neededShares.toFixed(3)]).toEqual(['0.1', '0.201', '4.02', '0.000']);
    // income 0.50 is below $1: D = 20.00 x 26 / 100 / 52 = 0.1 from the rate
    const fromRate = dripMath({ lastPrice: d('20.00'), yieldPercent: d('26.00'), ppy: d('52'), currentValue: d('0'), quantity: d('0'), estAnnualIncome: d('0.50') });
    expect([fromRate?.perPayment.toString(), fromRate?.minimalDrip.toFixed(2), fromRate?.needed.toFixed(2)]).toEqual(['0.1', '4.02', '4.02']);
    const csv = ['Account number,Account name,Symbol,Current value,Quantity,Last price,Dist. rate,Est. annual income,Payment frequency,Ex-date,Pay date',
      'Z9,Test,WKA,"$1,000.00",50,$20.00,26.00%,$260.00,Weekly,Dec-01-2099,Dec-15-2099',
      'Z9,Test,WKB,$0.00,0,$20.00,26.00%,$0.50,weekly,Dec-01-2099,Dec-15-2099'].join('\n');
    const [acct] = readFidelityAccounts('weekly.csv', csv) ?? [];
    expect(reportText('drips', dripsReport(acct, '2026-12-08'))).toBe([
      'Symbol,Yield %,Value $,Minimal DRIP $,Amount Needed $,Value Shares,Minimal DRIP Shares,Amount Needed Shares,Frequency,Payments/Year,Ex. Dividend Date,Payment Date',
      'WKB,26.00,0.00,4.02,4.02,0.000,0.201,0.201,Weekly,52,2099-12-01,2099-12-15',
    ].join('\n') + '\n');
    // Dividends: needed value = 20.00 x 0.001 x 52 / 0.26 = 4.00, so the 1x gap is 4.00 minus the value
    const divCsv = ['Account number,Account name,Symbol,Cost basis total,Current value,Last price,Dist. rate,Payment frequency',
      'Z9,Test,WWW,$1.00,$1.00,$20.00,26.00%,Weekly',
      'Z9,Test,WWX,$1.00,$2.00,$20.00,26.00%,weekly'].join('\n');
    const [divAcct] = readFidelityAccounts('weekly-div.csv', divCsv) ?? [];
    expect(reportText('dividends', dividendsReport(divAcct))).toBe([
      'Symbol,Yield %,Value $,0.001 Costs $,Baseline $,Shares,1x Diff $,1x Diff Shares',
      'WWX,26.00,2.00,0.02,1.00,0.100,2.00,0.100',
      'WWW,26.00,1.00,0.02,1.00,0.050,3.00,0.150',
    ].join('\n') + '\n');
  });

  it('DRIPs: exact decimals where floats round a whole number up (4.550000000001 -> 4.56)', () => {
    const d = (x: string) => parseDecimal(x)!; // the 34-digit HALF_EVEN decimals of reports.ts
    expect(dripMath({ lastPrice: d('4550.00'), yieldPercent: d('2'), ppy: d('4'), currentValue: d('0'), quantity: null, estAnnualIncome: null })?.cash.toFixed(2)).toBe('4.55');
    // price 50, quarterly 2% -> D 0.25, need 0.05 / 0.25 + 0.001 = 0.201 exactly; held 5.00 / 50.00 = 0.1
    const onGrid = dripMath({ lastPrice: d('50.00'), yieldPercent: d('2.00'), ppy: d('4'), currentValue: d('5.00'), quantity: null, estAnnualIncome: null });
    expect([onGrid?.minimalShares.toFixed(3), onGrid?.minimalDrip.toFixed(2), onGrid?.neededShares.toFixed(3), onGrid?.needed.toFixed(2)]).toEqual(['0.201', '10.05', '0.101', '5.05']);
    // held exactly the need: no gap; no price or no yield and no income: no line
    expect(dripMath({ lastPrice: d('50.00'), yieldPercent: d('2.00'), ppy: d('4'), currentValue: d('0'), quantity: d('0.201'), estAnnualIncome: null })?.gap.isZero()).toBe(true);
    expect(dripMath({ lastPrice: d('0'), yieldPercent: d('2'), ppy: d('4'), currentValue: d('0'), quantity: null, estAnnualIncome: null })).toBeNull();
    expect(dripMath({ lastPrice: d('50'), yieldPercent: d('0'), ppy: d('4'), currentValue: d('0'), quantity: d('1'), estAnnualIncome: d('0.00') })).toBeNull();
  });

  it('DRIPs: Quantity and Est. annual income of the export, the same lines as the scio spec', () => {
    const header = 'Account number,Account name,Symbol,Current value,Quantity,Last price,Dist. rate,Est. annual income,Payment frequency,Ex-date,Pay date';
    const csv = [header,
      'Z9,Test,EXA,$9.10,0.2,$45.50,2.00%,$0.18,Quarterly,Dec-01-2099,Dec-15-2099',
      'Z9,Test,EXB,$0.00,0,$100.40,6.00%,,Monthly,Dec-01-2099,Dec-15-2099',
      'Z9,Test,RRR,$100.00,2,$50.00,2.00%,$2.00,Quarterly,Dec-01-2099,Dec-15-2099',
    ].join('\n');
    const [acct] = readFidelityAccounts('drips.csv', csv) ?? [];
    // EXA: income $0.18 is below $1, so D comes from the rate: 45.50 x 2 / 100 / 4 = 0.2275; RRR reinvests
    expect(reportText('drips', dripsReport(acct, '2026-12-08'))).toBe([
      'Symbol,Yield %,Value $,Minimal DRIP $,Amount Needed $,Value Shares,Minimal DRIP Shares,Amount Needed Shares,Frequency,Payments/Year,Ex. Dividend Date,Payment Date',
      'EXB,6.00,0.00,22.19,22.19,0.000,0.221,0.221,Monthly,12,2099-12-01,2099-12-15',
      'EXA,2.00,9.10,10.06,0.96,0.200,0.221,0.021,Quarterly,04,2099-12-01,2099-12-15',
    ].join('\n') + '\n');
  });

  it('DRIPs: equal Payments/Year and Minimal DRIP $ are ordered by the line, like scio', () => {
    const header = 'Account number,Account name,Symbol,Current value,Last price,Dist. rate,Payment frequency,Ex-date';
    const csv = [header, 'Z9,Test,BBB,$0.00,$50.00,2.00%,Quarterly,Jan-01-2020', 'Z9,Test,AAA,$0.00,$50.00,2.00%,Quarterly,Jan-01-2020'].join('\n');
    const [acct] = readFidelityAccounts('tie.csv', csv) ?? [];
    expect(dripsReport(acct, '2026-12-08').rows.map(r => r[0])).toEqual(['AAA', 'BBB']);
  });

  it('output tabs: dividends, DRIPs, investments, watchlist; watchlists = All, All ETFs, All Stocks + one per account by scio name', () => {
    expect(REPORT_KINDS.map(k => k.folder)).toEqual(['dividends', 'DRIPs', 'investments', 'watchlist']);
    const roth = { ...account, id: 'r', name: 'Demo ROTH IRA' };
    expect(buildReport('watchlist', [account, roth]).map(s => s.title)).toEqual(['All', 'All ETFs', 'All Stocks', 'Main', 'Demo Roth']);
    expect(buildReport('investments', [account, roth]).map(s => s.id)).toEqual([account.id, 'r']);
    expect([watchlistName('Sample ROTH IRA'), watchlistName('ETFs')]).toEqual(['Sample Roth', 'ETFs']);
  });

  it('buildReport keeps a broken account as an error tab and prints the Scala text format', () => {
    const broken = { ...account, id: 'x', header: 'no header' };
    const sheets = buildReport('dividends', [account, broken]);
    expect(sheets[1].error).toContain('Fidelity header row not found');
    expect(reportText('watchlist', { columns: ['Symbol'], rows: [['A'], ['B']] })).toBe('A\nB\n');
    expect(reportText('drips', { columns: ['S', 'V'], rows: [['A', '1']] })).toBe('S,V\nA,1\n');
  });
});

describe('required columns', () => {
  // SAMPLE with header names swapped, so every data row stays the same
  const renamed = (names: Record<string, string>) => {
    const header = Object.entries(names).reduce((h, [from, to]) => h.replace(`,${from},`, `,${to},`), HEADER);
    return (readFidelityAccounts('positions.csv', SAMPLE.replace(HEADER, header)) ?? [])[0];
  };
  const errorOf = (kind: 'investments' | 'dividends' | 'drips' | 'watchlist', acct: typeof account) => buildReport(kind, [acct], '2026-10-02')[0].error;

  it('the sample and the real 38, 39 and 41 column headers have every required column', () => {
    const dir = 'data'; // bun test runs from the repo root
    const headers = readdirSync(dir).filter(f => f.endsWith('.csv')).map(f => readFileSync(join(dir, f), 'utf8').split(/\r?\n/)[0]);
    expect(new Set(headers.map(h => schemaFromHeader(h).commas + 1))).toEqual(new Set([38, 39, 41]));
    for (const header of [HEADER, ...headers]) {
      for (const report of ['Investments', 'Dividends', 'DRIPs', 'Watchlist'] as const) expect(() => requireColumns(report, schemaFromHeader(header))).not.toThrow();
    }
    for (const kind of ['investments', 'dividends', 'drips', 'watchlist'] as const) expect(errorOf(kind, account)).toBeUndefined();
  });

  it('a missing Last price fails investments with its name instead of an empty report', () => {
    expect(() => investmentsReport(renamed({ 'Last price': 'Price' }))).toThrow('Fidelity header is missing required column(s) for Investments: Last price.');
    expect(errorOf('investments', renamed({ 'Market cap': 'Mkt cap', 'Cost basis total': 'Cost basis' })))
      .toBe('Fidelity header is missing required column(s) for Investments: Cost basis total, Market cap.');
  });

  it('dividends and DRIPs name their missing columns; Dist. yield still works, Pay date is optional', () => {
    expect(errorOf('dividends', renamed({ 'Payment frequency': 'Frequency' }))).toBe('Fidelity header is missing required column(s) for Dividends: Payment frequency.');
    expect(errorOf('dividends', renamed({ 'Dist. rate': 'Yield' }))).toBe('Fidelity header is missing required column(s) for Dividends: Dist. rate (or Dist. yield).');
    expect(errorOf('drips', renamed({ 'Ex-date': 'Ex date' }))).toBe('Fidelity header is missing required column(s) for DRIPs: Ex-date.');
    expect(dividendsReport(renamed({ 'Dist. rate': 'Dist. yield' })).rows.map(r => r[0])).toEqual(dividendsReport(account).rows.map(r => r[0]));
    expect(dripsReport(renamed({ 'Pay date': 'Payment date' }), '2026-10-02').rows.map(r => r[0])).toEqual(['SCHD', 'ITW']);
  });

  it('a file without a Symbol column still becomes an account, so every report says what is missing', () => {
    const noSymbol = renamed({ Symbol: 'Ticker' });
    expect(noSymbol.lines.length).toBe(6);
    expect(errorOf('drips', noSymbol)).toBe('Fidelity header is missing required column(s) for DRIPs: Symbol.');
    expect(errorOf('investments', noSymbol)).toContain('Investments: Symbol.');
  });

  it('a missing Symbol fails the watchlist instead of an empty list; Market cap and Sector are optional', () => {
    const noSymbol = renamed({ Symbol: 'Ticker' });
    const message = 'Fidelity header is missing required column(s) for Watchlist: Symbol.';
    expect(() => watchlistReport([noSymbol], ['Stock', 'ETF'])).toThrow(message);
    // the combined lists fail when any account lacks Symbol, the per-account list only for that account
    const sheets = buildReport('watchlist', [account, noSymbol]);
    expect(sheets.map(s => [s.title, s.error])).toEqual([
      ['All', message], ['All ETFs', message], ['All Stocks', message], ['Main', undefined], ['Main', message],
    ]);
    // Sector is the last header name, so renamed() (which swaps ,name,) cannot reach it
    const optionalHeader = HEADER.replace(',Market cap,', ',Mkt cap,').replace(/,Sector$/, ',Area');
    const [optional] = readFidelityAccounts('positions.csv', SAMPLE.replace(HEADER, optionalHeader)) ?? [];
    expect([schemaFromHeader(optionalHeader).marketCap, schemaFromHeader(optionalHeader).sector]).toEqual([-1, -1]);
    // no market cap: every ticker ties, the order of ties is not defined (Beam), so compare the set
    expect(watchlistReport([optional], ['Stock', 'ETF']).rows.map(r => r[0]).sort()).toEqual(['BRK.B', 'BRKB', 'ITW', 'NVDA', 'SCHD']);
  });
});

describe('watchlist warnings (Market cap and Sector are optional)', () => {
  // SAMPLE under another file name with Market cap and/or Sector renamed (Sector is the last header name)
  const fileWithout = (fileName: string, columns: ('Market cap' | 'Sector')[]) => {
    let header = HEADER;
    if (columns.includes('Market cap')) header = header.replace(',Market cap,', ',Mkt cap,');
    if (columns.includes('Sector')) header = header.replace(/,Sector$/, ',Area');
    return (readFidelityAccounts(fileName, SAMPLE.replace(HEADER, header)) ?? [])[0];
  };
  const NO_CAP = 'Fidelity header of 1-no-cap.csv is missing optional column(s) for Watchlist: Market cap. '
    + 'The watchlists are still built, but no ticker has a market cap, so the lists are not sorted by market cap.';
  const NO_SECTOR = 'Fidelity header of 2-no-sector.csv is missing optional column(s) for Watchlist: Sector. '
    + 'The watchlists are still built, but every ticker counts as an ETF.';
  const NO_BOTH = 'Fidelity header of 3-no-both.csv is missing optional column(s) for Watchlist: Market cap, Sector. '
    + 'The watchlists are still built, but no ticker has a market cap, so the lists are not sorted by market cap and every ticker counts as an ETF.';
  const sheetsOf = (accounts: typeof account[]) => buildReport('watchlist', accounts).map(s => ({ title: s.title, error: s.error, warnings: s.warnings, rows: s.table.rows.length }));

  it('no warning for the sample and the real 38, 39 and 41 column headers', () => {
    const dir = 'data';
    const files = readdirSync(dir).filter(f => f.endsWith('.csv'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(watchlistWarning(f, readFileSync(join(dir, f), 'utf8').split(/\r?\n/)[0])).toBeNull();
    expect(watchlistWarning('positions.csv', HEADER)).toBeNull();
    const accounts = files.flatMap(f => readFidelityAccounts(f, readFileSync(join(dir, f), 'utf8')) ?? []);
    expect(buildReport('watchlist', accounts).filter(s => s.warnings || s.error)).toEqual([]);
  });

  it('a file without Market cap: the warning names the file and the column, the lists are still built', () => {
    expect(sheetsOf([fileWithout('1-no-cap.csv', ['Market cap'])])).toEqual([
      { title: 'All', error: undefined, warnings: [NO_CAP], rows: 5 },
      { title: 'All ETFs', error: undefined, warnings: [NO_CAP], rows: 1 },
      { title: 'All Stocks', error: undefined, warnings: [NO_CAP], rows: 4 },
      { title: 'Main', error: undefined, warnings: [NO_CAP], rows: 5 },
    ]);
  });

  it('a file without Sector or without both: one warning naming every missing column; every ticker is an ETF', () => {
    expect(sheetsOf([fileWithout('2-no-sector.csv', ['Sector'])]).map(s => [s.title, s.warnings, s.rows])).toEqual([
      ['All', [NO_SECTOR], 5], ['All ETFs', [NO_SECTOR], 5], ['All Stocks', [NO_SECTOR], 0], ['Main', [NO_SECTOR], 5],
    ]);
    expect(sheetsOf([fileWithout('3-no-both.csv', ['Market cap', 'Sector'])]).map(s => [s.title, s.warnings, s.rows])).toEqual([
      ['All', [NO_BOTH], 5], ['All ETFs', [NO_BOTH], 5], ['All Stocks', [NO_BOTH], 0], ['Main', [NO_BOTH], 5],
    ]);
  });

  it('the combined lists carry the warning of every such file once, the per-account lists only their own', () => {
    const roth = (readFidelityAccounts('2-no-sector.csv', SAMPLE.replace(HEADER, HEADER.replace(/,Sector$/, ',Area')).replace(/^Z1,Main,/gm, 'Z2,Demo ROTH IRA,').replace(/^Z1,/gm, 'Z2,')) ?? [])[0];
    const noCap = fileWithout('1-no-cap.csv', ['Market cap']);
    const sheets = sheetsOf([account, noCap, roth]);
    expect(sheets.map(s => [s.title, s.warnings])).toEqual([
      ['All', [NO_CAP, NO_SECTOR]], ['All ETFs', [NO_CAP, NO_SECTOR]], ['All Stocks', [NO_CAP, NO_SECTOR]],
      ['Main', undefined], ['Main', [NO_CAP]], ['Demo Roth', [NO_SECTOR]],
    ]);
    // an all-accounts file holds several accounts with one header: one warning, not one per account
    const all = readFidelityAccounts('1-no-cap.csv', SAMPLE.replace(HEADER, HEADER.replace(',Market cap,', ',Mkt cap,')) + '\r\nZ9,Other,KO,DESC,$1,$1,$1,1%,Quarterly,--,--,--,Consumer staples,') ?? [];
    expect(all.length).toBe(2);
    expect(watchlistWarnings(all)).toEqual([NO_CAP]);
    expect(buildReport('watchlist', all).map(s => s.warnings)).toEqual([[NO_CAP], [NO_CAP], [NO_CAP], [NO_CAP], [NO_CAP]]);
  });
});
