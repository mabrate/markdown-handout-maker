'use strict';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('assert/strict'),path=require('path'),{pathToFileURL}=require('url'),{execFileSync}=require('child_process');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});try{
 const page=await browser.newPage({viewport:{width:1550,height:1000}});page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',error=>errors.push(error.message));let youtubeRequests=0;
 await page.route('https://www.youtube-nocookie.com/**',route=>{youtubeRequests++;return route.fulfill({contentType:'text/html',body:'<!doctype html><button>Mock embedded player</button>'});});
 const movie=pathToFileURL(path.resolve(__dirname,'fixtures/video.webm')).href;
 const source='# Videos\n\n[youtube:https://youtu.be/M7lc1UVf-VE?t=12]{width=5in}\n\n[video:video.webm]{width=4in}\n';
 await page.addInitScript(({source,movie,root})=>{window.handoutDesktop={onMenuCommand:fn=>window.menu=fn,setDocumentMode:async()=>{},setPresentation:async()=>{},openWebLink:async url=>window.openedVideoUrl=url,openFolder:async()=>({path:root,name:'work',assets:[{relative:'video.webm',url:movie}],tree:[{type:'file',markdown:true,path:root+'/lesson.md',name:'lesson.md'}]}),readFile:async()=>source};},{source,movie,root:path.resolve(__dirname,'fixtures')});
 await page.goto(pathToFileURL(path.resolve(__dirname,'../renderer/index.html')).href);await page.evaluate(()=>window.menu({command:'open-folder'}));await page.getByRole('button',{name:'lesson.md',exact:true}).click();await page.locator('#preview video').waitFor();await page.waitForFunction(()=>document.querySelector('#preview video')?.readyState>=1);assert.equal(youtubeRequests,0);assert.equal(await page.locator('#preview iframe').count(),0);
 await page.locator('#preview video').evaluate(async el=>{await el.play();});await page.waitForFunction(()=>document.querySelector('#preview video').currentTime>0);await page.locator('#preview video').evaluate(el=>el.pause());
 await page.getByRole('button',{name:'Load YouTube video',exact:false}).click();await page.locator('#preview iframe').waitFor();assert.match(await page.locator('#preview iframe').getAttribute('src'),/start=12/);await page.waitForFunction(()=>document.querySelector('#preview iframe')?.contentWindow!==null);assert.equal(await page.locator('#source').inputValue(),source);
 await page.emulateMedia({media:'print'});assert.equal(await page.locator('#preview iframe').isVisible(),false);assert.equal(await page.locator('#preview video').isVisible(),false);await page.pdf({path:'/tmp/handout-videos.pdf',preferCSSPageSize:true});const pdf=execFileSync('pdftotext',['/tmp/handout-videos.pdf','-'],{encoding:'utf8'});assert.match(pdf,/youtube.com\/watch/);assert.match(pdf,/video.webm/);assert.ok(!pdf.includes('Load YouTube'));await page.emulateMedia({media:'screen'});
 const local=page.locator('#preview .video-block[data-video-provider="local"]');
 await local.click({position:{x:12,y:12}});
 const handoutWidth=page.getByLabel('Handout settings',{exact:true}).getByLabel('Video width',{exact:true});
 await handoutWidth.fill('3in');await handoutWidth.press('Tab');
 await page.waitForFunction(()=>document.querySelector('#preview .video-block[data-video-provider="local"]')?.clientWidth===288);
 const slides='---\ntype: slides\n---\n# Local film\n\n[video:video.webm]{width=6in}\n\n---\n# Online film\n\n[youtube:M7lc1UVf-VE]';await page.locator('#source').fill(slides);await page.locator('.slide-navigation').waitFor();await page.locator('.slide-outline button[data-slide-index]').first().click();await page.getByRole('button',{name:'Present',exact:true}).click();const dialog=page.locator('.slide-presentation');await dialog.waitFor();await dialog.locator('video').evaluate(async el=>{window.oldVideo=el;el.loop=true;await el.play();});await dialog.locator('video').click();assert.equal(await dialog.getAttribute('data-slide-index'),'0');await dialog.locator('video').focus();await page.keyboard.press('ArrowRight');assert.equal(await dialog.getAttribute('data-slide-index'),'0');
 await dialog.focus();await page.keyboard.press('ArrowRight');assert.equal(await dialog.getAttribute('data-slide-index'),'1');assert.equal(await page.evaluate(()=>window.oldVideo.paused),true);await dialog.getByRole('button',{name:'Load YouTube video',exact:false}).click();assert.equal(await dialog.getAttribute('data-slide-index'),'1');assert.equal(await dialog.locator('iframe').count(),1);await dialog.focus();await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 await page.locator('#source').fill('# Missing\n\n[video:missing.webm]');await page.getByText('Video not found. Check the filename and open its lesson folder.').waitFor();
 await page.locator('#source').fill('# Code\n\n```md\n[youtube:M7lc1UVf-VE]\n[video:video.webm]\n```');await page.waitForTimeout(350);assert.equal(await page.locator('#preview .video-block').count(),0);assert.match(await page.locator('#preview code').innerText(),/youtube/);
 const editor=page.locator('#source'),preview=page.locator('#preview');
 await editor.fill('---\ntype: slides\naspect: 4:3\n---\n# Watch the sample\n\n[youtube:M7lc1UVf-VE]{qr=true}\n\n---\n# Leave this slide alone');
 await page.locator('.slide-outline button[data-slide-index="0"]').click();
 const video=preview.locator('.video-block'), player=video.locator('.video-player'), link=video.locator('.video-watch-link');
 await player.waitFor();assert.equal(await preview.locator('.slide-warning').count(),0);
 await preview.focus();
 await page.keyboard.press('Tab');
 assert.equal(await preview.locator('.is-preview-selected').innerText(),'Watch the sample');
 await page.keyboard.press('Tab');
 assert.equal(await video.evaluate(node=>node.classList.contains('is-preview-selected')),true);
 await page.keyboard.press('Tab');
 assert.equal(await preview.locator('.is-preview-selected').innerText(),'Watch the sample');
 await page.keyboard.press('Shift+Tab');
 assert.equal(await video.evaluate(node=>node.classList.contains('is-preview-selected')),true);
 assert.equal(await preview.locator('.slide-card').getAttribute('data-slide-index'),'0');
 await link.click();assert.equal(await page.evaluate(()=>window.openedVideoUrl),'https://www.youtube.com/watch?v=M7lc1UVf-VE');
 const initialWidth = await player.evaluate(node=>node.clientWidth);
 await player.click({position:{x:10,y:10}});
 const handle = page.getByRole('button', {name:'Resize video proportionally'}), box = await handle.boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await page.mouse.move(box.x+box.width/2-45,box.y+box.height/2,{steps:8});await page.mouse.up();
 await page.waitForFunction(previous=>document.querySelector('#preview .video-player')?.clientWidth < previous,initialWidth);
 assert.match(await editor.inputValue(),/width=\d+(?:\.\d+)?in/);
 const settings = page.getByLabel('Selected slide element',{exact:true});
 const width = settings.getByLabel('Video width',{exact:true});
 await width.fill('4in');await width.press('Tab');
 await page.waitForFunction(()=>document.querySelector('#preview .video-player')?.clientWidth===384);
 assert.deepEqual(await player.evaluate(node=>[node.clientWidth,node.clientHeight]),[384,216]);
 const qrPlacement = settings.getByLabel('QR placement',{exact:true});
 assert.equal(await qrPlacement.inputValue(),'below');
 for (const placement of ['left','right','below']) {
   await qrPlacement.selectOption(placement);
   await preview.locator(`.video-block[data-qr-placement="${placement}"]`).waitFor();
   const {playerBox,qrBox,captionBox} = await video.evaluate(node => {
     const bounds = selector => node.querySelector(selector).getBoundingClientRect().toJSON();
     return {playerBox:bounds('.video-player'),qrBox:bounds('.video-qr'),captionBox:bounds('.video-caption')};
   });
   assert.equal(await player.evaluate(node=>node.clientWidth),384);
   assert.ok(Math.abs(captionBox.x - playerBox.x) < .5);
   if (placement === 'left') assert.ok(qrBox.right < playerBox.left);
   if (placement === 'right') assert.ok(qrBox.left > playerBox.right);
   if (placement === 'below') assert.ok(qrBox.top >= captionBox.bottom);
   if (placement === 'left') {
     await page.emulateMedia({media:'print'});
     const printedAsLeft = await page.evaluate(async () => {
       let aligned = false;
       window.handoutDesktop.print = async () => {
         const deck = document.querySelector('.slide-print-deck');
         const player = deck.querySelector('.video-print-reference').getBoundingClientRect();
         const code = deck.querySelector('.video-qr').getBoundingClientRect();
         aligned = code.width > 0 && code.right < player.left;
         return { success: true };
       };
       await window.menu({command:'print'});
       return aligned;
     });
     assert.equal(printedAsLeft,true);
     await page.emulateMedia({media:'screen'});
   }
   if (placement === 'right') {
     const resize = await handle.boundingBox();
     await page.mouse.move(resize.x+resize.width/2,resize.y+resize.height/2);await page.mouse.down();
     await page.mouse.move(resize.x+resize.width/2-25,resize.y+resize.height/2,{steps:6});await page.mouse.up();
     await page.waitForFunction(()=>document.querySelector('#preview .video-player')?.clientWidth < 384);
     const declared = /width=(\d+(?:\.\d+)?)in/.exec(await editor.inputValue())[1];
     assert.ok(Math.abs(await player.evaluate(node=>node.clientWidth) - Number(declared)*96) < 1);
     await width.fill('4in');await width.press('Tab');
     await page.waitForFunction(()=>document.querySelector('#preview .video-player')?.clientWidth===384);
   }
 }
 assert.doesNotMatch(await editor.inputValue(),/qr-placement=/);
 await settings.getByLabel('Embed player',{exact:true}).uncheck();await player.waitFor({state:'hidden'});
 await link.waitFor();await video.locator('.video-qr').waitFor();
 await settings.getByLabel('Show clickable URL',{exact:true}).uncheck();await link.waitFor({state:'hidden'});
 await video.locator('.video-qr').waitFor();
 await settings.getByLabel('Show QR code',{exact:true}).uncheck();await video.getByText('YouTube video hidden').waitFor();
 await settings.getByLabel('Embed player',{exact:true}).check();await player.waitFor();
 assert.equal(await video.locator('.video-qr').count(),0);
 assert.equal(await link.count(),0);
 assert.deepEqual(errors,[]);console.log('Video playback, printable references, slide Tab wrapping, video settings, QR, and proportional resizing passed');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
