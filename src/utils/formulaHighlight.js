import { getIdFromColumnName } from './internalHelpers.js';

const REFERENCE_COLORS = ['#166DDB', '#DD4D39', '#14A153', '#7B3FB8', '#E8930A', '#0D9BA5', '#9B2E91', '#2E7D32'];

const escapeHtml = function (text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

/**
 * Parse all cell references from a formula string.
 * Returns [{ref, color, x1, y1, x2, y2}] — ranges expand to their bounding box.
 */
export const parseFormulaRefs = function (formula) {
    const refs = [];
    const colorMap = {};
    let colorIndex = 0;

    const matchedPositions = new Set();

    // Ranges first: A1:C3, $A$1:$C$3, etc.
    const RANGE_REGEX = /\$?([A-Z]+)\$?([0-9]+):\$?([A-Z]+)\$?([0-9]+)/gi;
    let m;
    RANGE_REGEX.lastIndex = 0;
    while ((m = RANGE_REGEX.exec(formula)) !== null) {
        const key = (m[1] + m[2] + ':' + m[3] + m[4]).toUpperCase();
        const c1 = getIdFromColumnName(m[1] + m[2], true);
        const c2 = getIdFromColumnName(m[3] + m[4], true);

        if (!(key in colorMap)) {
            colorMap[key] = colorIndex % REFERENCE_COLORS.length;
            colorIndex++;
        }

        refs.push({
            ref: key,
            color: REFERENCE_COLORS[colorMap[key]],
            x1: Math.min(c1[0], c2[0]),
            y1: Math.min(c1[1], c2[1]),
            x2: Math.max(c1[0], c2[0]),
            y2: Math.max(c1[1], c2[1]),
        });

        for (let i = m.index; i < m.index + m[0].length; i++) {
            matchedPositions.add(i);
        }
    }

    // Single cells: A1, $A$1, etc.
    const CELL_REGEX = /\$?([A-Z]+)\$?([0-9]+)/gi;
    CELL_REGEX.lastIndex = 0;
    while ((m = CELL_REGEX.exec(formula)) !== null) {
        if (matchedPositions.has(m.index)) continue;

        const key = (m[1] + m[2]).toUpperCase();
        const coords = getIdFromColumnName(key, true);

        if (!(key in colorMap)) {
            colorMap[key] = colorIndex % REFERENCE_COLORS.length;
            colorIndex++;
        }

        refs.push({
            ref: key,
            color: REFERENCE_COLORS[colorMap[key]],
            x1: coords[0],
            y1: coords[1],
            x2: coords[0],
            y2: coords[1],
        });
    }

    return refs;
};

/**
 * Apply colored box-shadow highlights to all referenced cells.
 */
export const highlightCells = function (worksheet, refs) {
    clearCellHighlights(worksheet);

    if (!worksheet._formulaHighlights) {
        worksheet._formulaHighlights = [];
    }

    const done = new Set();

    for (const ref of refs) {
        const color = ref.color;
        for (let y = ref.y1; y <= ref.y2; y++) {
            if (!worksheet.records || !worksheet.records[y]) continue;
            for (let x = ref.x1; x <= ref.x2; x++) {
                const cellKey = x + ',' + y;
                if (done.has(cellKey)) continue;
                done.add(cellKey);

                if (!worksheet.records[y][x]) continue;
                const el = worksheet.records[y][x].element;
                if (!el) continue;

                const origBoxShadow = el.style.boxShadow;
                const origBg = el.style.backgroundColor;

                el.style.boxShadow = 'inset 0 0 0 2px ' + color;
                el.style.backgroundColor = color + '1A';

                worksheet._formulaHighlights.push({ el, origBoxShadow, origBg });
            }
        }
    }
};

/**
 * Remove all formula highlight styles from previously highlighted cells.
 */
export const clearCellHighlights = function (worksheet) {
    if (!worksheet._formulaHighlights || !worksheet._formulaHighlights.length) return;

    for (const { el, origBoxShadow, origBg } of worksheet._formulaHighlights) {
        el.style.boxShadow = origBoxShadow;
        el.style.backgroundColor = origBg;
    }

    worksheet._formulaHighlights = [];
};

/**
 * Build innerHTML for the formula editor with colored spans for each cell reference.
 */
export const formatFormulaHTML = function (formula, refs) {
    const colorMap = {};
    for (const ref of refs) {
        colorMap[ref.ref] = ref.color;
    }

    const matches = [];
    const usedPositions = new Set();
    let m;

    // Ranges first
    const RANGE_REGEX = /(\$?[A-Z]+\$?[0-9]+:\$?[A-Z]+\$?[0-9]+)/gi;
    RANGE_REGEX.lastIndex = 0;
    while ((m = RANGE_REGEX.exec(formula)) !== null) {
        const key = m[0].toUpperCase().replace(/\$/g, '');
        if (colorMap[key]) {
            matches.push({ start: m.index, end: m.index + m[0].length, color: colorMap[key], text: m[0] });
            for (let i = m.index; i < m.index + m[0].length; i++) {
                usedPositions.add(i);
            }
        }
    }

    // Single cells
    const CELL_REGEX = /(\$?[A-Z]+\$?[0-9]+)/gi;
    CELL_REGEX.lastIndex = 0;
    while ((m = CELL_REGEX.exec(formula)) !== null) {
        if (usedPositions.has(m.index)) continue;
        const key = m[0].toUpperCase().replace(/\$/g, '');
        if (colorMap[key]) {
            matches.push({ start: m.index, end: m.index + m[0].length, color: colorMap[key], text: m[0] });
        }
    }

    matches.sort((a, b) => a.start - b.start);

    let html = '';
    let pos = 0;
    for (const match of matches) {
        if (match.start < pos) continue;
        html += escapeHtml(formula.slice(pos, match.start));
        html += '<span class="jss_ftoken" style="color:' + match.color + '">' + escapeHtml(match.text) + '</span>';
        pos = match.end;
    }
    html += escapeHtml(formula.slice(pos));
    return html;
};

/**
 * Get the cursor character offset within a contenteditable element.
 */
export const getCursorOffset = function (element) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return 0;
    const range = sel.getRangeAt(0);
    const pre = range.cloneRange();
    pre.selectNodeContents(element);
    pre.setEnd(range.endContainer, range.endOffset);
    return pre.toString().length;
};

