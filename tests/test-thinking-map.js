'use strict';

const assert = require('node:assert/strict');
const Zip = require('jszip');
const maps = require('../renderer/thinking-map');
const slides = require('../renderer/slides');
const { buildPresentation } = require('../electron/slidesExport');

const flowSource = `:::thinking-map flow
1. Sketch a design
2. Build the model
   - Cut the pieces
   - Join the pieces
3.
:::`;
const circleSource = `:::thinking-map circle
topic: Stable structures
- Wide base
- Bracing
- Strong joints
frame: Results from testing our models
:::`;
const flow = maps.read(flowSource.split('\n'), 0);
const circle = maps.read(circleSource.split('\n'), 0);
assert(flow.closed);
assert(circle.closed);
assert.deepEqual(flow.map.stages, [
  { text: 'Sketch a design', details: [] },
  { text: 'Build the model', details: ['Cut the pieces', 'Join the pieces'] },
  { text: '', details: [] }
]);
assert.equal(circle.map.frame, 'Results from testing our models');
assert.equal(maps.serialize(flow.map), flowSource);
assert.equal(maps.serialize(circle.map), circleSource);
assert.deepEqual(maps.read(maps.serialize(maps.blank('flow')).split('\n'), 0).map, maps.blank('flow'));
assert.deepEqual(maps.read([':::thinking-map flow', '1.', '   -', ':::'], 0).map.stages, [{ text: '', details: [''] }]);
assert.equal(maps.read([':::thinking-map circle', 'topic:', 'frame:', ':::'], 0).map.frame, '');

const wide = maps.layout(flow.map, 640, { maxHeight: 800 });
const boxes = wide.parts.filter(part => part.type === 'rect');
assert.equal(boxes.length, 5, 'A blank stage still draws a box');
assert.equal(boxes[0].y, boxes[1].y);
assert.equal(boxes[0].y, boxes[4].y);
assert(boxes[2].y > boxes[1].y + boxes[1].h);
assert.equal(boxes[2].y, boxes[3].y, 'Sibling substeps share a row');
assert(boxes[3].x > boxes[2].x + boxes[2].w);
assert.equal(wide.parts.filter(part => part.arrow).length, 2);
const branches = wide.parts.filter(part => part.type === 'line' && !part.arrow);
assert.equal(branches.length, 4);
const trunk = branches.find(line => line.x1 === line.x2 && line.y1 === boxes[1].y + boxes[1].h);
assert(trunk.x1 > boxes[1].x && trunk.x1 < boxes[1].x + boxes[1].w);
const rail = branches.find(line => line.y1 === trunk.y2 && line.y1 === line.y2);
for (const substep of boxes.slice(2, 4)) {
  const center = substep.x + substep.w / 2;
  assert(center > rail.x1 - .001 && center < rail.x2 + .001);
  assert(branches.some(line => Math.abs(line.x1 - center) < .001 && line.x1 === line.x2 && line.y1 === rail.y1 && line.y2 === substep.y));
}

const manyDetails = maps.layout({ kind: 'flow', options: { 'stages-per-row': '3' }, stages: [
  { text: 'First', details: ['A', 'B', 'C', 'D', 'E'] }, { text: 'Second', details: [] }, { text: 'Third', details: [] }
] }, 540);
const [parent, ...details] = manyDetails.parts.filter(part => part.type === 'rect').slice(0, 6);
assert.equal(details[0].y, details[1].y);
assert.equal(details[2].y, details[3].y);
assert(details[2].y > details[1].y + details[1].h && details[4].y > details[3].y + details[3].h);
const sideConnector = manyDetails.parts.find(line => line.type === 'line' && line.x1 === line.x2 && line.y1 === parent.y + parent.h);
assert(sideConnector.x1 < Math.min(...details.map(box => box.x)));
assert(sideConnector.y2 > details[3].y + details[3].h);

