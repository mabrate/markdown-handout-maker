'use strict';
const { _electron } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs/promises'), path = require('path'), os = require('os'), assert = require('assert/strict');
const slides = require('../renderer/slides');
(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'handout-insert-native-'));
  const root = path.join(temp, 'lesson'), profile = path.join(temp, 'profile');
  const handout = '# Handout\n\nRead more.\n', deck = '---\ntype: slides\n---\n# First slide\n\nRead more.\n\n---\n# Second slide\n';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><rect width="100" height="80" fill="red"/></svg>';
  await fs.mkdir(root); await fs.writeFile(path.join(root, 'handout.md'), handout); await fs.writeFile(path.join(root, 'deck.md'), deck);
  await fs.writeFile(path.join(root, 'art sketch.svg'), svg); await fs.writeFile(path.join(temp, 'outside.svg'), svg);
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const launch = () => _electron.launch({ executablePath: require('electron'), args: [path.resolve(__dirname, '..'), '--no-sandbox', '--user-data-dir=' + profile], env, timeout: 15000 });
  let application;
  try {
    application = await launch();
    const page = await application.firstWindow(); page.setDefaultTimeout(10000); await page.waitForLoadState('load');
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    const source = page.locator('#source');
    const wheel = page.getByRole('dialog', { name: 'Insert element', exact: true });
    const preview = page.locator('#preview');
    const category = name => wheel.getByRole('group', { name: 'Categories', exact: true }).getByRole('button', { name, exact: true });
    const option = name => wheel.getByRole('button', { name, exact: true });
    const openWheel = async (target = preview, click = { button: 'right' }) => {
      await target.click(click);
      await wheel.waitFor();
    };
    const undoKey = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
    const click = id => application.evaluate(({ Menu }, id) => Menu.getApplicationMenu().getMenuItemById('insert-' + id).click(), id);
    const command = command => application.evaluate(({ BrowserWindow }, command) => BrowserWindow.getAllWindows()[0].webContents.send('menu:command', { command }), command);
    const save = async () => { await command('save'); await page.waitForFunction(() => !document.querySelector('.document-tab.active').innerText.includes('*')); };
    const state = id => application.evaluate(({ Menu }, id) => { const item = Menu.getApplicationMenu().getMenuItemById('insert-' + id); return { enabled: item.enabled, label: item.label }; }, id);
    const waitEnabled = (id, enabled) => application.evaluate(({ Menu }, { id, enabled }) => new Promise((resolve, reject) => {
      let attempts = 0;
      const timer = setInterval(() => {
        if (Menu.getApplicationMenu().getMenuItemById('insert-' + id).enabled === enabled) { clearInterval(timer); resolve(); }
        else if (++attempts > 100) { clearInterval(timer); reject(Error('Menu state did not update: ' + id)); }
      }, 25);
    }), { id, enabled });
    const undo = async original => { await source.focus(); await page.keyboard.press(undoKey); await page.waitForFunction(original => document.querySelector('#source').value === original, original); };
    const end = () => source.evaluate(node => { node.focus(); node.setSelectionRange(node.value.length, node.value.length); });
    const choose = target => application.evaluate(({ dialog }, target) => { dialog.showOpenDialog = async () => target ? { canceled: false, filePaths: [target] } : { canceled: true, filePaths: [] }; }, target);
    await waitEnabled('heading', true); assert.equal((await state('image')).enabled, false); assert.equal((await state('drawing')).enabled, false);
    await openWheel();
    await category('Media').hover();
    assert.equal(await option('Image…').isDisabled(), true);
    await page.keyboard.press('Escape');
    assert.equal(await source.getAttribute('wrap'), 'soft');
    assert.equal(await application.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('wrap-lines').checked), true);
    assert.equal(await page.getByRole('button', { name: 'Draw image…', exact: true }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Insert internal link', exact: true }).count(), 0);
    await choose(root); await command('open-folder');
    await page.locator('#file-tree').getByRole('button', { name: 'handout.md', exact: true }).click(); await page.waitForFunction(original => document.querySelector('#source').value === original, handout);
    await waitEnabled('image', true); assert.equal((await state('question')).enabled, true); assert.equal((await state('background')).enabled, false);
    await click('background'); assert.equal(await source.inputValue(), handout, 'Renderer rejects unsupported commands');

    await openWheel(preview.locator('h1'));
    assert.equal(await wheel.getByRole('group', { name: 'Categories', exact: true }).getByRole('button').count(), 5);
    await category('Questions').hover();
    const multipleChoice = option('Multiple Choice…');
    await multipleChoice.waitFor();
    await multipleChoice.click();
    const questionDialog = page.getByRole('dialog', { name: 'Insert a question', exact: true });
    assert.equal(await questionDialog.locator('select[name="type"]').inputValue(), 'mc');
    await questionDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await source.inputValue(), handout);
    await openWheel(preview.locator('h1'), { modifiers: ['Control'] });
    await category('Questions').hover();
    await multipleChoice.waitFor();
    await source.click({ position: { x: 50, y: 15 } });
    await wheel.waitFor({ state: 'hidden' });
    await preview.focus();
    await page.keyboard.press('Shift+F10');
    await wheel.waitFor();
    assert.equal(await category('Text').evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('ArrowDown');
    assert.equal(await option('Paragraph').evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('Escape');
    await wheel.waitFor({ state: 'hidden' });
    assert.equal(await preview.evaluate(node => node === document.activeElement), true);
    await openWheel(preview.locator('h1'));
    await category('Text').hover();
    await option('Paragraph').click();
    await page.waitForFunction(() => document.querySelector('#source').value.includes('Add your text here.'));
    assert.match(await source.inputValue(), /Add your text here\.[\s\S]+Read more\./);
    await undo(handout);
    await save();

    const shared = {};
    for (const [name, original, slideMode] of [['handout.md', handout, false], ['deck.md', deck, true]]) {
      await page.locator('#file-tree').getByRole('button', { name, exact: true }).click();
      await page.waitForFunction(original => document.querySelector('#source').value === original, original);
      await waitEnabled('background', slideMode); assert.equal((await state('question')).enabled, !slideMode);
      assert.equal((await state('internal-link')).label, slideMode ? 'Link to Slide…' : 'Link to Heading…');
      await openWheel(slideMode ? preview.locator('.slide-canvas') : preview.locator('h1'));
      await category('Layout').focus();
      const mapNames = ['Circle Map…', 'Flow Map…', 'Tree Map…'];
      for (const name of mapNames) assert.equal(await option(name).count(), 0);
      await page.keyboard.press('ArrowRight');
      assert(await category('Thinking Maps').evaluate(node => node === document.activeElement));
      const mapOptions = wheel.getByRole('group', { name: 'Thinking Maps options', exact: true });
      assert.deepEqual(await mapOptions.getByRole('button').allTextContents(), mapNames);
      await page.keyboard.press('ArrowDown');
      assert(await option('Circle Map…').evaluate(node => node === document.activeElement));
      await page.keyboard.press('Enter');
      const circleDialog = page.getByRole('dialog', { name: 'Insert Circle Map', exact: true });
      await circleDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await source.inputValue(), original);
      if (slideMode) {
        await click('question'); assert.equal(await source.inputValue(), original);
        await page.locator('.slide-outline button[data-slide-index="0"]').click();
        await openWheel(preview.locator('.slide-canvas'));
        assert.equal(await category('Slide').count(), 1);
        assert.equal(await category('Questions').count(), 0);
        await category('Text').hover();
        await option('Bulleted List').click();
        await page.waitForFunction(() => document.querySelector('#source').value.includes('- First item'));
        assert.match(await source.inputValue(), /# First slide[\s\S]+Read more\.[\s\S]+- First item[\s\S]+# Second slide/);
        await undo(original);
        await page.waitForFunction(() => document.querySelector('#status').textContent === 'Slide preview updated');
        await page.locator('.slide-outline button[data-slide-index="0"]').click();
        const title = preview.getByText('First slide', { exact: true });
        const insertAfter = preview.getByRole('button', { name: 'Insert after this element', exact: true });
        await title.hover();
        await insertAfter.click();
        await wheel.waitFor();
        await page.keyboard.press('Escape');
        assert.equal(await source.inputValue(), original);
        await title.hover();
        await insertAfter.click();
        await category('Text').hover();
        await option('Paragraph').click();
        assert.match(await source.inputValue(), /# First slide[\s\S]+Add your text here\.[\s\S]+Read more\.[\s\S]+# Second slide/);
        await undo(original);
        await preview.getByText('Add your text here.', { exact: true }).waitFor({ state: 'hidden' });
        await page.locator('.slide-outline button[data-slide-index="0"]').click();
        await choose(path.join(root, 'art sketch.svg'));
        await title.hover();
        await insertAfter.click();
        await category('Media').hover();
        await option('Image…').click();
        await page.waitForFunction(() => document.querySelector('#source').value.includes('![art sketch]'));
        assert.match(await source.inputValue(), /# First slide[\s\S]+!\[art sketch\]\(art%20sketch\.svg\)[\s\S]+Read more\.[\s\S]+# Second slide/);
        await page.locator('#preview img').waitFor();
        assert.equal(await page.locator('#preview .slide-card').getAttribute('data-slide-index'), '0');
        await undo(original);
      }
      if (slideMode) await page.locator('.slide-outline button[data-slide-index="0"]').click(); else await end();
      if (slideMode) {
        await openWheel(preview.locator('.slide-canvas'));
        await category('Media').hover();
        await option('YouTube Video').click();
      } else await click('youtube');
      const youtube = page.getByRole('dialog', { name: 'Insert YouTube video', exact: true });
      await youtube.getByLabel('YouTube URL or video ID').fill('https://youtu.be/M7lc1UVf-VE?t=12');
      await youtube.getByLabel('Video width').fill('4in');
      const qrPlacement = youtube.getByLabel('QR placement', { exact: true });
      assert.equal(await qrPlacement.isDisabled(), true);
      await youtube.getByLabel('Show QR code').check();
      const placement = slideMode ? 'right' : 'left';
      await qrPlacement.selectOption(placement);
      await youtube.getByRole('button', { name: 'Insert video', exact: true }).click();
      const movie = preview.locator('.video-block');
      await movie.getByRole('img', { name: 'QR code for this YouTube video', exact: true }).waitFor();
      assert.equal(await movie.getByRole('link').getAttribute('href'), 'https://www.youtube.com/watch?v=M7lc1UVf-VE&t=12');
      assert.equal(await movie.locator('iframe').count(), 0);
      assert.equal(await movie.getAttribute('data-qr-placement'), placement);
      assert.ok((await source.inputValue()).includes(`[youtube:https://youtu.be/M7lc1UVf-VE?t=12]{width=4in qr=true qr-placement=${placement}}`));
      assert.equal(await movie.locator('.video-player').evaluate(node => node.clientWidth), 384);
      if (slideMode) assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'), '0');
      await undo(original);
      if (slideMode) {
        await page.locator('.slide-outline button[data-slide-index="0"]').click();
        await openWheel(preview.locator('.slide-canvas'));
        await category('Thinking Maps').hover();
        await option('Flow Map…').click();
      } else await click('flow-map');
      const mapEditor = page.getByRole('dialog', { name: 'Insert Flow Map', exact: true });
      await mapEditor.getByRole('spinbutton', { name: 'Stages per row' }).fill('3');
      await mapEditor.getByRole('textbox', { name: 'Stage box height', exact: true }).fill('0.75in');
      await mapEditor.getByRole('textbox', { name: 'Substep box height', exact: true }).fill('0.5in');
      await mapEditor.getByRole('textbox', { name: 'Stage 2', exact: true }).fill('Build the model');
      for (const [index, label] of ['Cut the pieces', 'Join the pieces'].entries()) {
        await mapEditor.getByRole('button', { name: 'Add substep to stage 2' }).click();
        await mapEditor.getByRole('textbox', { name: 'Stage 2 substep ' + (index + 1) }).fill(label);
      }
      await mapEditor.getByRole('checkbox', { name: 'Start stage 3 on a new row' }).check();
      await mapEditor.getByRole('button', { name: 'Insert Flow Map' }).click();
      const flowMap = preview.locator('[data-thinking-map="flow"]');
      await flowMap.getByText('Join the pieces', { exact: true }).waitFor();
      const withMap = await source.inputValue();
      assert(withMap.includes(':::thinking-map flow stages-per-row=3 stage-height=0.75in substep-height=0.5in\n1.\n2. Build the model\n   - Cut the pieces\n   - Join the pieces\n:::row-break\n3.\n:::'));
      assert.equal(await flowMap.locator('rect').count(), 5);
      assert.equal(await flowMap.locator('rect').first().getAttribute('height'), '72');
      assert.equal(await flowMap.locator('rect').nth(2).getAttribute('height'), '48');
      assert.equal(await flowMap.locator('rect').nth(2).getAttribute('y'), await flowMap.locator('rect').nth(3).getAttribute('y'));
      await flowMap.click();
      const editMapButton = page.getByRole('button', { name: 'Edit Flow Map…', exact: true });
      await editMapButton.click();
      const editMap = page.getByRole('dialog', { name: 'Edit Flow Map', exact: true });
      await editMap.waitFor();
      assert.equal(await editMap.getByRole('spinbutton', { name: 'Stages per row' }).inputValue(), '3');
      assert.equal(await editMap.getByRole('textbox', { name: 'Substep box height', exact: true }).inputValue(), '0.5in');
      assert(await editMap.getByRole('checkbox', { name: 'Start stage 3 on a new row' }).isChecked());
      await editMap.getByRole('textbox', { name: 'Stage box height', exact: true }).fill('invalid');
      await editMap.getByRole('button', { name: 'Apply', exact: true }).click();
      assert(await editMap.isVisible(), 'Invalid heights keep the editor open');
      await editMap.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await source.inputValue(), withMap);
      await editMapButton.click();
      await editMap.getByRole('textbox', { name: 'Substep box height', exact: true }).fill('0.625in');
      await editMap.getByRole('button', { name: 'Apply', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#preview [data-thinking-map="flow"] rect:nth-of-type(3)')?.getAttribute('height') === '60');
      await undo(withMap);
      await undo(original);
      if (slideMode) {
        await page.locator('.slide-outline button[data-slide-index="0"]').click();
        await openWheel(preview.locator('.slide-canvas'));
        await category('Thinking Maps').hover();
        await option('Tree Map…').click();
      } else await click('tree-map');
      const treeEditor = page.getByRole('dialog', { name: 'Insert Tree Map', exact: true });
      await treeEditor.getByRole('textbox', { name: 'Topic', exact: true }).fill('Materials');
      await treeEditor.getByRole('textbox', { name: 'Category 1', exact: true }).fill('Metals');
      await treeEditor.getByRole('textbox', { name: 'Category 1 detail 1', exact: true }).fill('Steel');
      await treeEditor.getByRole('textbox', { name: 'Category 2', exact: true }).fill('Polymers');
      await treeEditor.getByRole('textbox', { name: 'Category 2 detail 1', exact: true }).fill('Thermoplastics');
      await treeEditor.getByRole('button', { name: 'Add detail under category 2 detail 1', exact: true }).click();
      await treeEditor.getByRole('textbox', { name: 'Category 2 subcategory 1 detail 1', exact: true }).fill('[Acrylic](https://example.com/acrylic)');
      await treeEditor.getByRole('button', { name: 'Insert Tree Map', exact: true }).click();
      const treeMap = preview.locator('[data-thinking-map="tree"]');
      await treeMap.getByRole('link', { name: 'Acrylic', exact: true }).waitFor();
      const withTree = await source.inputValue();
      assert(withTree.includes(':::thinking-map tree\ntopic: Materials\n- Metals\n  - Steel\n  -\n  -\n- Polymers\n  - Thermoplastics\n    - [Acrylic](https://example.com/acrylic)\n  -\n  -\n-\n  -\n  -\n  -\n:::'));
      await treeMap.click();
      await page.getByRole('button', { name: 'Edit Tree Map…', exact: true }).click();
      const editTree = page.getByRole('dialog', { name: 'Edit Tree Map', exact: true });
      assert.equal(await editTree.getByRole('textbox', { name: 'Category 2 subcategory 1', exact: true }).inputValue(), 'Thermoplastics');
      await editTree.getByRole('button', { name: 'Move category 2 up', exact: true }).click();
      await editTree.getByRole('button', { name: 'Apply', exact: true }).click();
      assert((await source.inputValue()).includes('topic: Materials\n- Polymers\n  - Thermoplastics'));
      await undo(withTree);
      await undo(original);
      for (const id of ['heading', 'checklist', 'qr', 'video', 'cards']) {
        if (slideMode) await page.locator('.slide-outline button[data-slide-index="0"]').click(); else await end();
        await click(id); await page.waitForFunction(original => document.querySelector('#source').value !== original, original);
        const content = await source.inputValue();
        if (slideMode) {
          const parsed = slides.parse(content); assert.equal(parsed.slides.length, 2); assert.deepEqual(parsed.warnings, []);
          assert.deepEqual(parsed.slides.flatMap(slide => slide.warnings), []);
          assert(content.includes(shared[id]), id + ' shares its syntax with handouts');
          assert(content.indexOf(shared[id]) < content.indexOf('# Second slide'), id + ' targets the selected slide');
        } else shared[id] = content.slice(original.length).trim();
        await undo(original);
      }
      for (const [id, title, button] of [['table', 'Insert a table', 'Insert table'], ['columns', 'Insert columns', 'Insert columns'], ['rubric', 'Insert a rubric', 'Insert rubric']]) {
        if (slideMode) await page.locator('.slide-outline button[data-slide-index="0"]').click(); else await end();
        await click(id); const dialog = page.getByRole('dialog', { name: title, exact: true }); await dialog.waitFor();
        if (id !== 'rubric') assert.equal(await dialog.locator('select[name="format"]').isVisible(), !slideMode);
        await dialog.getByRole('button', { name: button, exact: true }).click();
        await page.waitForFunction(original => document.querySelector('#source').value !== original, original);
        const content = await source.inputValue();
        if (slideMode) { assert(content.includes(shared[id])); assert.deepEqual(slides.parse(content).slides.flatMap(slide => slide.warnings), []); }
        else shared[id] = content.slice(original.length).trim();
        await undo(original);
      }
      // Web links use the same standard Markdown in either format and retain Undo.
      await source.evaluate(node => { node.focus(); const start = node.value.indexOf('Read more.'); node.setSelectionRange(start, start + 10); });
      await click('link'); let link = page.getByRole('dialog', { name: 'Insert link', exact: true });
      assert.equal(await link.getByLabel('Link text', { exact: true }).inputValue(), 'Read more.');
      await page.screenshot({ path: path.join(os.tmpdir(), 'handout-insert-link-' + (slideMode ? 'slides' : 'handout') + '.png') });
      await link.getByRole('button', { name: 'Cancel', exact: true }).click(); assert.equal(await source.inputValue(), original);
      await click('link'); link = page.getByRole('dialog', { name: 'Insert link', exact: true });
      await link.getByLabel('Web address', { exact: true }).fill('javascript:alert(1)'); await link.getByRole('button', { name: 'Insert link', exact: true }).click();
      await link.getByRole('alert').getByText('Use an https:// or http:// web address.').waitFor(); assert.equal(await source.inputValue(), original);
      await link.getByLabel('Web address', { exact: true }).fill('https://example.com/a(b)'); await link.getByRole('button', { name: 'Insert link', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#source').value.includes('[Read more.](https://example.com/a%28b%29)')); await undo(original);

      await end(); await choose(null); await click('image'); assert.equal(await source.inputValue(), original, 'Cancel keeps the document');
      await choose(path.join(root, 'art sketch.svg')); await click('image');
      await page.waitForFunction(() => document.querySelector('#source').value.includes('![art sketch](art%20sketch.svg)'));
      assert.equal(await page.locator('#file-tree .image-entry').filter({ hasText: 'art sketch.svg' }).count(), 1, 'Referencing an existing image does not duplicate the tree entry');
      await assert.rejects(fs.access(path.join(root, 'images')), /ENOENT/); await undo(original);
      await save();
    }
    await end(); await choose(path.join(temp, 'outside.svg')); await click('image');
    await page.waitForFunction(() => /!\[outside\]\(images\/image-.*\.svg\)/.test(document.querySelector('#source').value));
    assert.equal((await fs.readdir(path.join(root, 'images'))).length, 1); await undo(deck);

    // Typing a format change updates the menu without reopening the document.
    await source.fill('# Now a handout\n'); await waitEnabled('question', true); await waitEnabled('background', false); await undo(deck); await waitEnabled('background', true);
    await page.locator('.document-tab-label').filter({ hasText: 'handout.md' }).click(); await waitEnabled('question', true);
    const aliases = '# Columns\n\n:::columns widths=1/3,2/3\n:::column\nLeft\n:::column\n:::grid columns=2\n:::cell\nRight one\n:::cell\nRight two\n:::\n:::\n';
    await source.fill(aliases); await page.waitForFunction(() => document.querySelectorAll('#preview .grid').length === 2);
    assert.equal(await page.locator('#preview').innerText().then(text => text.includes(':::')), false, 'Nested columns aliases render in handouts'); await undo(handout);
    await save(); await page.getByRole('button', { name: 'Close handout.md', exact: true }).click(); await save();
    await page.getByRole('button', { name: 'Close deck.md', exact: true }).click();
    await waitEnabled('heading', false); await waitEnabled('image', false); await waitEnabled('background', false);
    await command('new-handout'); await waitEnabled('heading', true); await waitEnabled('image', false);
    await application.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }); }, path.join(root, 'new.md'));
    await save(); await waitEnabled('image', true); assert((await fs.readFile(path.join(root, 'new.md'), 'utf8')).includes('Handout title'));
    assert.deepEqual(errors, []);

    await application.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('wrap-lines').click());
    await page.waitForFunction(() => document.querySelector('#source').wrap === 'off');
    await application.close();
    application = await launch();
    const reopened = await application.firstWindow();
    await reopened.waitForLoadState('load');
    assert.equal(await reopened.locator('#source').getAttribute('wrap'), 'off');
    await application.evaluate(async ({ Menu }) => {
      for (let attempt = 0; attempt < 40; attempt++) {
        if (!Menu.getApplicationMenu().getMenuItemById('wrap-lines').checked) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw Error('Wrap Lines menu did not reflect the saved preference');
    });
    console.log('Native Insert menu and radial menu, supported blocks, pointer and keyboard access, Undo, and wrap preference across restarts passed');
  } finally {
    if (application) await application.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
