/* Local clipboard conversion. No pasted HTML is inserted into the document. */
(function (root) {
  function delimited(text, delimiter = '\t', { trim = false } = {}) {
    const rows = [[]]; let value = '', quoted = false;
    text = text.replace(/\r\n?/g, '\n');
    const field = () => trim ? value.trim() : value;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted && c === '"') {
        if (text[i + 1] === '"') { value += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && !field() && text.indexOf('"', i + 1) !== -1) {
        quoted = true;
      } else if (!quoted && (c === delimiter || c === '\n')) {
        rows.at(-1).push(field()); value = '';
        if (c === '\n') rows.push([]);
      }
      else value += c;
    }
    rows.at(-1).push(field());
    if (rows.length > 1 && rows.at(-1).length === 1 && !rows.at(-1)[0]) rows.pop();
    return rows;
  }
  const escape = text => text.replace(/([\\`*_{}\[\]<>])/g, '\\$1');
  function tableCells(row) {
    const cells = [];
    let start = 0;
    for (const match of row.matchAll(/(\\*)\|/g)) {
      if (match[1].length % 2) continue;
      const end = match.index + match[1].length;
      cells.push({ start, end });
      start = end + 1;
    }
    cells.push({ start, end: row.length });
    const blank = ({ start, end }) => !row.slice(start, end).trim();
    if (blank(cells[0])) cells.shift();
    if (cells.length && blank(cells.at(-1))) cells.pop();
    return cells.map(({ start, end }) => {
      const cell = row.slice(start, end);
      if (!cell.trim()) {
        const middle = start + Math.floor(cell.length / 2);
        return { start: middle, end: middle };
      }
      return { start: start + cell.length - cell.trimStart().length, end: start + cell.trimEnd().length };
    });
  }
  function table(rows, { preserveMarkdown = false } = {}) {
    if (!rows.length) return '';
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    const cell = value => {
      const text = String(value ?? '');
      return (preserveMarkdown ? text : escape(text))
        .replace(/(\\*)\|/g, (match, slashes) => slashes.length % 2 ? match : `${slashes}\\|`)
        .replace(/\n/g, '<br>');
    };
    const line = row => '| ' + Array.from({ length: width }, (_, i) => cell(row[i])).join(' | ') + ' |';
    return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
  }
  function worksheetTable([headers, ...rows], widths, renderCell) {
    const columns = widths.map(width => `    <col style="width: ${width}%">`).join('\n');
    const row = (cells, tag) => `    <tr>\n${widths.map((_, index) =>
      `      <${tag}>${renderCell(cells[index] ?? '')}</${tag}>`).join('\n')}\n    </tr>`;
    return `<table class="worksheet-table">\n  <colgroup>\n${columns}\n  </colgroup>\n  <thead>\n${row(headers, 'th')}\n  </thead>\n  <tbody>\n${rows.map(cells => row(cells, 'td')).join('\n')}\n  </tbody>\n</table>`;
  }
  function htmlToMarkdown(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    function walk(node, depth = 0) {
      if (node.nodeType === 3) return escape(node.textContent.replace(/\s+/g, ' '));
      if (node.nodeType !== 1 || /^(SCRIPT|STYLE|META|LINK|IFRAME|OBJECT|SVG|IMG)$/.test(node.tagName)) return '';
      const tag = node.tagName;
      if (tag === 'TABLE') return '\n\n' + table(Array.from(node.rows, row => Array.from(row.cells, cell => cell.textContent.trim()))) + '\n\n';
      if (tag === 'UL' || tag === 'OL') return '\n' + Array.from(node.children).filter(n => n.tagName === 'LI').map((li, i) => '  '.repeat(depth) + (tag === 'OL' ? `${i + 1}. ` : '- ') + Array.from(li.childNodes, n => walk(n, depth + 1)).join('').trim() + '\n').join('') + '\n';
      const content = Array.from(node.childNodes, n => walk(n, depth)).join('');
      if (/^H[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + content.trim() + '\n\n';
      if (tag === 'BR') return '\n';
      if (tag === 'SPAN' && /font-weight:\s*(bold|[6-9]00)/i.test(node.getAttribute('style') || '')) return '**' + content + '**';
      if (tag === 'SPAN' && /font-style:\s*italic/i.test(node.getAttribute('style') || '')) return '*' + content + '*';
      if (tag === 'STRONG' || tag === 'B' && !/font-weight:\s*(normal|400)/.test(node.getAttribute('style') || '')) return content.trim() ? '**' + content + '**' : content;
      if (tag === 'EM' || tag === 'I') return '*' + content + '*';
      if (tag === 'A') { const href = node.getAttribute('href') || ''; return /^(https?:|mailto:)/i.test(href) ? `[${content}](${href.replace(/[()\s]/g, c => '%' + c.charCodeAt(0).toString(16))})` : content; }
      return /^(P|DIV|BLOCKQUOTE)$/.test(tag) ? '\n\n' + content.trim() + '\n\n' : content;
    }
    return walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
  }
  const api = { delimited, table, tableCells, worksheetTable, htmlToMarkdown };
  if (typeof module === 'object') module.exports = api; else root.HandoutClipboard = api;
})(typeof window === 'object' ? window : globalThis);
