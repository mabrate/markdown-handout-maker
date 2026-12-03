'use strict';
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('assert/strict');
const fs = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');
(async () => {
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:1550,height:1000}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const content=await fs.readFile(path.join(__dirname,'../demo/example-slides.md'),'utf8');
  await page.addInitScript(({content,image})=>{
   window.actions=[];window.contents={'/work/handout.md':'---\nlayout: half-portrait\n---\n# Handout\n\nPlain handout content.','/work/deck.md':content};
   const assets=[{relative:'pond-example.svg',url:image}];
   const snapshot=()=>({path:'/work',name:'work',assets,tree:Object.keys(window.contents).map(path=>({type:'file',markdown:true,path,name:path.split('/').pop()}))});
   window.handoutDesktop={platform:'linux',onMenuCommand:callback=>window.menu=callback,openFolder:async()=>snapshot(),refreshFolder:async()=>snapshot(),readFile:async path=>window.contents[path],
    saveFile:async(path,content)=>{window.contents[path]=content;},setDocumentMode:async(mode,theme)=>window.actions.push(['mode',mode,theme]),setPresentation:async active=>{
      window.actions.push(['presentation',active]);
      if (active && window.holdFullscreen) await new Promise(resolve => { window.releaseFullscreen = resolve; });
    },
    exportPowerPoint:async(content,path)=>{window.actions.push(['pptx',content,path,document.querySelectorAll('.slide-print-deck .slide-card').length,document.querySelectorAll('#preview .slide-card').length]);return '/tmp/deck.pptx';},
    exportPdf:async layout=>{window.actions.push(['pdf',layout,document.querySelectorAll('.slide-print-deck .slide-card').length,document.querySelectorAll('.slide-print-deck .slide-notes').length]);return '/tmp/deck.pdf';},
    readGuide:async name=>'# '+name,saveGuide:async name=>'/tmp/'+name,openWebLink:async url=>window.actions.push(['link',url])};
  },{content,image:pathToFileURL(path.join(__dirname,'../demo/pond-example.svg')).href});
  await page.goto(pathToFileURL(path.join(__dirname,'../renderer/index.html')).href);
  await page.evaluate(()=>window.menu({command:'open-folder'}));
  await page.locator('#file-tree').getByRole('button',{name:'handout.md',exact:true}).click();await page.evaluate(()=>window.menu({command:'set-theme',payload:'modern'}));
  assert.equal(await page.locator('.slide-navigation').isVisible(),false);assert.ok(await page.locator('.handout-page').count());
  await page.locator('#file-tree').getByRole('button',{name:'deck.md',exact:true}).click();
  const cards=page.locator('#preview .slide-card');await cards.waitFor();assert.equal(await cards.count(),1);assert.equal(await page.locator('.slide-outline button[data-slide-index]').count(),6);
  assert.equal(await page.getByRole('combobox',{name:'Slide layout',exact:true}).count(),0);assert.equal(await page.locator('.handout-page').count(),0);
  assert.equal(await page.locator('.slide-warning').count(),0);
  await page.locator('#preview .slide-frame').click();assert.equal(await page.locator('#preview').evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('ArrowLeft');assert.equal(await cards.getAttribute('data-slide-index'),'0');
  for (const [key,index] of [['ArrowRight','1'],['ArrowDown','2'],['ArrowLeft','1'],['ArrowUp','0']]) {
   await page.keyboard.press(key);assert.equal(await cards.getAttribute('data-slide-index'),index);assert.equal(await page.locator('#preview').evaluate(el=>el===document.activeElement),true);
  }
  await page.locator('#preview .slide-text').first().click();assert.equal(await page.locator('#preview').evaluate(el=>el===document.activeElement),true);await page.keyboard.press('ArrowRight');assert.equal(await cards.getAttribute('data-slide-index'),'1');
  await page.getByRole('button',{name:'Next slide',exact:true}).click();assert.equal(await page.locator('#preview').evaluate(el=>el===document.activeElement),true);await page.keyboard.press('ArrowLeft');assert.equal(await cards.getAttribute('data-slide-index'),'1');
  await page.getByRole('button',{name:'Previous slide',exact:true}).click();assert.equal(await cards.getAttribute('data-slide-index'),'0');await page.keyboard.press('ArrowRight');assert.equal(await cards.getAttribute('data-slide-index'),'1');await page.keyboard.press('ArrowLeft');assert.equal(await cards.getAttribute('data-slide-index'),'0');
  const beforeArrowEdit=await page.locator('#source').inputValue();await page.locator('#source').focus();await page.keyboard.press('ArrowDown');assert.equal(await page.locator('#source').inputValue(),beforeArrowEdit);assert.equal(await page.locator('#source').evaluate(el=>el===document.activeElement),true);
  await page.getByRole('button',{name:'Next slide',exact:true}).click();assert.match(await cards.innerText(),/Start here[\s\S]+Objective: Identify living and nonliving parts of an ecosystem/);assert.equal(await cards.getAttribute('data-slide-index'),'1');
  await page.locator('#source').focus();await page.locator('#source').evaluate(el=>{const offset=el.value.indexOf('# Living and nonliving');el.setSelectionRange(offset,offset);el.dispatchEvent(new Event('select'));});
  assert.equal(await cards.getAttribute('data-slide-index'),'2');assert.match(await cards.innerText(),/Living things/);assert.match(await cards.innerText(),/Nonliving surroundings/);assert.match(await cards.innerText(),/Objective: Identify living and nonliving parts of an ecosystem/);
  await page.screenshot({path:'/tmp/slides-current-preview.png'});
  assert.equal(await page.locator('.slide-navigation [aria-label="Slide theme"], .slide-navigation [aria-label="Slide aspect ratio"]').count(),0);
  await page.getByRole('button',{name:'Document settings',exact:true}).click();const settings=page.getByRole('dialog',{name:'Document settings',exact:true});
  await settings.getByLabel('Slide theme',{exact:true}).selectOption('dark');await settings.getByLabel('Slide aspect ratio',{exact:true}).selectOption('4:3');await settings.getByRole('button',{name:'Apply',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#preview .slide-canvas')?.style.backgroundColor==='rgb(32, 37, 45)' && document.querySelector('#preview .slide-frame')?.style.getPropertyValue('--slide-width')==='10in');
  await page.locator('.document-tab-label').filter({hasText:'handout.md'}).click();assert.equal(await page.locator('.slide-navigation').isVisible(),false);assert.equal(await page.locator('#layout-select').inputValue(),'half-portrait');assert.equal(await page.locator('body').getAttribute('data-handout-theme'),'modern');
  await page.locator('.document-tab-label').filter({hasText:'deck.md'}).click();await page.getByRole('button',{name:'Document settings',exact:true}).click();assert.equal(await settings.getByLabel('Slide theme',{exact:true}).inputValue(),'dark');assert.equal(await settings.getByLabel('Slide aspect ratio',{exact:true}).inputValue(),'4:3');await settings.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await cards.count(),1);
  await page.locator('.slide-outline button[data-slide-index]').nth(3).click();
  const addAfter=n=>page.getByRole('button',{name:`Add slide after slide ${n}`,exact:true});
  const templateMenu=page.getByRole('group',{name:'Slide templates',exact:true});
  const gap=page.locator('.slide-insert-gap').nth(4), addSlide=addAfter(5);
  await gap.scrollIntoViewIfNeeded();
  assert.deepEqual(await gap.evaluate(node=>[node.previousElementSibling.dataset.slideIndex,node.nextElementSibling.dataset.slideIndex]),['4','5']);
  assert.equal(await addSlide.evaluate(node=>getComputedStyle(node).opacity),'0');
  const box=await gap.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+5);
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('button[data-insert-after="4"]')).opacity==='1');
  assert.equal(await templateMenu.isVisible(),false);
  const beforeTemplateMenu=await page.locator('#source').inputValue();
  await addSlide.hover();await templateMenu.waitFor();
  assert.deepEqual(await templateMenu.getByRole('button').allTextContents(),['Bell-ringer','Fullscreen image with text','Title slide','Two columns: text + image']);
  await templateMenu.getByRole('button',{name:'Bell-ringer',exact:true}).hover();
  assert.equal(await templateMenu.isVisible(),true);
  await page.mouse.move(20,20);await templateMenu.waitFor({state:'hidden'});
  await addSlide.press('ArrowDown');await templateMenu.waitFor();
  assert.equal(await templateMenu.getByRole('button',{name:'Bell-ringer',exact:true}).evaluate(node=>node===document.activeElement),true);
  await page.keyboard.press('Escape');await templateMenu.waitFor({state:'hidden'});
  assert.equal(await page.locator('#source').inputValue(),beforeTemplateMenu);
  await addSlide.click();await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===7);
  assert.match(await page.locator('#source').inputValue(),/---\n\n# New slide/);assert.equal(await cards.count(),1);
  assert.equal(await cards.getAttribute('data-slide-index'),'5','Add slide selects the new slide');
  assert.equal(await page.locator('.slide-outline button[data-slide-index]').nth(5).getAttribute('aria-current'),'true');
  assert.equal(await page.locator('.slide-insert-gap').count(),7);
  assert.match(await cards.innerText(),/New slide/);
  assert.match(await cards.innerText(),/Add your content here\./);
  assert.deepEqual(await page.locator('#source').evaluate(editor=>({
   focused:document.activeElement===editor, line:editor.value.slice(editor.selectionStart).split('\n')[0]
  })),{focused:true,line:'# New slide'});
  await page.keyboard.press('Control+z');await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===6);
  assert.equal(await cards.getAttribute('data-slide-index'),'3','Undo returns to the previously selected slide');
  await page.keyboard.press('Control+Shift+z');await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===7);
  assert.equal(await cards.getAttribute('data-slide-index'),'5','Redo selects the inserted slide');
  await page.evaluate(() => { window.holdFullscreen = true; });
  await page.locator('.slide-outline button[data-slide-index]').first().click();await page.getByRole('button',{name:'Present',exact:true}).click();
  const presenting=page.getByRole('dialog',{name:'Slideshow presentation'});await presenting.waitFor();
  const canvas = presenting.locator('.slide-canvas');
  await page.waitForFunction(() => typeof window.releaseFullscreen === 'function');
  await page.keyboard.press('ArrowRight');
  assert.equal(await canvas.count(), 0, 'The opening slide waits for fullscreen confirmation');
  await page.evaluate(() => { window.holdFullscreen = false; window.releaseFullscreen(); });
  await canvas.waitFor();
  assert.equal(await presenting.locator('button,footer,nav,select').count(),0);assert.equal(await presenting.getAttribute('data-slide-index'),'0');assert.ok(!(await presenting.innerText()).includes('Ask students what'));
  const slideFitsStage = () => {
   const stage = document.querySelector('.slide-stage');
   const slide = stage.firstElementChild.getBoundingClientRect(), bounds = stage.getBoundingClientRect();
   const widthGap = bounds.width - slide.width, heightGap = bounds.height - slide.height;
   return Math.min(widthGap, heightGap) >= -1 && Math.min(widthGap, heightGap) <= 1 &&
    Math.abs(slide.left - bounds.left - widthGap / 2) < 1 && Math.abs(slide.top - bounds.top - heightGap / 2) < 1;
  };
  await page.waitForFunction(slideFitsStage);
  // Fullscreen can settle after the initial draw. Resize the stage without a window resize event.
  await presenting.evaluate(dialog => { dialog.style.width = '760px'; dialog.style.height = '440px'; });
  await page.waitForFunction(slideFitsStage);
  assert.equal(await presenting.getAttribute('data-slide-index'), '0');
  const firstBounds = await canvas.boundingBox();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
  assert.equal(await presenting.getAttribute('data-slide-index'), '0');
  await page.waitForFunction(slideFitsStage);
  assert.deepEqual(await canvas.boundingBox(), firstBounds);
  await page.keyboard.press('ArrowRight');assert.equal(await presenting.getAttribute('data-slide-index'),'1');await presenting.click({position:{x:20,y:20}});assert.equal(await presenting.getAttribute('data-slide-index'),'2');
  await page.keyboard.press('End');assert.equal(await presenting.getAttribute('data-slide-index'),'6');await page.keyboard.press('Escape');await page.locator('.slide-presentation').waitFor({state:'detached'});assert.deepEqual(errors,[]);assert.equal(await cards.getAttribute('data-slide-index'),'6');
  await page.waitForFunction(()=>window.actions.some(a=>a[0]==='presentation'&&a[1]===false));
  await page.evaluate(()=>window.menu({command:'export-pptx'}));await page.getByText('PowerPoint saved to /tmp/deck.pptx',{exact:true}).waitFor();
  const pptx=await page.evaluate(()=>window.actions.filter(a=>a[0]==='pptx').at(-1));assert.equal(pptx[2],'/work/deck.md');assert.equal(pptx[3],7);assert.equal(pptx[4],1);assert.equal(await page.locator('.slide-print-deck').count(),0);
  await page.evaluate(()=>window.menu({command:'export-pdf'}));await page.waitForFunction(()=>window.actions.some(a=>a[0]==='pdf'));const pdf=await page.evaluate(()=>window.actions.filter(a=>a[0]==='pdf').at(-1));assert.deepEqual(pdf,['pdf','slides-standard',7,0]);
  for (const name of ['SLIDES_GUIDE.md', 'AI_HANDOUT_GUIDE.md', 'HANDOUT_MARKDOWN.md']) {
   await page.evaluate(name => window.menu({ command: 'open-handout-guide', payload: '/bundle/demo/' + name }), name);
   const guide = page.getByRole('complementary', { name: 'Syntax guide', exact: true });
   const url = `https://github.com/mabrate/markdown-handout-maker/blob/main/demo/${name}`;
   assert.equal(await guide.getByRole('textbox', { name: 'Guide text' }).inputValue(), '# ' + name);
   const link = guide.getByRole('link', { name: url, exact: true });
   assert.equal(await link.getAttribute('href'), url);
   const qr = guide.getByRole('img', { name: 'QR code for ' + url, exact: true });
   assert.equal(await qr.evaluate((node, url) => node.innerHTML === new DOMParser().parseFromString(window.HandoutQr.createQrSvg(url).svg, 'text/html').body.innerHTML, url), true);
   await link.click(); assert.deepEqual(await page.evaluate(() => window.actions.at(-1)), ['link', url]);
   await guide.getByRole('button', { name: 'Close guide', exact: true }).click();
  }
  await page.locator('.slide-outline button[data-slide-index]').last().click();
  const beforeAppend=await page.locator('#source').inputValue();
  await addAfter(7).hover();await templateMenu.getByRole('button',{name:'Bell-ringer',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===8);
  const afterAppend=await page.locator('#source').inputValue();assert.ok(afterAppend.startsWith(beforeAppend));assert.match(afterAppend.slice(beforeAppend.length),/^\n---\n\n# Class Topic or Goal/);assert.equal(await cards.getAttribute('data-slide-index'),'7');
  assert.ok(afterAppend.endsWith("# Class Topic or Goal\n\n**Bell Ringer:** What is the most interesting organism you've observed in the garden\n\n**Agenda:**\n- Observe the example.\n- Test one idea.\n- Record your evidence.\n\n:::notes\nMaterials and teacher reminders go here.\n:::\n\n"));
  await page.locator('#preview .slide-frame').click();await page.keyboard.press('ArrowRight');assert.equal(await cards.getAttribute('data-slide-index'),'7');
  await addAfter(8).click();await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===9);
  assert.equal(await cards.getAttribute('data-slide-index'),'8');assert.match(await cards.innerText(),/Add your content here\./);
  await page.evaluate(()=>window.menu({command:'new-slides'}));await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===3);assert.equal(await cards.count(),1);
  const starter=await page.locator('#source').inputValue();assert.ok(!starter.includes(':::slide'));assert.match(starter,/---\n\n# Investigate/);
  await page.getByRole('button',{name:'Present',exact:true}).click();await presenting.waitFor();await page.evaluate(()=>window.menu({command:'new-slides'}));await page.locator('.slide-presentation').waitFor({state:'detached'});
  await page.locator('#source').focus();await page.locator('#source').evaluate(el=>{const offset=el.value.indexOf('\n---\n\n# Investigate');el.setSelectionRange(offset,offset);});
  await page.evaluate(()=>window.menu({command:'slide-snippet',payload:'columns'}));await page.waitForFunction(()=>document.querySelector('#source').value.includes(':::columns\n:::column'));
  const crowded='---\ntype: slides\n---\n# Crowded observations\n\n'+Array.from({length:12},(_,n)=>`- Observation ${n+1}`).join('\n')+'\n\n:::notes\nPrivate reminders\n:::\n\n---\n# Next slide\nUntouched text\n';
  await page.locator('#source').fill(crowded);await page.waitForFunction(()=>document.querySelectorAll('.slide-outline button[data-slide-index]').length===2);await page.locator('.slide-outline button[data-slide-index]').first().click();
  const shrink=page.getByRole('button',{name:'Shrink text to fit',exact:true}), createColumns=page.getByRole('button',{name:'Create columns',exact:true});
  await shrink.waitFor();assert.equal(await shrink.isEnabled(),true);assert.equal(await createColumns.isEnabled(),true);
  await page.screenshot({path:'/tmp/slides-overflow-actions.png'});
  await shrink.click();await page.waitForFunction(()=>document.querySelector('#source').value.includes(':::fit'));
  await page.waitForFunction(()=>!document.querySelector('#preview .slide-warning'));
  const fittedSource=await page.locator('#source').inputValue();assert.ok(fittedSource.endsWith('---\n# Next slide\nUntouched text\n'));assert.equal(await cards.getAttribute('data-slide-index'),'0');
  assert.ok(await page.evaluate(()=>{const deck=window.HandoutSlides.parse(document.querySelector('#source').value);return window.HandoutSlides.scene(deck,0).textScale<1;}));
  assert.ok(!(await cards.locator('.slide-canvas').innerText()).includes('Private reminders'));
  await page.locator('#source').focus();await page.keyboard.press('Control+z');assert.equal(await page.locator('#source').inputValue(),crowded);await page.locator('#source').evaluate(el=>{el.setSelectionRange(0,0);el.dispatchEvent(new Event('select'));});await createColumns.waitFor();await createColumns.click();await page.waitForFunction(()=>document.querySelector('#source').value.includes(':::columns'));
  await page.waitForFunction(()=>!document.querySelector('#preview .slide-warning'));
  assert.equal(await cards.getAttribute('data-slide-index'),'0');assert.ok((await page.locator('#source').inputValue()).endsWith('---\n# Next slide\nUntouched text\n'));
  assert.equal(await cards.locator('.slide-canvas').innerText().then(text=>(text.match(/Observation \d+/g)||[]).length),12);
  await page.screenshot({path:'/tmp/slides-overflow-columns.png'});
  await page.locator('#source').focus();await page.keyboard.press('Control+z');assert.equal(await page.locator('#source').inputValue(),crowded);
  const oneSlide='---\ntype: slides\n---\n# Only slide';
  await page.locator('#source').fill(oneSlide);await cards.getByText('Only slide',{exact:true}).waitFor();
  await addAfter(1).click();
  assert.equal(await cards.getAttribute('data-slide-index'),'1');
  assert.equal(await page.locator('#source').evaluate(el=>el.value.slice(el.selectionStart).split('\n')[0]),'# New slide');
  assert.deepEqual(errors,[]);console.log('Separator syntax, current-slide preview, content blocks, menu-free presenting, and whole-deck export routing passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
