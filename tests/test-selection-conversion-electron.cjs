'use strict';
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const slides = require('../renderer/slides');

(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'handout-convert-native-'));
  const root = path.join(temp, 'lesson');
  const materials = 'Ruler, "Tape, wide", Glue';
  const bullets = '- **Fold**\n- Cut';
  const data = 'Name\tScore\nA|B\t\nBo\t3';
  const prompts = '**What stayed the same?**\nWhat changed?';
  const paragraphs = ['**Observe**\nLook closely.', '**Explain**\nShare an idea.', '**Reflect**\nWrite a question.'];
  const panels = paragraphs.join('\n\n');
  const quiz = 'Which material folds easily?\n- Tape\nB. Paper *\n- Ruler';
  const lastLine = 'Keep this paragraph.';
  const handout = `# Materials\n\n${materials}\n\n${bullets}\n\n${data}\n\n${prompts}\n\n${quiz}\n\n${panels}\n\n${lastLine}\n\n## Practice\n`;
  const notes = 'Private, unshared notes';
  const deck = `---\ntype: slides\n---\n# First slide\n\nKeep this slide.\n\n${data}\n\n${panels}\n\n---\n# Second slide\n\n${materials}\n\n:::notes\n${notes}\n:::\n`;
  await fs.mkdir(root);
  await Promise.all([fs.writeFile(path.join(root, 'handout.md'), handout), fs.writeFile(path.join(root, 'deck.md'), deck)]);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const executablePath = process.env.HANDOUT_EXECUTABLE || require('electron');
  const appArgs = process.env.HANDOUT_EXECUTABLE ? [] : [path.resolve(__dirname, '..')];
  let application;
  try {
    application = await _electron.launch({ executablePath,
      args: [...appArgs, '--no-sandbox', '--user-data-dir=' + path.join(temp, 'profile')], env });
    const page = await application.firstWindow();
    await page.waitForLoadState('load');
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));

    await application.evaluate(({ dialog, BrowserWindow }, root) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
      BrowserWindow.getAllWindows()[0].webContents.send('menu:command', { command: 'open-folder' });
    }, root);
    const source = page.locator('#source');
    const dialog = page.getByRole('dialog', { name: 'Convert selection', exact: true });
    const preview = dialog.getByRole('region', { name: 'Conversion preview' });
    const format = dialog.getByLabel('Convert to');
    const widths = dialog.getByRole('textbox', { name: 'Column widths', exact: true });
    const applyButton = dialog.getByRole('button', { name: 'Apply', exact: true });
    const apply = () => applyButton.click();
    const load = async (filename, text) => {
      await page.locator('#file-tree').getByRole('button', { name: filename, exact: true }).click();
      await page.waitForFunction(value => document.querySelector('#source').value === value, text);
    };
    const select = text => source.evaluate((editor, text) => {
      const start = editor.value.indexOf(text);
      editor.focus();
      editor.setSelectionRange(start, start + text.length);
    }, text);
    const selection = () => source.evaluate(editor => editor.value.slice(editor.selectionStart, editor.selectionEnd));
    const menu = () => application.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('edit-convert-selection').click());
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    const openContext = async () => {
      if (process.platform === 'darwin') await source.click({ modifiers: ['Control'] });
      else await source.click({ button: 'right' });
      return page.getByRole('menu').filter({ has: page.getByRole('button', { name: 'Convert to list…', exact: true }) });
    };
    const contextAction = async name => (await openContext()).getByRole('button', { name, exact: true }).click();
    const shortcut = async (key, expected, shortcutModifier = modifier) => {
      await page.keyboard.press(`${shortcutModifier}+${key}`);
      await dialog.waitFor();
      assert.equal(await format.inputValue(), expected);
    };
    const undo = async original => {
      await page.keyboard.press(`${modifier}+z`);
      await page.waitForFunction(value => document.querySelector('#source').value === value, original);
    };

    await load('deck.md', deck);
    await load('handout.md', handout);
    await select(materials);
    const context = await openContext();
    assert.equal(await context.getByRole('button', { name: 'Convert to list…', exact: true }).getAttribute('aria-keyshortcuts'), `${modifier}+L`);
    await context.getByRole('button', { name: 'Convert to list…', exact: true }).click();
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel('Split by').inputValue(), 'commas');
    assert.equal(await format.locator('option[value="layout"]').getAttribute('hidden'), '');
    await format.selectOption('numbered');
    assert.deepEqual(await preview.locator('ol > li').allTextContents(), ['Ruler', 'Tape, wide', 'Glue']);
    await dialog.getByLabel('Split by').selectOption('lines');
    assert.deepEqual(await preview.locator('ol > li').allTextContents(), [materials]);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await source.inputValue(), handout);
    assert.equal(await selection(), materials);
    await openContext();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    assert.equal(await format.inputValue(), 'table');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await shortcut('l', 'bulleted');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });

    await select(bullets);
    await menu();
    await format.selectOption('checklist');
    assert.deepEqual(await preview.locator('.checklist > li').allTextContents(), ['Fold', 'Cut']);
    await apply();
    const checked = handout.replace(bullets, `:::checklist\n${bullets}\n:::`);
    assert.equal(await source.inputValue(), checked);
    await page.locator('#preview .checklist li').first().waitFor();
    await undo(handout);
    assert.equal(await selection(), bullets);
    await page.keyboard.press(`${modifier}+Shift+z`);
    assert.equal(await source.inputValue(), checked);
    await undo(handout);

    await select(materials);
    await shortcut('t', 'table');
    await dialog.getByLabel('Column heading').fill('Supplies');
    assert.equal(await preview.locator('th').textContent(), 'Supplies');
    await apply();
    assert.match(await source.inputValue(), /\| Supplies \|\n\| --- \|\n\| Ruler \|\n\| Tape, wide \|\n\| Glue \|/);
    await undo(handout);

    await select(data);
    await menu();
    await format.selectOption('table');
    assert.equal(await dialog.getByLabel('Split by').inputValue(), 'tabs');
    assert.deepEqual(await preview.locator('th').allTextContents(), ['Column 1', 'Column 2']);
    await dialog.getByLabel('First row is header').check();
    assert.deepEqual(await preview.locator('th').allTextContents(), ['Name', 'Score']);
    await apply();
    assert.match(await source.inputValue(), /\| A\\\|B \|  \|/);
    const printedTable = page.locator('#preview .md-table');
    await printedTable.waitFor();
    assert.deepEqual(await printedTable.locator('td').allTextContents(), ['A|B', '', 'Bo', '3']);
    await undo(handout);

    await select(data);
    await shortcut('t', 'table', 'Control');
    await dialog.getByLabel('First row is header').check();
    await widths.fill('60%, 20%');
    assert.equal(await applyButton.isDisabled(), true);
    await widths.fill('3, 1');
    assert.equal(await applyButton.isEnabled(), true);
    const customTable = preview.locator('table.worksheet-table');
    const columnWidths = table => table.locator('col').evaluateAll(columns => columns.map(column => column.style.width));
    assert.deepEqual(await columnWidths(customTable), ['75%', '25%']);
    await apply();
    const printedCustomTable = page.locator('#preview table.worksheet-table');
    await printedCustomTable.waitFor();
    assert.deepEqual(await columnWidths(printedCustomTable), ['75%', '25%']);
    assert.deepEqual(await printedCustomTable.locator('td').allTextContents(), ['A|B', '', 'Bo', '3']);
    assert.ok(await printedCustomTable.locator('th').evaluateAll(([first, second]) => first.offsetWidth > 2 * second.offsetWidth));
    await undo(handout);

    await select(prompts);
    await contextAction('Convert to questions…');
    await dialog.waitFor();
    assert.equal(await format.inputValue(), 'questions');
    const lineCount = dialog.getByRole('spinbutton', { name: 'Answer lines per question' });
    await lineCount.fill('0');
    assert.equal(await applyButton.isDisabled(), true);
    await lineCount.fill('2');
    assert.equal(await preview.locator('.answer-line').count(), 4);
    await apply();
    const below = '**What stayed the same?**\n\n{{lines:2}}\n\nWhat changed?\n\n{{lines:2}}';
    assert.equal(await source.inputValue(), handout.replace(prompts, below));
    await page.locator('#preview .answer-line').first().waitFor();
    assert.equal(await page.locator('#preview .answer-line').count(), 4);
    await undo(handout);

    await select(quiz);
    await contextAction('Make multiple choice…');
    const quizDialog = page.getByRole('dialog', { name: 'Make multiple choice', exact: true });
    assert.equal(await quizDialog.getByRole('textbox', { name: 'Question prompt', exact: true }).inputValue(), 'Which material folds easily?');
    const choices = quizDialog.getByRole('textbox', { name: /Answer choices/ });
    assert.equal(await choices.inputValue(), 'Tape\nPaper *\nRuler');
    await choices.fill('Tape');
    assert.equal(await choices.evaluate(field => field.checkValidity()), false);
    await choices.fill('Tape\nPaper *\nRuler');
    await quizDialog.getByRole('button', { name: 'Apply', exact: true }).click();
    assert.equal(await source.inputValue(), handout.replace(quiz, ':::question type=mc\nWhich material folds easily?\n- Tape\n- Paper *\n- Ruler\n:::'));
    const correctChoice = page.locator('#preview .mc-choice[data-correct="true"]');
    await correctChoice.waitFor();
    assert.equal(await correctChoice.locator('.choice-letter').textContent(), 'B.');
    assert.match(await correctChoice.textContent(), /Paper/);
    await undo(handout);
    assert.equal(await selection(), quiz);

    const openPanels = async () => {
      await select(panels);
      await contextAction('Create columns or cards…');
      await dialog.waitFor();
      assert.equal(await format.inputValue(), 'panels');
    };
    await openPanels();
    assert.equal(await preview.locator('.selection-panels > div').count(), 2);
    await apply();
    const columnsMarkup = `:::grid columns=2\n:::cell\n${paragraphs.slice(0, 2).join('\n\n')}\n:::cell\n${paragraphs[2]}\n:::`;
    assert.equal(await source.inputValue(), handout.replace(panels, columnsMarkup));
    const printedColumns = page.locator('#preview .grid');
    await printedColumns.waitFor();
    assert.equal(await printedColumns.locator('.grid-cell').count(), 2);
    await undo(handout);

    await openPanels();
    await dialog.getByLabel('Draw a box around each paragraph').check();
    assert.equal(await preview.locator('.selection-panels.cards > div').count(), 3);
    await apply();
    assert.match(await source.inputValue(), /:::grid columns=2 cards[\s\S]*:::grid columns=1 cards/);
    await page.locator('#preview .grid.cards .grid-cell').first().waitFor();
    assert.equal(await page.locator('#preview .grid.cards .grid-cell').count(), 3);
    await undo(handout);

    const openSpace = async () => {
      await select('Keep this');
      await contextAction('Add writing or drawing space below…');
      await dialog.waitFor();
      assert.equal(await format.inputValue(), 'space');
      await dialog.getByRole('spinbutton', { name: 'Height in lines', exact: true }).fill('4');
    };
    await openSpace();
    assert.equal(await preview.locator('.answer-line').count(), 4);
    await apply();
    assert.equal(await source.inputValue(), handout.replace(lastLine, `${lastLine}\n\n{{lines:4}}`));
    await undo(handout);
    assert.equal(await selection(), 'Keep this');

    await openSpace();
    await dialog.getByRole('combobox', { name: 'Space type', exact: true }).selectOption('dots');
    assert.equal(await preview.locator('.drawing-space.dots').count(), 1);
    await apply();
    assert.equal(await source.inputValue(), handout.replace(lastLine, `${lastLine}\n\n{{space:4:dots}}`));
    await page.locator('#preview .drawing-space.dots').waitFor();
    await undo(handout);

    await select(lastLine);
    await contextAction('Link to a web page…');
    const webLink = page.getByRole('dialog', { name: 'Insert link', exact: true });
    assert.equal(await webLink.getByRole('textbox', { name: 'Link text', exact: true }).inputValue(), lastLine);
    await webLink.getByRole('textbox', { name: 'Web address', exact: true }).fill('https://example.com/practice');
    await webLink.getByRole('button', { name: 'Insert link', exact: true }).click();
    assert.equal(await source.inputValue(), handout.replace(lastLine, `[${lastLine}](https://example.com/practice)`));
    await undo(handout);

    const linkWithin = async (menuItem, label, destination) => {
      await select(label);
      await contextAction(menuItem);
      const link = page.getByRole('dialog', { name: 'Insert internal link', exact: true });
      assert.equal(await link.getByRole('textbox', { name: 'Link text', exact: true }).inputValue(), label);
      await link.getByRole('combobox', { name: 'Link destination', exact: true }).selectOption(destination);
      await link.getByRole('button', { name: 'Insert link', exact: true }).click();
    };
    await linkWithin('Link to heading…', lastLine, 'practice');
    assert.equal(await source.inputValue(), handout.replace(lastLine, `[${lastLine}](#practice)`));
    await undo(handout);

    await select(prompts);
    await menu();
    await format.selectOption('questions');
    await dialog.getByLabel('Start on the question line').check();
    assert.equal(await preview.locator('.inline-answer').count(), 2);
    assert.equal(await preview.locator('.answer-line').count(), 4);
    await apply();
    assert.match(await source.inputValue(), /\*\*What stayed the same\?\*\* \{\{lines:3:inline\}\}/);
    await page.locator('#preview .inline-answer-group').first().waitFor();
    assert.equal(await page.locator('#preview .inline-answer').count(), 2);
    assert.equal(await page.locator('#preview .answer-line').count(), 4);
    await undo(handout);

    await page.locator('.document-tab-label').filter({ hasText: 'deck.md' }).click();
    await page.waitForFunction(value => document.querySelector('#source').value === value, deck);
    await openPanels();
    await apply();
    assert.equal(await source.inputValue(), deck.replace(panels, columnsMarkup));
    assert.ok(slides.parse(await source.inputValue()).slides[0].blocks.some(block => block.type === 'columns' && block.columns.length === 2));
    await undo(deck);
    await linkWithin('Link to slide…', 'Keep this slide.', 'second-slide');
    assert.equal(await source.inputValue(), deck.replace('Keep this slide.', '[Keep this slide.](#second-slide)'));
    await undo(deck);
    await select(data);
    await shortcut('t', 'table');
    assert.equal(await widths.isVisible(), false);
    assert.equal(await format.locator('option[value="questions"]').getAttribute('hidden'), '');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await select(materials);
    await menu();
    await format.selectOption('layout');
    await dialog.getByRole('combobox', { name: 'Columns', exact: true }).selectOption('3');
    await dialog.getByLabel('Number items').check();
    await apply();
    const updated = await source.inputValue();
    const model = slides.parse(updated);
    assert.ok(updated.startsWith(deck.slice(0, deck.indexOf(materials))));
    assert.deepEqual(model.slides.flatMap(slide => slide.warnings), []);
    assert.equal(model.slides[1].blocks.find(block => block.type === 'list-layout').columnCount, 3);
    assert.equal(model.slides[1].notes, notes);
    await undo(deck);
    await select(notes);
    await menu();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Highlight values in regular document or slide content.');
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await source.inputValue(), deck);
    assert.deepEqual(errors, []);
    console.log(`Native selection shortcuts, contextual actions, previews, and undo passed on ${process.platform}`);
  } finally {
    await application?.close();
    await fs.rm(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
