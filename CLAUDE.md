# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run start        # Dev server at http://localhost:8000 (entry: src/test.js)
npm run build        # Production build → dist/ (runs prettier:fix + lint:fix first)
npm run test         # Build then run all Mocha tests
npm run lint         # ESLint check
npm run lint:fix     # ESLint auto-fix
npm run prettier:fix # Prettier auto-fix
npm run format       # prettier:fix + lint:fix
```

Run a single test file:

```bash
npx mocha --require=mocha.config.js test/data.js
```

Tests require a build first because they import from `dist/index.js`, not source directly.

## Architecture

Jspreadsheet CE v5 is a vanilla JS spreadsheet library. The public API is a single `jspreadsheet(el, options)` function that returns an array of worksheet instances.

### Two-object model

**Spreadsheet** (`factory.spreadsheet`): the top-level container. Holds `worksheets[]`, `config` (the original options), `element` (DOM), and the jSuites tabs instance. Created async via `Factory.spreadsheet()` in `src/utils/factory.js`.

**Worksheet** (`factory.worksheet`): each sheet tab. Has `parent` (the spreadsheet), `options`, DOM references (`table`, `thead`, `tbody`, `content`, `headers`, `cols`), and all public methods bound to it by `setWorksheetFunctions` in `src/utils/worksheets.js`.

### Source layout

```
src/
  index.js            # Entry: defines jspreadsheet() on libraryBase, registers helpers
  utils/
    libraryBase.js    # Shared base object { jspreadsheet: {} }
    factory.js        # Creates spreadsheet and worksheet objects (async)
    worksheets.js     # buildWorksheet(), assigns all public methods to worksheet
    dispatch.js       # Event system: calls onevent, specific handlers, plugin.onevent
    events.js         # DOM event handlers (mouse, keyboard, scroll)
    history.js        # Undo/redo (setHistory, undo, redo)
    editor.js         # Cell open/close editor
    selection.js      # Selection state and helpers
    copyPaste.js      # Copy/paste logic
    data.js           # getValue/setValue, getData/setData
    columns.js        # Insert/delete/move/resize columns
    rows.js           # Insert/delete/move/resize rows
    merges.js         # Cell merges
    filter.js         # Column filtering
    search.js         # Search
    orderBy.js        # Sort
    pagination.js     # Pagination
    freeze.js         # Freeze columns
    lazyLoading.js    # Virtual scrolling
    style.js          # Cell styles
    helpers.js        # Public helpers (exported as jspreadsheet.helpers)
    internalHelpers.js# Internal utilities (not exposed)
    internal.js       # getCell, getCellFromCoords, executeFormula, etc.
    config.js         # get/setConfig for spreadsheet and worksheet
    ...               # comments, meta, headers, toolbar, footer, download, keys, version
```

### Event system

`dispatch.call(scope, eventName, ...args)` in `dispatch.js` routes events to:

1. `spreadsheet.config.onevent` (global catch-all)
2. `spreadsheet.config[eventName]` (specific handler, e.g. `onchange`)
3. Each registered plugin's `plugin.onevent`

The `onafterchanges` event additionally triggers persistence (POST to `options.persistence` URL) and plugin persistence hooks.

### Build

Webpack bundles `src/index.js` → `dist/index.js` with a custom UMD wrapper injected by a webpack plugin in `webpack.config.js`. CSS is extracted to `dist/jspreadsheet.css`. Dev mode uses `src/test.js` as entry and serves from `public/`.

### Dependencies

-   `jsuites` — UI components (tabs, contextmenu, calendar, dropdown, etc.)
-   `@jspreadsheet/formula` — formula engine

### Tests

Mocha + Chai with jsdom (simulated browser DOM). The global `root` div is set up in `mocha.config.js` and cleared after each test. All test files import `require('../dist/index.js')`, so a build must exist before running tests.