const configuredSource = `:::thinking-map flow stages-per-row=3 stage-height=.75in substep-height=48px
1. Prepare
   - Cut
   -
:::row-break
2. Assemble
3. Attach base
4. Test it
5. Revise
:::`;
const configured = maps.read(configuredSource.split('\n'), 0);
assert(configured.closed);
assert.deepEqual(configured.warnings, []);
assert(configured.map.stages[1].breakBefore);
assert.equal(maps.serialize(configured.map), configuredSource);
for (const isSlide of [false, true]) {
  const sized = maps.layout(configured.map, 800, { isSlide });
  const [first, detail1, detail2, second, third, fourth, fifth] = sized.parts.filter(part => part.type === 'rect');
  assert([first, second, third, fourth, fifth].every(box => box.h === 72));
  assert.equal(detail1.h, 48);
  assert.equal(detail2.h, 48);
  assert.equal(detail1.y, detail2.y);
  assert(second.y > detail2.y + detail2.h && second.x > first.x);
  assert(second.y === third.y && third.y === fourth.y && second.x > third.x && third.x > fourth.x);
  assert(fifth.y > fourth.y + fourth.h);
  assert(sized.parts.some(line => line.type === 'line' && line.x1 !== line.x2 && line.y1 === line.y2 &&
    line.y1 > detail2.y + detail2.h && line.y1 < second.y), 'A forced wrap crosses the gap below the substeps');
  assert.equal(sized.parts.filter(part => part.arrow).length, 4);
}
const invalidOptions = maps.read([':::thinking-map flow stages-per-row=0 stage-height=6% substep-height=0px surprise=1', '1. Step', ':::row-break', ':::'], 0);
assert(invalidOptions.closed);
assert.deepEqual(invalidOptions.map.options, {});
assert.equal(invalidOptions.warnings.length, 5);
assert(!maps.optionError('stage-height', '2.54cm'));
assert(maps.optionError('stages-per-row', '1.5'));
const taller = maps.read([':::thinking-map flow stage-height=10px', '1. A longer label can wrap in a small stage box', ':::'], 0);
assert(maps.layout(taller.map, 145).parts[0].h > 40, 'Text increases the minimum box height to prevent clipping');

const stages = Array.from({ length: 7 }, (_, n) => ({ text: 'Stage ' + (n + 1), details: [] }));
const wrapped = maps.layout({ kind: 'flow', stages }, 510);
assert(wrapped.parts.some(part => part.arrow && part.x2 < part.x1), 'The return row has arrows in reading order');
assert(wrapped.parts.some(part => part.type === 'line' && part.y2 > part.y1), 'The rows stay connected');
assert.equal(wrapped.parts.filter(part => part.arrow).length, stages.length - 1);
const circleLayout = maps.layout(circle.map, 420);
assert.equal(circleLayout.parts.filter(part => part.type === 'ellipse').length, 2);
assert.equal(circleLayout.parts.filter(part => part.type === 'rect').length, 1);
assert(!circleLayout.crowded);
const compactCircle = maps.layout(circle.map, 840, { isSlide: true, maxHeight: 485 });
assert(compactCircle.parts.some(part => part.lines?.join(' ') === 'Stable structures'), 'A common two-word topic wraps at the space');
assert.match(maps.markup(maps.layout({ ...circle.map, ideas: ['<tag>'] }, 420), 'circle'), /&lt;tag&gt;/);

