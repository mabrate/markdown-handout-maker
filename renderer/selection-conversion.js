(function (root, factory) {
  if (typeof module === 'object') module.exports = factory(require('./clipboard'));
  else root.HandoutSelectionConversion = factory(root.HandoutClipboard);
})(typeof window === 'object' ? window : globalThis, function (clipboard) {
  'use strict';

  const { delimited, table, worksheetTable } = clipboard;
  const separators = { commas: ',', tabs: '\t', semicolons: ';' };
  const listMarker = /^\s*(?:[-+*]|\d{1,9}[.)])[ \t]+/;
  const linesOf = text => text.split(/\r\n?|\n/).filter(line => line.trim());

  function splitFor(text) {
    const lines = linesOf(text);
    if (lines.every(line => listMarker.test(line))) return 'lines';
    if (lines.some(line => line.trimStart().includes('\t'))) return 'tabs';
    if (lines.length === 1) {
      if (delimited(lines[0], ';', { trim: true })[0].length > 1) return 'semicolons';
      if (delimited(lines[0], ',', { trim: true })[0].length > 1 && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(lines[0].trim())) return 'commas';
    }
    return 'lines';
  }

  function values(text, split) {
    if (split === 'lines') {
      const lines = linesOf(text);
      const isList = lines.every(line => listMarker.test(line));
      return lines.map(line => [isList ? line.replace(listMarker, '').trim() : line.trim()]);
    }
    const rows = delimited(text, separators[split], { trim: true }).filter(row => row.length > 1 || row[0]);
    const singleLineList = rows.length === 1 && split !== 'tabs';
    return singleLineList ? rows[0].map(value => [value]) : rows;
  }

  function columnPercentages(text, count) {
    const entries = text.split(',').map(entry => entry.trim());
    if (entries.length !== count || entries.some(entry => !/^(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(entry))) return null;
    const percentages = entries[0].endsWith('%');
    if (entries.some(entry => entry.endsWith('%') !== percentages)) return null;
    const widths = entries.map(entry => parseFloat(entry));
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (!Number.isFinite(total) || widths.some(width => width <= 0) || (percentages && Math.abs(total - 100) > 0.001)) return null;
    const result = widths.map(width => Number((width / total * 100).toFixed(6)));
    return result.every(Boolean) ? result : null;
  }

  function multipleChoice(text) {
    const [prompt = '', ...choices] = linesOf(text).map(line => line.replace(listMarker, '').trim());
    return { prompt, choices: choices.map(choice => choice.replace(/^[A-Z][.)][ \t]+/, '')).filter(Boolean) };
  }

  const paragraphs = text => text.replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/).filter(paragraph => paragraph.trim());

  function paragraphGroups(paragraphs, columns, cards) {
    const count = Math.min(paragraphs.length, columns);
    if (!count || (!cards && count < 2)) return [];
    if (cards) {
      const rows = [];
      for (let start = 0; start < paragraphs.length; start += count) rows.push(paragraphs.slice(start, start + count));
      return rows;
    }
    const perColumn = Math.floor(paragraphs.length / count);
    const extra = paragraphs.length % count;
    let start = 0;
    return [Array.from({ length: count }, (_, index) => {
      const end = start + perColumn + (index < extra ? 1 : 0);
      const cell = paragraphs.slice(start, end).join('\n\n');
      start = end;
      return cell;
    })];
  }

  function grid(cells, layout, cards) {
    return `:::grid ${layout}${cards ? ' cards' : ''}\n${cells.map(cell => `:::cell\n${cell}`).join('\n')}\n:::`;
  }

  function responseSpace(type, lines) {
    if (!Number.isInteger(lines) || lines < 1 || lines > 30) return '';
    if (type === 'lines') return `{{lines:${lines}}}`;
    return `{{space:${lines}${type === 'blank' ? '' : `:${type}`}}}`;
  }

  function build(rows, { format, firstRowHeader, heading, columns, numbered, answerLines, inlineAnswer, columnWidths, renderCell }) {
    if (!rows.some(row => row.some(Boolean))) return '';
    // Keep each field on one source line in both handouts and slides.
    rows = rows.map(row => row.map(value => value.replace(/[ \t]*\n[ \t]*/g, ' ')));
    if (format === 'table') {
      const width = rows.reduce((max, row) => Math.max(max, row.length), 1);
      const headers = width === 1 ? [heading.trim() || 'Item'] : Array.from({ length: width }, (_, index) => `Column ${index + 1}`);
      const tableRows = firstRowHeader ? rows : [headers, ...rows];
      return columnWidths ? worksheetTable(tableRows, columnWidths, renderCell) : table(tableRows, { preserveMarkdown: true });
    }
    const entries = rows.flat().filter(Boolean);
    if (format === 'questions') {
      if (!Number.isInteger(answerLines) || answerLines < 1 || answerLines > 30) return '';
      const answer = inlineAnswer ? ` {{lines:${answerLines}:inline}}` : `\n\n{{lines:${answerLines}}}`;
      return entries.map(prompt => prompt + answer).join('\n\n');
    }
    const ordered = format === 'numbered' || (format === 'layout' && numbered);
    const items = entries.map((value, index) => {
      const content = value.replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
        .replace(/^(?:[-+*](?=\s|$)|#(?=#{0,5}(?:\s|$))|>|`(?=``)|~(?=~~))/, '\\$&');
      return `${ordered ? `${index + 1}.` : '-'} ${content}`;
    }).join('\n');
    if (format === 'checklist') return `:::checklist\n${items}\n:::`;
    if (format === 'layout') return `:::list columns=${columns}\n${items}\n:::`;
    return items;
  }

  function replacement(text, start, end, markdown) {
    const before = text.slice(0, start);
    const after = text.slice(end);
    let prefix = '', suffix = '';
    if (before && before !== '\uFEFF' && !/\n[ \t]*\n[ \t]*$/.test(before)) {
      prefix = /\n[ \t]*$/.test(before) ? '\n' : '\n\n';
    }
    if (after && !/^[ \t]*\n[ \t]*\n/.test(after)) {
      suffix = /^[ \t]*\n/.test(after) ? '\n' : '\n\n';
    } else if (!after && /\n[ \t]*$/.test(text.slice(start, end))) suffix = '\n';
    return prefix + markdown + suffix;
  }

  return { splitFor, values, columnPercentages, multipleChoice, paragraphs, paragraphGroups, grid, responseSpace, build, replacement };
});
