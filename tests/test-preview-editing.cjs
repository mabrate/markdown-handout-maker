'use strict';
const { chromium, _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const handout = [
  '---', 'layout: letter', '---', '# Field notes #', '', 'A plain paragraph.',
  'Continued on the next source line.', '', 'Observations', '------------', '', '- Repeat', '  - Repeat', '', ':::checklist',
  '- Checklist item', ':::', '', ':::question id=pond type=short lines=2', 'Describe the pond.',
  ':::answer', 'Teacher answer.', ':::', ':::', '', 'Keep a [web link](https://example.com).', '',
  '| Item | Count |', '| --- | ---: |', '| Seeds | 3 |', 'Unbordered | Edge', '',
  '<table class="worksheet-table">', '<tbody>', '<tr><td>Keep</td><td></td></tr>', '</tbody>', '</table>'
].join('\n');
const slides = [
  '---', 'type: slides', '---', '# First slide', '', '- Evidence', '', ':::text x=10% y=55% width=80%',
  '**Your title here**', ':::', '', '| Item | Count |', '| --- | ---: |', '| Seeds | 3 |', '', '---', '# Second slide'
].join('\n');

(async () => {
  let browser, electron, profile;
  try {
    let page;
    if (process.env.NATIVE_ELECTRON) {
      profile = await fs.mkdtemp(path.join(os.tmpdir(), 'preview-editing-'));
      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      electron = await _electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..'), '--no-sandbox', '--user-data-dir=' + profile], env });
      page = await electron.firstWindow();
      await page.waitForLoadState('load');
    } else {
      browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
      page = await browser.newPage({ viewport: { width: 1460, height: 940 } });
      await page.addInitScript(() => { window.handoutDesktop = { onMenuCommand: callback => { window.menu = callback; } }; });
      await page.goto(pathToFileURL(path.join(__dirname, '../renderer/index.html')).href);
    }
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const source = page.locator('#source'), preview = page.locator('#preview');
    const text = preview.getByRole('textbox', { name: 'Element text' });
    const undoKey = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
    const selectedMarkdown = () => source.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd));
    await source.fill(handout);
    await preview.getByText('A plain paragraph.', { exact: false }).waitFor();

    await preview.locator('h1').click();
    assert.equal(await preview.locator('h1.is-preview-selected').count(), 1);
    assert.equal(await selectedMarkdown(), '# Field notes #');
    assert.equal(await text.count(), 0);
    const headingFont = await preview.locator('h1').evaluate(node => getComputedStyle(node).font);
    await preview.locator('h1').dblclick();
    assert.equal(await text.innerText(), 'Field notes');
    assert.equal(await text.evaluate(node => node.tagName), 'H1');
    assert.equal(await text.getAttribute('contenteditable'), 'plaintext-only');
    assert.equal(await text.evaluate(node => getComputedStyle(node).font), headingFont);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    for (const name of ['Show in Markdown', 'Edit text', 'Apply', 'Cancel']) {
      assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0);
    }
    await text.fill('Draft title');
    assert.equal(await preview.locator('h1').innerText(), 'Draft title');
    assert.equal(await source.inputValue(), handout, 'Editing is a draft until clicking away');
    await page.keyboard.press(undoKey);
    assert.equal(await preview.locator('h1').innerText(), 'Field notes', 'Undo within an edit affects the draft');
    await text.fill('Draft title again');
    await page.keyboard.press('Escape');
    await text.waitFor({ state: 'hidden' });
    assert.equal(await preview.locator('h1').innerText(), 'Field notes');
    assert.equal(await source.inputValue(), handout);
    await preview.locator('h1').dblclick();
    await text.fill('Updated title #');
    await preview.locator('p').filter({ hasText: 'A plain paragraph.' }).click();
    await preview.getByRole('heading', { name: 'Updated title #', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Preview updated');
    assert.match(await source.inputValue(), /# Updated title \\# #/);
    assert.equal(await selectedMarkdown(), 'A plain paragraph.\nContinued on the next source line.');
    assert.match(await preview.locator('p.is-preview-selected').innerText(), /A plain paragraph/);
    await page.keyboard.press(undoKey);
    await preview.getByRole('heading', { name: 'Field notes', exact: true }).waitFor();
    assert.equal(await source.inputValue(), handout);
    await preview.getByRole('heading', { name: 'Observations', exact: true }).dblclick();
    await text.fill('Pond observations');
    await page.keyboard.press('Enter');
    assert.match(await source.inputValue(), /Pond observations\n------------/);

    const nested = preview.locator('li li');
    const parentItem = preview.locator('li:has(> ul)');
    await parentItem.dblclick({ position: { x: 40, y: 5 } });
    await text.fill('Parent draft');
    assert.equal(await nested.innerText(), 'Repeat', 'Editing a parent item leaves nested items in place');
    await page.keyboard.press('Escape');
    await nested.click();
    assert.equal(await preview.locator('li li.is-preview-selected').count(), 1);
    await nested.dblclick();
    await text.fill('Nested observation');
    await preview.locator('.checklist li').click();
    assert.match(await source.inputValue(), /- Repeat\n  - Nested observation/);
    await preview.locator('.checklist li').dblclick();
    await text.fill('Check this item');
    await preview.locator('.question-prompt').click();
    assert.match(await source.inputValue(), /:::checklist\n- Check this item\n:::/);

    await preview.locator('.question-prompt').dblclick();
    await text.fill('What changes *here*? {{lines:9}}');
    await page.keyboard.press('Enter');
    assert.match(await source.inputValue(), /What changes \\\*here\\\*\?/);
    await preview.locator('.question-prompt .paragraph').getByText('What changes *here*? {{lines:9}}', { exact: true }).waitFor();
    assert.equal(await preview.locator('.question .answer-line').count(), 2);
    assert.match(await source.inputValue(), /:::answer\nTeacher answer\.\n:::/);

    await page.getByRole('button', { name: 'Collapse Markdown editor' }).click();
    const paragraph = preview.locator('p').filter({ hasText: 'A plain paragraph.' });
    const paragraphText = await paragraph.innerText();
    await paragraph.dblclick();
    assert.equal(await text.innerText(), paragraphText);
    await text.fill('Edited from the preview with the pane closed.');
    await dragFromBlankSpace(text, 'Edited from the preview with the pane closed.');
    const linkedParagraph = preview.locator('p').filter({ hasText: 'Keep a' });
    await linkedParagraph.click();
    await preview.getByText('Edited from the preview with the pane closed.', { exact: true }).waitFor();
    assert.equal(await source.isVisible(), false);
    assert.equal(await selectedMarkdown(), 'Keep a [web link](https://example.com).');
    await page.locator('.panel-toggle[data-panel="editor"]').evaluate(button => button.click());
    await linkedParagraph.dblclick();
    assert.equal(await text.count(), 0, 'Mixed formatting stays in the highlighted Markdown');

    await preview.locator('.md-table td').first().dblclick();
    await text.fill('Seeds | growth');
    await page.keyboard.press('Tab');
    await assertActiveCell(1, 1, '3');
    assert.match(await source.inputValue(), /\| --- \| ---: \|\n\| Seeds \\\| growth \| 3 \|/);
    await page.keyboard.press('Shift+Tab');
    await assertActiveCell(1, 0, 'Seeds | growth');
    await page.keyboard.press('Shift+Enter');
    await assertActiveCell(0, 0, 'Item');
    await page.keyboard.press('ArrowRight');
    await assertActiveCell(0, 1, 'Count');
    await page.keyboard.press('ArrowDown');
    await assertActiveCell(1, 1, '3');
    await page.keyboard.press('Tab');
    await assertActiveCell(2, 0, 'Unbordered');
    await page.keyboard.press('Shift+Tab');
    await assertActiveCell(1, 1, '3');
    await page.keyboard.press('ArrowUp');
    await assertActiveCell(0, 1, 'Count');
    await page.keyboard.press('ArrowLeft');
    await assertActiveCell(0, 0, 'Item');
    await page.keyboard.press('Enter');
    await assertActiveCell(1, 0, 'Seeds | growth');
    await text.fill('Draft text');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await assertActiveCell(1, 0, 'Draft text');
    await page.keyboard.press('Escape');

    await preview.locator('.md-table td').getByText('Unbordered', { exact: true }).dblclick();
    await text.fill('');
    await page.keyboard.press('Tab');
    await assertActiveCell(2, 1, 'Edge');
    await page.keyboard.press('Tab');
    await text.waitFor({ state: 'hidden' });
    assert.deepEqual(await preview.locator('.md-table tbody tr').last().locator('td').allTextContents(), ['', 'Edge']);
    assert.match(await source.inputValue(), /\n\| \| Edge\n/);
    const tableEdit = await source.inputValue();
    await page.keyboard.press(undoKey);
    await preview.locator('.md-table td').getByText('Unbordered', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /\| Seeds \\\| growth \| 3 \|/);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
    await page.waitForFunction(value => document.querySelector('#source').value === value, tableEdit);
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Preview updated');
    await preview.locator('.worksheet-table td').first().dblclick();
    await page.keyboard.press('ArrowRight');
    await assertActiveCell(0, 1, '');
    await text.fill('1 < 2 & 3');
    await page.keyboard.press('Enter');
    await preview.locator('.worksheet-table td').getByText('1 < 2 & 3', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /<tr><td>Keep<\/td><td>1 &lt; 2 &amp; 3<\/td><\/tr>/);

    await source.fill(slides);
    await page.locator('.slide-outline button[data-slide-index]').first().click();
    await preview.getByText('First slide', { exact: true }).dblclick();
    await text.fill('Revised slide!');
    await dragFromBlankSpace(text, 'Revised slide!');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Delete');
    assert.equal(await text.innerText(), 'Revised slide');
    assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'), '0');
    await page.locator('.slide-outline button[data-slide-index]').nth(1).click();
    await preview.getByText('Second slide', { exact: true }).waitFor();
    await page.locator('.slide-outline button[data-slide-index]').first().click();
    await preview.getByText('Revised slide', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /# Revised slide/);
    await preview.getByText('Evidence', { exact: true }).dblclick();
    await text.fill('New evidence');
    await page.keyboard.press('Enter');
    await preview.getByText('New evidence', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /- New evidence/);
    await preview.getByText('Your title here', { exact: true }).dblclick();
    assert.equal(await text.evaluate(node => getComputedStyle(node).fontWeight), '700');
    await text.fill('A positioned title');
    await page.keyboard.press('Enter');
    await preview.getByText('A positioned title', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /:::text x=10% y=55% width=80%\n\*\*A positioned title\*\*\n:::/);
    await preview.locator('.slide-canvas th').first().dblclick();
    await page.keyboard.press('Enter');
    await assertActiveCell(1, 0, 'Seeds');
    await page.keyboard.press('ArrowRight');
    await assertActiveCell(1, 1, '3');
    await text.fill('4');
    await page.keyboard.press('Enter');
    await preview.locator('.slide-canvas td').getByText('4', { exact: true }).waitFor();
    assert.match(await source.inputValue(), /\| Seeds \| 4 \|/);
    assert.match(await source.inputValue(), /# Second slide$/);
    assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'), '0');
    await expectSelectionHiddenInPrint();
    await verifyListEditing();
    await verifyDelete();
    await verifyInsertAfter();
    assert.deepEqual(errors, []);
    console.log('Live handout and slide edits, list and table navigation, exact preview text selection and linking, Delete, Undo, and print passed');

    async function assertActiveCell(row, column, value) {
      assert.deepEqual(await text.evaluate(cell => ({
        row: cell.parentElement.rowIndex, column: cell.cellIndex, focused: document.activeElement === cell
      })), { row, column, focused: true });
      assert.equal((await text.innerText()).trim(), value);
    }

    async function verifyInsertAfter() {
      const fixture = [
        '---', 'type: slides', '---', ':::fit', '# Main title', '', ':::columns', ':::column',
        'Left column starts here.', '', 'Left column ends here.', ':::column', 'Right column.', ':::', '',
        '| Item | Count |', '| --- | --- |', '| Seeds | 3 |', '', 'After the table.', ':::', '',
        '---', '# Next slide'
      ].join('\n');
      const plus = preview.getByRole('button', { name: 'Insert after this element', exact: true });
      const wheel = page.getByRole('dialog', { name: 'Insert element', exact: true });
      const pick = async (category, option) => {
        await wheel.getByRole('button', { name: category, exact: true }).hover();
        await wheel.getByRole('button', { name: option, exact: true }).click();
      };
      await source.fill(fixture);
      await page.locator('.slide-outline button[data-slide-index="0"]').click();
      await preview.getByText('Left column starts here.', { exact: true }).hover();
      await plus.click();
      await pick('Text', 'Paragraph');
      assert.match(await source.inputValue(), /Left column starts here\.\n\nAdd your text here\.\n\nLeft column ends here\.\n:::column\nRight column\./);
      await page.keyboard.press(undoKey);
      await page.waitForFunction(expected => document.querySelector('#source').value === expected, fixture);
      await preview.getByText('Add your text here.', { exact: true }).waitFor({ state: 'hidden' });
      await preview.getByRole('cell', { name: 'Seeds', exact: true }).click();
      await page.keyboard.press('Insert');
      await pick('Slide', 'Centered Text');
      assert.match(await source.inputValue(), /\| Seeds \| 3 \|\n\n:::center\n## Centered text[\s\S]+After the table\.\n:::\n\n---\n# Next slide$/);
      await page.waitForFunction(() => document.querySelector('#status').textContent === 'Slide preview updated');
      assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'), '0');

      const listSource = [
        '---', 'type: slides', '---', '# List placement', '', '- Parent bullet', '  - Nested bullet',
        '- Following bullet', '', ':::list columns=2', '1. First numbered item', '2. Second numbered item',
        ':::', '', 'Following paragraph.'
      ].join('\n');
      await source.fill(listSource);
      await preview.getByText('Parent bullet', { exact: true }).hover();
      await plus.click();
      await pick('Text', 'Paragraph');
      assert.match(await source.inputValue(), /- Parent bullet\n  - Nested bullet\n\nAdd your text here\.\n\n- Following bullet/);
      await page.keyboard.press(undoKey);
      await preview.getByText('Add your text here.', { exact: true }).waitFor({ state: 'hidden' });
      await preview.getByText('First numbered item', { exact: true }).hover();
      await plus.click();
      await pick('Text', 'Paragraph');
      assert.match(await source.inputValue(), /:::list columns=2\n1\. First numbered item\n2\. Second numbered item\n:::\n\nAdd your text here\.\n\nFollowing paragraph\./);
    }

    async function verifyListEditing() {
      const list = '# Field notes\n\n- Collect pond samples\n- Observe **pond** plants near the pond\n  - Keep the nested bullet\n\n7. First numbered item\n8. Second numbered item';
      await source.fill(list);
      const first = preview.getByText('Collect pond samples', { exact: true });
      await first.dblclick();
      await text.press('End');
      for (let i = 0; i < ' samples'.length; i++) await text.press('ArrowLeft');
      await text.press('Enter');
      assert.equal(await text.innerText(), 'samples');
      assert.equal(await text.evaluate(node => document.activeElement === node), true);
      assert.match(await source.inputValue(), /- Collect pond\n- samples\n- Observe/);
      const lineHeight = await text.evaluate(node => node.getBoundingClientRect().height);
      await text.press('End');
      await text.press('Enter');
      assert.equal(await text.innerText(), '');
      assert.ok(Math.abs(await text.evaluate(node => node.getBoundingClientRect().height) - lineHeight) < 1);
      assert.equal(await preview.locator('.preview-list-editing').count(), 1);
      await text.press('Enter');
      await text.waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /- samples\n- Observe/);

      const pond = preview.locator('li strong');
      await dragWord(pond, 'pond');
      await page.waitForFunction(() => document.querySelector('.source-selection-highlight mark')?.textContent === 'pond');
      assert.equal(await selectedMarkdown(), 'pond');
      const offset = await source.evaluate(node => node.selectionStart);
      assert.equal(offset, (await source.inputValue()).indexOf('**pond**') + 2);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
      const link = page.getByRole('dialog', { name: 'Insert link', exact: true });
      await link.waitFor();
      assert.equal(await link.getByLabel('Link text').inputValue(), 'pond');
      await link.getByLabel('Web address').fill('https://example.com/pond');
      await link.getByRole('button', { name: 'Insert link', exact: true }).click();
      assert.match(await source.inputValue(), /- Observe \*\*\[pond\]\(https:\/\/example\.com\/pond\)\*\* plants near the pond\n  - Keep the nested bullet/);
      const linkedBullet = preview.locator('li').filter({ hasText: 'Observe pond plants near the pond' }).first();
      await dragWord(linkedBullet, 'pond', true);
      await page.waitForFunction(() => document.querySelector('#source').selectionStart === document.querySelector('#source').value.indexOf('pond\n  - Keep'));
      const insertMenu = page.getByRole('dialog', { name: 'Insert element' });
      await linkedBullet.click({ button: 'right', position: { x: 18, y: 5 } });
      await insertMenu.getByRole('button', { name: 'Text', exact: true }).hover();
      await insertMenu.getByRole('button', { name: 'Link…', exact: true }).click();
      await link.waitFor();
      assert.equal(await link.getByLabel('Link text').inputValue(), 'pond');
      await link.getByLabel('Web address').fill('https://example.com/after');
      await link.getByRole('button', { name: 'Insert link', exact: true }).click();
      assert.match(await source.inputValue(), /plants near the \[pond\]\(https:\/\/example\.com\/after\)\n  - Keep/);

      const numbered = preview.getByText('Second numbered item', { exact: true });
      await numbered.dblclick();
      await text.press('End');
      await text.press('Enter');
      await text.fill('Third numbered item');
      await text.press('ArrowUp');
      assert.equal(await text.innerText(), 'Second numbered item');
      assert.match(await source.inputValue(), /8\. Second numbered item\n9\. Third numbered item$/);
      await preview.getByText('Third numbered item', { exact: true }).click();
      assert.equal(await text.innerText(), 'Third numbered item');
      await text.press('Escape');

      await source.fill('---\ntype: slides\n---\n# A slide with bullets\n\n- Slide sample item\n- Keep the next slide bullet');
      const bullet = preview.locator('.slide-text').filter({ hasText: /^Slide sample item$/ });
      await bullet.dblclick();
      const rowHeight = await text.evaluate(node => parseFloat(node.style.height));
      await text.press('End');
      await text.press('Enter');
      assert.equal(await text.innerText(), '');
      assert.ok(Math.abs(await text.evaluate(node => parseFloat(node.style.height)) - rowHeight) < 1, 'An empty bullet uses the same line height as its neighbors');
      await assertSingleSlideOutline();
      await text.fill('Added from preview');
      await text.press('Home');
      await text.press('ArrowUp');
      assert.equal(await text.innerText(), 'Slide sample item');
      await assertSingleSlideOutline();
      await text.press('ArrowRight');
      assert.equal(await text.innerText(), 'Added from preview');
      await assertSingleSlideOutline();
      await text.press('End');
      await text.press('Shift+Home');
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
      await link.waitFor();
      assert.equal(await link.getByLabel('Link text').inputValue(), 'Added from preview');
      await link.getByLabel('Web address').fill('https://example.com/new');
      await link.getByRole('button', { name: 'Insert link', exact: true }).click();
      assert.match(await source.inputValue(), /- Slide sample item\n- \[Added from preview\]\(https:\/\/example\.com\/new\)\n- Keep the next slide bullet$/);
    }

    async function assertSingleSlideOutline() {
      assert.deepEqual(await preview.evaluate(node => {
        const outlined = [...node.querySelectorAll('.is-preview-selected, .slide-positioned-host.is-selected')]
          .filter(element => getComputedStyle(element).outlineStyle !== 'none');
        return { count: outlined.length, onActiveBullet: outlined[0] === document.activeElement };
      }), { count: 1, onActiveBullet: true });
    }

    async function dragWord(locator, word, last = false) {
      await locator.scrollIntoViewIfNeeded();
      const point = await locator.evaluate((node, { word, last }) => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const candidates = [];
        while (walker.nextNode()) if (walker.currentNode.data.includes(word)) candidates.push(walker.currentNode);
        const text = last ? candidates.at(-1) : candidates[0];
        const range = document.createRange();
        const offset = last ? text.data.lastIndexOf(word) : text.data.indexOf(word);
        range.setStart(text, offset); range.setEnd(text, offset + word.length);
        const rect = range.getBoundingClientRect();
        return { x: rect.left + 1, end: rect.right - 1, y: rect.top + rect.height / 2 };
      }, { word, last });
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await page.mouse.move(point.end, point.y, { steps: 6 });
      await page.mouse.up();
    }

    async function verifyDelete() {
      const deleteHandout = [
        '# Keep heading', '', 'Remove this paragraph.', '', '- Parent item', '  - Child item', '- Keep sibling', '',
        'Keep ![Left](../demo/pond-example.svg) beside ![Right](../demo/pond-example.svg){width=1in} and this text.', '',
        '| Item | Count |', '| --- | ---: |', '| Seeds | 3 |', '',
        ':::question type=short lines=2', 'Remove this question.', ':::answer', 'Its answer.', ':::', ':::', '',
        '<p>Keep the first HTML paragraph.</p><p>Remove the second HTML paragraph.</p>', '', 'Keep final paragraph.'
      ].join('\n');
      await source.fill(deleteHandout);
      const paragraph = preview.getByText('Remove this paragraph.', { exact: true });
      await paragraph.click();
      await page.keyboard.press('Delete');
      await paragraph.waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /# Keep heading\n{2,}- Parent item/);
      await page.keyboard.press(undoKey);
      await paragraph.waitFor();
      assert.equal(await source.inputValue(), deleteHandout);

      await paragraph.dblclick();
      await text.press('Home');
      await text.press('Delete');
      assert.equal(await text.innerText(), 'emove this paragraph.');
      await text.press('Escape');
      assert.equal(await source.inputValue(), deleteHandout);

      const nestedList = preview.locator('li:has(> ul)');
      await nestedList.click({ position: { x: 40, y: 5 } });
      await page.keyboard.press('Delete');
      await preview.getByText('Parent item', { exact: true }).waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /\n- Child item\n- Keep sibling/);

      await preview.getByAltText('Right', { exact: true }).click();
      await page.keyboard.press('Delete');
      await preview.getByAltText('Right', { exact: true }).waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /Keep !\[Left\]\(\.\.\/demo\/pond-example\.svg\) beside {2}and this text\./);

      await preview.locator('.md-table td').last().click();
      await page.keyboard.press('Delete');
      await page.waitForFunction(() => document.querySelector('#preview .md-table td:last-child').textContent === '');
      assert.match(await source.inputValue(), /\| --- \| ---: \|\n\| Seeds \| {2}\|/);

      await preview.getByText('Remove this question.', { exact: true }).click();
      await page.keyboard.press('Delete');
      await preview.locator('.question').waitFor({ state: 'hidden' });
      assert.ok(!(await source.inputValue()).includes('Its answer.'));
      assert.match(await source.inputValue(), /Keep final paragraph\.$/);

      const htmlParagraph = preview.getByText('Remove the second HTML paragraph.', { exact: true });
      await htmlParagraph.click();
      await page.keyboard.press('Delete');
      await htmlParagraph.waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /<p>Keep the first HTML paragraph\.<\/p>/);

      const deleteSlides = '---\ntype: slides\n---\n# Remove only title\n\n---\n# Keep second\n\nRemove this caption. ![Keep picture](../demo/pond-example.svg){width=1in}\n\n:::text x=10% y=55% width=80%\n**Delete positioned text**\n:::\n';
      await source.fill(deleteSlides);
      await page.locator('.slide-outline button[data-slide-index]').first().click();
      await preview.getByText('Remove only title', { exact: true }).click();
      await page.keyboard.press('Delete');
      await preview.getByText('Remove only title', { exact: true }).waitFor({ state: 'hidden' });
      assert.equal(await page.locator('.slide-outline button[data-slide-index]').count(), 2);
      assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'), '0');
      await page.locator('.slide-outline button[data-slide-index]').nth(1).click();
      await preview.getByText('Delete positioned text', { exact: true }).click();
      await page.keyboard.press('Delete');
      await preview.locator('.slide-positioned-text').waitFor({ state: 'hidden' });
      const caption = preview.getByText('Remove this caption.', { exact: true });
      await caption.click();
      await page.keyboard.press('Delete');
      await caption.waitFor({ state: 'hidden' });
      assert.match(await source.inputValue(), /# Keep second\n\n!\[Keep picture\]\(\.\.\/demo\/pond-example\.svg\)\{width=1in\}\s*$/);
    }

    async function dragFromBlankSpace(field, expected) {
      const point = await field.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const ink = range.getBoundingClientRect(), box = element.getBoundingClientRect();
        return { start: Math.min(box.right - 3, ink.right + 25), end: ink.left - 1, y: ink.top + ink.height / 2, right: ink.right };
      });
      assert.ok(point.start > point.right, 'Start in blank space after the final character');
      await page.mouse.move(point.start, point.y);
      await page.mouse.down();
      await page.mouse.move(point.end, point.y, { steps: 8 });
      await page.mouse.up();
      assert.equal(await page.evaluate(() => window.getSelection().toString()), expected);
      assert.equal(await field.count(), 1, 'Dragging from blank space keeps the text editor active');
    }

    async function expectSelectionHiddenInPrint() {
      await preview.getByText('Revised slide', { exact: true }).click();
      const selected = preview.locator('.is-preview-selected');
      await selected.waitFor();
      await page.emulateMedia({ media: 'print' });
      assert.equal(await selected.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
      await page.emulateMedia({ media: 'screen' });
      await preview.getByText('Revised slide', { exact: true }).dblclick();
      await text.fill('Unapplied print draft');
      await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
      assert.equal(await text.innerText(), 'Revised slide');
      await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
      assert.equal(await text.innerText(), 'Unapplied print draft');
      await page.keyboard.press('Escape');
    }
  } finally {
    if (browser) await browser.close();
    if (electron) await electron.close();
    if (profile) await fs.rm(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