const linkedCircleSource = `:::thinking-map circle inner-diameter=1.5in outer-diameter=3in frame-width=5in frame-height=4in
topic: [Structures](https://example.com/topic)
- [Example](https://example.com/idea)
frame: [Sources](https://example.com/frame)
:::`;
const linkedCircle = maps.read(linkedCircleSource.split('\n'), 0);
assert.deepEqual(linkedCircle.warnings, []);
assert.equal(maps.serialize(linkedCircle.map), linkedCircleSource);
for (const isSlide of [false, true]) {
  const geometry = maps.layout(linkedCircle.map, 700, { isSlide });
  const [frame, outer, inner] = geometry.parts.filter(part => part.type === 'rect' || part.type === 'ellipse');
  assert.deepEqual([outer.w, outer.h, inner.w, inner.h], [288, 288, 144, 144]);
  assert.deepEqual([frame.w, frame.h], [480, 384]);
  assert(!geometry.dimensionWarning);
  assert.equal(outer.x + outer.w / 2, inner.x + inner.w / 2);
  assert(geometry.parts.some(part => part.lines?.length === 1 && part.lines[0] === 'Structures'));
  assert.match(maps.markup(geometry, 'circle'), /href="https:\/\/example.com\/frame"/);
}
assert.equal(maps.read([':::thinking-map circle frame-width=5in', 'topic:', ':::'], 0).map.frame, '');
assert(maps.circleSizeError({ 'inner-diameter': '4in', 'outer-diameter': '3in' }));
assert(maps.layout({ ...linkedCircle.map, options: { ...linkedCircle.map.options, 'frame-height': '1in' } }, 700).dimensionWarning);
const linkedFlowSource = `:::thinking-map flow
1. Read [the reference with several words](https://example.com/reading?a=1&b=2)
   - [Continue](#slide-2)
2. A [bad link](javascript:alert(1))
:::`;
const linkedFlow = maps.read(linkedFlowSource.split('\n'), 0);
const linkedGeometry = maps.layout(linkedFlow.map, 145);
const linkLines = linkedGeometry.parts.find(part => part.lineRuns?.some(line => line.some(run => run.href?.includes('/reading')))).lineRuns;
assert(linkLines.filter(line => line.some(run => run.href?.includes('/reading'))).length > 1);
const linkedMarkup = maps.markup(linkedGeometry, 'flow');
assert.match(linkedMarkup, /href="https:\/\/example.com\/reading\?a=1&amp;b=2"/);
assert.match(linkedMarkup, /href="#slide-2"/);
assert.doesNotMatch(linkedMarkup, /href="javascript:/);
assert.doesNotMatch(maps.markup(linkedGeometry, 'flow', { links: false }), /href=/);

const treeSource = `:::thinking-map tree
topic: Materials
- Metals
  - Steel
  -
- Polymers
  - Thermoplastics
    - [Acrylic](https://example.com/acrylic)
- [Ceramics](#slide-2)
  - Porcelain
:::`;
const tree = maps.read(treeSource.split('\n'), 0);
assert(tree.closed);
assert.deepEqual(tree.warnings, []);
assert.equal(maps.serialize(tree.map), treeSource);
assert.deepEqual(tree.map.categories[0].children[1], { text: '', children: [] });
assert.equal(tree.map.categories[1].children[0].children[0].text, '[Acrylic](https://example.com/acrylic)');
const regrouped = maps.read(treeSource.replace(/^ +/gm, indent => indent + indent).split('\n'), 0);
assert.deepEqual(regrouped.map, tree.map, 'Deeper indentation keeps the same parent-child relationships');
assert.deepEqual(maps.read(maps.serialize(maps.blank('tree')).split('\n'), 0).map, maps.blank('tree'));
const blankTree = maps.layout(maps.blank('tree'), 615);
assert(blankTree.parts.every(part => part.type === 'line'), 'The blank Tree Map draws rules and connectors');
const blankDetailLines = blankTree.parts.filter(part => part.strokeWidth === 1);
assert.equal(blankDetailLines.length, 9);
for (const y of [205.5, 252, 298.5]) {
  const row = blankDetailLines.filter(line => line.y1 === y && line.y2 === y);
  assert.equal(row.length, 3, 'The worksheet has an aligned writing line in each column');
  assert(row.every(line => line.x2 - line.x1 > 150 && line.x2 - line.x1 < 160));
}
const categoryLines = blankTree.parts.filter(line => line.y1 === 159 && line.y2 === 159);
assert.equal(categoryLines.length, 3);
assert(blankDetailLines.every(line => categoryLines.some(category => category.x1 < line.x1 && category.x2 > line.x2)));
assert(blankTree.parts.some(line => line.y1 === 19 && line.y2 === 19 && Math.abs(line.x2 - line.x1 - 335) < 5));
assert(blankTree.parts.some(line => line.y1 === 66 && line.y2 === 66));
assert.equal(blankTree.parts.filter(line => line.x1 === line.x2 && line.y2 === 121).length, 3);
assert(blankTree.parts.filter(line => line.x1 === line.x2).every(line => line.y2 < 159));
assert(maps.layout(maps.blank('tree'), 1160, { isSlide: true, maxHeight: 500 }).h <= 500);
for (const isSlide of [false, true]) {
  const geometry = maps.layout(tree.map, 720, { isSlide, maxHeight: 500 });
  const labels = new Map(geometry.parts.filter(part => part.type === 'text').map(part => [part.lines.join(' '), part]));
  const [metals, polymers, ceramics] = ['Metals', 'Polymers', 'Ceramics'].map(label => labels.get(label));
  assert.equal(metals.y, polymers.y);
  assert.equal(polymers.y, ceramics.y);
  assert(metals.x < polymers.x && polymers.x < ceramics.x);
  assert(labels.get('Materials').y < metals.y);
  const subcategory = labels.get('Thermoplastics'), acrylic = labels.get('Acrylic');
  assert(subcategory.x > polymers.x && acrylic.x > subcategory.x);
  assert(acrylic.y > subcategory.y && subcategory.y > polymers.y);
  assert.equal(acrylic.align, 'left');
  assert(!geometry.tooNarrow);
  assert(geometry.parts.every(part => part.type === 'line' || part.y + part.h <= geometry.h));
  assert.match(maps.markup(geometry, 'tree'), /href="https:\/\/example\.com\/acrylic"/);
}
const manyCategories = { ...tree.map, categories: Array.from({ length: 6 }, (_, n) => ({ text: 'Group ' + (n + 1), children: [] })) };
const treeRows = maps.layout(manyCategories, 410);
const firstGroup = treeRows.parts.find(part => part.lines?.join(' ') === 'Group 1');
const lastGroup = treeRows.parts.find(part => part.lines?.join(' ') === 'Group 6');
assert(lastGroup.y > firstGroup.y);
assert(treeRows.parts.some(part => part.type === 'line' && part.x1 === 1 && part.x2 === 1 && part.y2 > firstGroup.y),
  'A side rail connects wrapped category rows back to the topic');

const deckStart = '---\ntype: slides\naspect: 4:3\n---\n';
const text = deckStart + '# Design process\n\n' + flowSource + '\n\n---\n\n' + circleSource;
const deck = slides.parse(text.replace(/\n/g, '\r\n'));
assert.equal(deck.slides.length, 2);
assert.deepEqual(deck.slides.map(slide => slide.blocks[0].type), ['thinking-map', 'thinking-map']);
assert.deepEqual(deck.slides[0].blocks[0].map, flow.map);
assert.equal(deck.slides[0].blocks[0].sourceStart, 6);
assert.equal(deck.slides[0].blocks[0].sourceEnd, 13);
assert(!slides.scene(deck, 0).overflow);
assert(!slides.scene(deck, 1).overflow);
for (const [markup, expectedMap] of [[flowSource, flow.map], [treeSource, tree.map]]) {
  const columns = slides.parse(deckStart + ':::columns\n:::column\n' + markup + '\n:::column\nNext column\n:::');
  assert.equal(columns.slides[0].blocks[0].columns[0][0].type, 'thinking-map');
  assert.deepEqual(columns.slides[0].blocks[0].columns[0][0].map, expectedMap);
  assert.equal(columns.slides[0].blocks[0].columns[1][0].runs[0].text, 'Next column');
}
const malformed = slides.parse(deckStart + ':::thinking-map flow\n1. Step\n\nFollowing paragraph');
assert(malformed.slides[0].warnings.includes(maps.warning));
assert.equal(malformed.slides[0].blocks[0].runs[0].text, 'Following paragraph');
const fenced = slides.parse(deckStart + '```markdown\n' + flowSource + '\n```');
assert(fenced.slides[0].blocks.every(block => block.type !== 'thinking-map'));

(async () => {
  const { buffer } = await buildPresentation([text, configuredSource, linkedFlowSource, linkedCircleSource, treeSource].join('\n\n---\n\n'));
  const zip = await Zip.loadAsync(buffer, { checkCRC32: true });
  const flowXml = await zip.file('ppt/slides/slide1.xml').async('string');
  const circleXml = await zip.file('ppt/slides/slide2.xml').async('string');
  const configuredXml = await zip.file('ppt/slides/slide3.xml').async('string');
  const exportedText = [...flowXml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(match => match[1]).join(' ');
  assert.match(exportedText, /Cut the pieces/);
  assert.match(exportedText, /Join the pieces/);
  assert.equal([...flowXml.matchAll(/<a:tailEnd type="triangle"\/>/g)].length, 2);
  assert.equal([...circleXml.matchAll(/prst="ellipse"/g)].length, 2);
  assert.match(circleXml, /<a:t>Results from testing our models<\/a:t>/);
  assert.equal([...configuredXml.matchAll(/<a:(?:head|tail)End type="triangle"\/>/g)].length, 4);
  assert.match(configuredXml, /<a:ext cx="\d+" cy="685800"/, 'Export uses the requested 0.75 inch stage height');
  assert.match(configuredXml, /<a:ext cx="\d+" cy="457200"/, 'Export uses the requested 48 pixel substep height');
  const linkedXml = await zip.file('ppt/slides/slide4.xml').async('string');
  const linkRels = await zip.file('ppt/slides/_rels/slide4.xml.rels').async('string');
  assert.match(linkedXml, /<a:hlinkClick[^>]+action="ppaction:\/\/hlinksldjump"/);
  assert.match(linkRels, /Target="slide2\.xml"/);
  assert.match(linkRels, /https:\/\/example\.com\/reading\?a=1&amp;b=2/);
  const sizedCircleXml = await zip.file('ppt/slides/slide5.xml').async('string');
  assert.match(sizedCircleXml, /<a:ext cx="2743200" cy="2743200"/);
  assert.match(sizedCircleXml, /<a:ext cx="1371600" cy="1371600"/);
  assert.match(sizedCircleXml, /<a:ext cx="4572000" cy="3657600"/);
  const treeXml = await zip.file('ppt/slides/slide6.xml').async('string');
  const treeLinks = await zip.file('ppt/slides/_rels/slide6.xml.rels').async('string');
  assert.match(treeXml, /<a:t>Thermoplastics<\/a:t>/);
  assert.match(treeXml, /algn="l"/);
  assert.match(treeXml, /prst="line"/);
  assert.match(treeXml, /<a:ln w="9525"/, 'Writing lines are thinner than the tree connectors');
  assert.match(treeLinks, /Target="slide2\.xml"/);
  assert.match(treeLinks, /Target="https:\/\/example\.com\/acrylic"/);
  assert.doesNotMatch(flowXml + circleXml + configuredXml + treeXml, /<p:pic>/);
  console.log('Thinking Map grammar, blank boxes, layout, source ranges, and editable PowerPoint export passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