/**
 * Restore the cursor to a given character offset inside a contenteditable element.
 */
export const setCursorOffset = function (element, offset) {
    const sel = window.getSelection();
    if (!sel) return;

    const range = document.createRange();
    let charCount = 0;
    let found = false;

    const walk = function (node) {
        if (found) return;
        if (node.nodeType === Node.TEXT_NODE) {
            const len = node.length;
            if (charCount + len >= offset) {
                range.setStart(node, offset - charCount);
                range.collapse(true);
                found = true;
            } else {
                charCount += len;
            }
        } else {
            for (let i = 0; i < node.childNodes.length; i++) {
                walk(node.childNodes[i]);
                if (found) return;
            }
        }
    };

    walk(element);

    if (!found) {
        range.selectNodeContents(element);
        range.collapse(false);
    }

    sel.removeAllRanges();
    sel.addRange(range);
};

/**
 * Insert a cell reference string at the current cursor position in the formula editor.
 */
export const insertCellRefAtCursor = function (editorEl, cellRef) {
    const formula = editorEl.textContent;
    const offset = getCursorOffset(editorEl);
    const newFormula = formula.slice(0, offset) + cellRef + formula.slice(offset);
    const refs = parseFormulaRefs(newFormula);
    editorEl._updatingHTML = true;
    editorEl.innerHTML = formatFormulaHTML(newFormula, refs);
    editorEl._updatingHTML = false;
    setCursorOffset(editorEl, offset + cellRef.length);
};

/**
 * Update the formula editor's colored HTML and cell highlights on every input event.
 */
export const handleFormulaInput = function (worksheet, editorEl) {
    if (editorEl._updatingHTML) return;

    const formula = editorEl.textContent;

    if (!formula || formula[0] !== '=') {
        clearCellHighlights(worksheet);
        return;
    }

    const offset = getCursorOffset(editorEl);
    const refs = parseFormulaRefs(formula);

    editorEl._updatingHTML = true;
    editorEl.innerHTML = formatFormulaHTML(formula, refs);
    editorEl._updatingHTML = false;

    setCursorOffset(editorEl, offset);
    highlightCells(worksheet, refs);
};

/**
 * Replace the current input element with a contenteditable formula editor div.
 */
export const activateFormulaEditor = function (worksheet, cell, replacedInput, initialValue, onBlurFn) {
    // Prevent the old input's onblur from firing during removal
    replacedInput.onblur = null;

    const width = replacedInput.style.width;
    const height = replacedInput.style.height;
    const minHeight = replacedInput.style.minHeight;

    cell.removeChild(replacedInput);

    const div = document.createElement('div');
    div.contentEditable = 'true';
    div.className = 'jss_formula_editor';
    div.style.width = width;
    div.style.height = height;
    div.style.minHeight = minHeight;
    div.setAttribute('spellcheck', 'false');
    div.setAttribute('autocorrect', 'off');
    div.setAttribute('autocapitalize', 'off');

    const refs = parseFormulaRefs(initialValue);
    div.innerHTML = formatFormulaHTML(initialValue, refs);
    highlightCells(worksheet, refs);

    // Plain-text paste only — prevent rich HTML from corrupting the formula
    div.addEventListener('paste', function (e) {
        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text/plain');
        if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
            document.execCommand('insertText', false, text);
        } else {
            const sel = window.getSelection();
            if (sel && sel.rangeCount) {
                sel.deleteFromDocument();
                const node = document.createTextNode(text);
                sel.getRangeAt(0).insertNode(node);
                sel.collapse(node, node.length);
            }
        }
    });

    div.addEventListener('input', function () {
        handleFormulaInput(worksheet, div);
    });

    div.onblur = onBlurFn;

    cell.appendChild(div);
    div.focus();
    setCursorOffset(div, initialValue.length);
};
