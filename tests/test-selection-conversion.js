'use strict';
const assert = require('node:assert/strict');
const conversion = require('../renderer/selection-conversion');
const slides = require('../renderer/slides');
const markdown = require('../renderer/vendor/markdown-it.min.js')({ html: false });

const values = (text, split = conversion.splitFor(text)) => conversion.values(text, split);
const build = (text, format, extra) => conversion.build(values(text), { format, heading: 'Item', ...extra });

assert.deepEqual(values('Ruler, "Tape, wide", "Glue ""stick"""'), [['Ruler'], ['Tape, wide'], ['Glue "stick"']]);
assert.deepEqual(values('A; B; C'), [['A'], ['B'], ['C']]);
assert.deepEqual(values('1,200'), [['1,200']]);
assert.deepEqual(values('1,200, 3,500', 'lines'), [['1,200, 3,500']]);
assert.deepEqual(values('A, "B', 'commas'), [['A'], ['"B']]);
assert.deepEqual(values('A, B\nC, D'), [['A, B'], ['C, D']]);
assert.deepEqual(values('A, B\nC, D', 'commas'), [['A', 'B'], ['C', 'D']]);
assert.deepEqual(values('Name\tScore\r\nAda\t\r\n\t3\r\n'), [['Name', 'Score'], ['Ada', ''], ['', '3']]);
assert.deepEqual(values('Ada\t\nBo\t'), [['Ada', ''], ['Bo', '']]);
assert.equal(build('Ruler, Tape, Glue', 'numbered'), '1. Ruler\n2. Tape\n3. Glue');
assert.equal(build('- **Ruler**\n- Tape, wide', 'checklist'), ':::checklist\n- **Ruler**\n- Tape, wide\n:::');
assert.equal(build('Ruler\nTape', 'table', { heading: 'Materials' }), '| Materials |\n| --- |\n| Ruler |\n| Tape |');
assert.equal(build('A\tB\n\tC', 'table'), '| Column 1 | Column 2 |\n| --- | --- |\n| A | B |\n|  | C |');
assert.equal(build('A\tB\n"C\nD"\tE', 'table', { firstRowHeader: true }), '| A | B |\n| --- | --- |\n| C D | E |');
assert.equal(build('    ', 'bulleted'), '');
assert.equal(build('**Why?**\nHow?', 'questions', { answerLines: 2 }), '**Why?**\n\n{{lines:2}}\n\nHow?\n\n{{lines:2}}');
assert.equal(build('- **Why?**\n- How?', 'questions', { answerLines: 3, inlineAnswer: true }), '**Why?** {{lines:3:inline}}\n\nHow? {{lines:3:inline}}');
assert.equal(build('Why?', 'questions', { answerLines: 31 }), '');

assert.deepEqual(conversion.columnPercentages('2, 1, 1', 3), [50, 25, 25]);
assert.deepEqual(conversion.columnPercentages('62.5%, 37.5%', 2), [62.5, 37.5]);
for (const text of ['1', '1, 0', '60%, 30%', '1%, 99', '-1, 1', '2px, 3px', '1, 2, 3']) {
  assert.equal(conversion.columnPercentages(text, 2), null, text);
}
const html = build('Name\tScore\n**A|B**\t\n<script>\t3', 'table', {
  firstRowHeader: true, columnWidths: [75, 25], renderCell: text => markdown.renderInline(text)
});
assert.match(html, /^<table class="worksheet-table">/);
assert.match(html, /<col style="width: 75%">\s*<col style="width: 25%">/);
assert.match(html, /<th>Name<\/th>\s*<th>Score<\/th>/);
assert.match(html, /<td><strong>A\|B<\/strong><\/td>\s*<td><\/td>/);
assert.match(html, /<td>&lt;script&gt;<\/td>/);

assert.deepEqual(conversion.multipleChoice('Which holds more?\n\n- Small cup\nB. Big cup *'), {
  prompt: 'Which holds more?', choices: ['Small cup', 'Big cup *']
});
const paragraphs = conversion.paragraphs('**First**\r\nand more.\r\n \r\nSecond\r\n\r\nThird\r\n\r\nFourth\r\n\r\nFifth');
const columns = conversion.paragraphGroups(paragraphs, 2, false);
assert.deepEqual(columns, [['**First**\nand more.\n\nSecond\n\nThird', 'Fourth\n\nFifth']]);
const cards = conversion.paragraphGroups(paragraphs, 2, true);
assert.deepEqual(cards.flat(), paragraphs);
assert.deepEqual(cards.map(row => row.length), [2, 2, 1]);
assert.equal(conversion.responseSpace('lines', 4), '{{lines:4}}');
assert.equal(conversion.responseSpace('blank', 6), '{{space:6}}');
assert.equal(conversion.responseSpace('box', 6), '{{space:6:box}}');
assert.equal(conversion.responseSpace('dots', 5), '{{space:5:dots}}');
assert.equal(conversion.responseSpace('lines', 0), '');

const cardMarkup = cards.map(cells => conversion.grid(cells, `columns=${cells.length}`, true)).join('\n\n');
const cardSlide = slides.parse(`---\ntype: slides\n---\n# Cards\n\n${cardMarkup}`).slides[0];
assert.deepEqual(cardSlide.warnings, []);
assert.deepEqual(cardSlide.blocks.map(block => [block.columns.length, block.cards]), [[2, true], [2, true], [1, true]]);

const table = build('Name\tScore\n**A|B**\t3\nC\\|D\t4', 'table', { firstRowHeader: true });
assert.match(table, /\*\*A\\\|B\*\*/);
const layout = build('A\nB\nC', 'layout', { columns: 3, numbered: true });
const deck = slides.parse(`---\ntype: slides\n---\n# Results\n\n${table}\n\n${layout}\n`);
assert.deepEqual(deck.slides[0].warnings, []);
assert.deepEqual(deck.slides[0].blocks[0].rows, [['Name', 'Score'], ['A|B', '3'], ['C|D', '4']]);
assert.equal(deck.slides[0].blocks[1].columnCount, 3);
assert.equal(deck.slides[0].blocks[1].items.length, 3);

const content = 'Before\n\nA, B\n\nAfter';
assert.equal(conversion.replacement(content, 8, 12, '- A\n- B'), '- A\n- B');
assert.equal(conversion.replacement('Before A, B after', 7, 11, '- A\n- B'), '\n\n- A\n- B\n\n');
assert.equal(conversion.replacement('A, B\n', 0, 5, '- A\n- B'), '- A\n- B\n');
console.log('Selection splitting, editable Markdown, table cells, and block boundaries passed');
