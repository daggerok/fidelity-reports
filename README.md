# Fidelity Reports

Fidelity reports in the browser: dividends, DRIPs, investments and watchlists from `Portfolio_Positions` CSV exports. The same reports as [scio-examples](https://github.com/daggerok/scio-examples) (`sbt runMain io.github.daggerok.Main`), with no sbt run and no copying of files: the page builds them right after the input changes

## Как пользоваться

1. Открой https://daggerok.github.io/fidelity-reports/ - сразу видны отчёты по примерам из `data/` (или по твоим файлам с прошлого визита)
2. Иконка лотка со стрелкой вверх загружает твои Portfolio_Positions CSV из Fidelity (или просто брось файлы на страницу); они остаются только в этом браузере
3. Вкладка Output: Dividends, DRIPs, Investments и Watchlist по каждому счёту; Output per переключает группировку по файлу или по отчёту
4. Клик по заголовку сортирует, строка под заголовками фильтрует, иконка лотка со стрелкой вниз экспортирует таблицу или все отчёты одним zip
5. 📖 рядом с кнопкой темы открывает Гайд: как всё устроено и справочник всех колонок каждого отчёта, с поиском

## Using the app

- At start the app loads the files kept in this browser from the last visit and builds every report; while nothing is kept, the files of the repo `data/` folder (copied into `dist/data` by the build) are the default
- **Input** tab: every input file as a table, one sub tab per file. Preamble, blank lines and the quoted disclaimers at the end are ignored; an all-accounts export is split by account
- **Load files** (the tray icon with the arrow up, the word is in its tooltip): the picked CSV files replace the shown ones (the repo data or files loaded before). **Add files** adds to the loaded files (a file with the same name is replaced). The **✕** on a file tab of Input removes that file. A drop on the page loads over the repo data and adds over loaded files. Loaded files (also a list trimmed with ✕) are kept in this browser, in IndexedDB, so a page reload and the next visit of the site show them again. **Repo data** goes back to the `data/` files and forgets the kept ones. Files loaded before the repo data has arrived stay (the late repo data only fills the Repo data button); a file that cannot be read is named in the status line and the others still load
- **Output** tab: the reports, built in a web worker; a spinner sits on a report tab until its report is ready
  - **Output per: file**: `1`, `2`, ... (one per account, in file name order like scio `Commons.captureInputs`), each with `Dividends`, `DRIPs`, `Investments`, `Watchlist`, plus `All` with the three watchlists over every account (`All`, `All ETFs`, `All Stocks`)
  - **Output per: report**: `Dividends`, `DRIPs`, `Investments`, `Watchlist`, each with `1`, `2`, ...; `Watchlist` has `All`, `All ETFs`, `All Stocks` and one list per account by its scio name (`Demo ROTH IRA` -> `Demo Roth`)
- Every table: click a header to sort (ascending, descending, off), column type badges (click cycles, Shift+click resets), filters under the headers (same grammar as Stocks: space AND, comma OR, `!` NOT, `?` empty, `>10 <50`, `10..50`, `K M B T`, `=exact ^starts ends$ /regex/`, dates), search, Columns menu, Copy Tickers and the **Export** icon (the tray with the arrow down) with its menu: Export .csv (reports in the scio output format, the shown rows in the shown order) and Export .txt (tickers; a watchlist is saved under its scio file name, `All.txt`, without a `watchlist-` prefix)
- Shares (scio-examples #28): Dividends and Investments show the shares held (`Shares`, HALF_UP to 0.001) and, after every dollar gap, the shares to buy to close it (`Nx Diff Shares`, `$N Shares Diff`, CEILING to 0.001 so a buy never falls short); watchlists leave out the blacklist `SPAXX*` and `SGOV`
- Market cap for every ticker: the last column of Dividends, DRIPs and Watchlist; Investments keeps it where scio has it (5th, after Shares). Export .csv of a table includes it, Download all leaves it out of dividends and DRIPs so the files are the scio ones
- The two rows of output tabs sit in one row from 1280 px (accounts left, reports right) and stack centered on smaller screens
- **Download all** (the last item of the Export menu): one zip with the folders and file names of scio-examples `target/`: `dividends/1.csv`..`7.csv`, `DRIPs/1.csv`.., `investments/1.csv`.., `watchlist/All.csv` and `All.txt`, `All ETFs`, `All Stocks` and one list per account by name (the full reports, unfiltered)
- A file whose header lacks a column a report needs (renamed by Fidelity, say) does not give an empty report: that report shows `Fidelity header is missing required column(s) for <report>: ...` and its tabs get a ⚠, like the scio job that fails with the same message. Investments needs Symbol, Cost basis total, Current value, Last price, Market cap; Dividends Symbol, Dist. rate (or Dist. yield), Payment frequency, Last price, Cost basis total, Current value; DRIPs Symbol, Current value, Last price, Dist. rate (or Dist. yield), Payment frequency, Ex-date; Watchlist Symbol (Market cap and Sector are optional: without them a ticker has no market cap and counts as an ETF). A file without Symbol also fails `All`, `All ETFs` and `All Stocks`, like the combined scio job
- Market cap and Sector stay optional for the watchlist, but a file without either is not silent: its watchlist tabs (its own list and `All`, `All ETFs`, `All Stocks`) get a ⚠ and a notice above the rows, `Fidelity header of <file> is missing optional column(s) for Watchlist: Market cap, Sector. ...`, while the lists are built as before. The scio job logs the same text as a WARN line
- DRIPs use the one DRIP minimum of the accounts app (its Positions), the same as scio-examples: D = the dividend per share of one payment (Est. annual income / Quantity / payments a year when Est. annual income is at least $1, else Last price x Dist. rate / payments a year); Minimal DRIP Shares = (Last price x 0.001 rounded up to a cent) / D + 0.001, rounded up to 0.001; Amount Needed Shares = that need minus the shares held, rounded up to 0.001; the dollars are those shares x Last price, rounded up to a cent
- DRIPs show the ex-dividend and payment dates only when they are after **Dates after** (today by default, like the Scala job on the day it runs)
- Nothing leaves the browser: the loaded files are kept in IndexedDB of this browser, the view and the table settings in localStorage; a browser that blocks storage (private mode) still shows the files, only the next visit starts from `data/` again

## Account numbers (before anything goes public)

A full account number never gets into a commit, the repo or the public site:

- `data/` keeps only the last 4 characters: `AB1234567` -> `*****4567` (same length). `bun run sanitize` masks `data/*.csv` in place (or `bun scripts/sanitize-data.ts a.csv b.csv`); only the Account number column changes, the reports stay the same, a second run changes nothing
- Files you load yourself (Load files, drop) stay in your browser (IndexedDB, until Repo data or cleared site data) and are shown as they are, with your real account numbers: nothing is uploaded, nothing is committed
- `bun run check-data`: exit 1 while a file in `data/` has a full number, or ANY file of the repo (tracked or new) holds something shaped like one (a letter and 8 digits, or 9 digits)
- `bun run build` runs check-data first and `check-dist` last (the same scan over `dist/`): the build fails instead of producing a site with a number
- `bun run check-history`: exit 1 while any commit holds one
- Git hooks in `.githooks/` (set by `bun install` through `prepare`): `pre-commit` works on what is being committed (the index), masks staged `data/*.csv` automatically (index and working copy) and refuses the commit if any staged file still holds an account-like number, so a commit with a number is never created; `pre-push` re-checks the working tree and the whole history as a last guard; CI runs check-data before the tests and the build
- New exports: copy them into `data/` and commit (the pre-commit hook masks them; `bun run sanitize` does it by hand)

## Reports vs scio-examples

`bun run compare` (or `bun scripts/compare-scio.ts [scio-examples dir] [runDate]` from any folder; the default dir is `scio-examples` next to this repo) builds the reports from `scio-examples/src/main/resources/input` and compares them with `target/{dividends,DRIPs,investments,watchlist}`. On the 2026-10-16 data with the fixed scio-examples: 41 passed, 0 failed

- Dividends, DRIPs, investments and the per-account watchlists match. Rows with an equal sort key (the same market cap in a watchlist, the same first diff in dividends) have no defined order in Beam, so those files must have the same header, the same set of rows and the same sequence of sort keys from top to bottom (only rows with an equal key may swap); investments and DRIPs must be byte-identical
- `All`, `All ETFs` and `All Stocks` read every file with its own header. The exports differ in columns (`Sleeve name`: 38, 39 or 41 columns); scio-examples used to read the union of the files with ONE header, which shifted Symbol, Market cap and Sector of the other files (tickers lost, stocks in `All ETFs`). That is fixed in scio-examples (`BuildFidelityAccountsWatchlistScioApp.combinedPipeline`); compare with a `target/` built after the fix
- Money math uses `decimal.js` with 34 digits and HALF_EVEN, the MathContext of Scala's `BigDecimal`, so every cent matches

## Development

```bash
bun install -E
bun test               # report math, CSV reading, output tab structure
bun run serve          # http://localhost:1234 (writes data/index.json and copies data/ first)
bun run build          # Parcel build into dist/, with dist/data
bun run compare        # compare with ../scio-examples/target
```

Layout (same shape as Stocks):

- `src/index.html`, `src/index.css`, `src/main.tsx`, `src/favicon.ico`: the page, plain DOM and Tailwind 4 like Stocks
- `src/reports.ts`: the four Scala jobs ported to TypeScript, pure (`bun test` checks it), `src/worker.ts` runs it in the background
- `src/guide.ts`: the 📖 Guide, its "How it works" topics and the column reference read from `REPORT_COLUMNS` of `src/reports.ts` (the same definitions the report headers come from), one search (`bun test` checks it)
- `src/filter-engine.ts`, `src/dropdown.ts`: verbatim copies of the shared ETF and Stocks blocks (column types, filter grammar, Columns menu)
- `data/`: the default input files; `scripts/data-index.ts` writes `data/index.json` before every build and serve
- `scripts/compare-scio.ts`: the check against scio-examples, `scripts/compare-report.ts` how one report is compared (tested by `scripts/compare-report.test.ts`)

## License

MIT
