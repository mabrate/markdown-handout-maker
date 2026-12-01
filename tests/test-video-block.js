'use strict';
const assert=require('assert/strict'),fs=require('fs/promises'),os=require('os'),path=require('path'),Zip=require('jszip');
const video=require('../renderer/video-block'),slides=require('../renderer/slides'),{buildPresentation}=require('../electron/slidesExport'),{rebaseReferences}=require('../electron/fileBrowser');
(async()=>{
 for(const url of ['https://youtu.be/M7lc1UVf-VE','https://www.youtube.com/watch?v=M7lc1UVf-VE','https://www.youtube.com/shorts/M7lc1UVf-VE','https://www.youtube-nocookie.com/embed/M7lc1UVf-VE','M7lc1UVf-VE'])assert.equal(video.parse(`[youtube:${url}]`).id,'M7lc1UVf-VE');
 assert.equal(video.parse('[youtube:https://youtu.be/M7lc1UVf-VE?t=1m30s]').start,90);
 assert.equal(video.parse('[youtube:https://youtu.be/M7lc1UVf-VE?t=90]{start=12 width=4in}').start,12);
 for(const value of ['https://youtube.com.evil.test/watch?v=M7lc1UVf-VE','javascript:alert(1)','https://example.com/embed/M7lc1UVf-VE','https://youtube.com/watch?v=invalid'])assert.ok(video.parse(`[youtube:${value}]`).error);
 for(const value of ['/etc/video.mp4','file:///tmp/video.mp4','https://server/video.mp4','%2fetc/video.mp4','C:%5cvideo.mp4','video.txt','bad%00.mp4'])assert.ok(video.parse(`[video:${value}]`).error);
 assert.ok(!video.parse('[video:../media/my%20clip.webm]').error);assert.ok(video.parse('[video:clip.mp4]{width=0in}').error);
 assert.match(video.markup(video.parse('[youtube:M7lc1UVf-VE]')),/youtube-load/);assert.ok(!video.markup(video.parse('[youtube:M7lc1UVf-VE]')).includes('<iframe'));
 assert.match(video.markup(video.parse('[video:clip.mp4]'),()=>null),/Video not found/);
 const qrOnly=video.withOptions('[youtube:M7lc1UVf-VE]{start=12}',{embed:false,link:false,qr:true,width:'.5in'});
 assert.equal(qrOnly.text,'[youtube:M7lc1UVf-VE]{start=12 embed=false link=false qr=true width=.5in}');
 const qrMarkup=video.markup(video.parse(qrOnly.text));
 assert.match(qrMarkup,/<svg/);assert.doesNotMatch(qrMarkup,/youtube-load|video-watch-link/);
 assert.equal(video.withOptions(qrOnly.text,{link:true,width:''}).text,'[youtube:M7lc1UVf-VE]{start=12 embed=false qr=true}');
 assert.ok(video.withOptions(qrOnly.text,{width:'bad'}).error);
 assert.equal(video.parse('[youtube:M7lc1UVf-VE]{qr=true}').qrPlacement,'below');
 assert.ok(video.parse('[youtube:M7lc1UVf-VE]{qr=true qr-placement=top}').error);
 assert.equal(video.withOptions('[youtube:M7lc1UVf-VE]{qr=true qr-placement=left}',{qr:false}).text,
   '[youtube:M7lc1UVf-VE]{qr-placement=left}');
 for (const aspect of ['4:3','16:9']) {
   const withVideo=slides.parse(`---\ntype: slides\naspect: ${aspect}\n---\n# Heading above a video\n\n[youtube:M7lc1UVf-VE]{qr=true}`);
   const scene=slides.scene(withVideo,0), movie=scene.elements.find(e=>e.type==='video');
   assert.ok(!scene.overflow);assert.equal(movie.playerHeight, movie.w * 9 / 16);
   assert.ok(movie.y + movie.h <= scene.height);
 }
 const source='---\ntype: slides\n---\n# Local video\n\n[video:video.webm]{width=6in}\n\n---\n[youtube:M7lc1UVf-VE]{start=12}';const deck=slides.parse(source);assert.equal(slides.scene(deck,0).elements.filter(e=>e.type==='video').length,1);assert.equal(slides.scene(deck,0).elements.find(e=>e.type==='video').w,6);
 const fenced=slides.parse('---\ntype: slides\n---\n```\n[video:video.webm]\n```');assert.equal(slides.scene(fenced,0).elements.filter(e=>e.type==='video').length,0);
 assert.equal(rebaseReferences('[video:clips/test.mp4]\n`[video:clips/test.mp4]`','/work/lesson.md','/work/unit/lesson.md'),'[video:../clips/test.mp4]\n`[video:clips/test.mp4]`');
 const {buffer}=await buildPresentation(source,{root:path.resolve(__dirname,'fixtures')});const zip=await Zip.loadAsync(buffer);assert.ok(Object.keys(zip.files).some(name=>/ppt\/media\/.*\.webm$/.test(name)));assert.match(await zip.file('ppt/slides/slide1.xml').async('string'),/videoFile/);assert.match(await zip.file('ppt/slides/_rels/slide2.xml.rels').async('string'),/youtube.com/);
 const shared=await buildPresentation('---\ntype: slides\n---\n# Share the video\n\n[youtube:M7lc1UVf-VE]{embed=false qr=true}');
 const assets=await Zip.loadAsync(shared.buffer);
 assert.match(await assets.file('ppt/slides/slide1.xml').async('string'),/QR code for this YouTube video/);
 const relationships=await assets.file('ppt/slides/_rels/slide1.xml.rels').async('string');
 assert.match(relationships,/youtube.com\/watch/);assert.doesNotMatch(relationships,/youtube.com\/embed/);
 const placements=['left','right','below'];
 const placedSource='---\ntype: slides\n---\n'+placements.map(placement=>
   `# With QR\n\n[youtube:M7lc1UVf-VE]{width=4in qr=true qr-placement=${placement}}`).join('\n\n---\n\n');
 const placedDeck=slides.parse(placedSource);
 const placedPptx=await Zip.loadAsync((await buildPresentation(placedSource)).buffer);
 for (const [index,placement] of placements.entries()) {
   const scene=slides.scene(placedDeck,index), movie=scene.elements.find(e=>e.type==='video');
   assert.equal(movie.mainWidth,4);
   assert.ok(!scene.overflow);
   const xml=await placedPptx.file(`ppt/slides/slide${index+1}.xml`).async('string');
   const pictures=xml.match(/<p:pic>[\s\S]*?<\/p:pic>/g);
   const player=pictures.find(part=>part.includes(`Slide ${index+1} video`));
   const code=pictures.find(part=>part.includes('QR code for this YouTube video'));
   const offset=part=>part.match(/<a:off x="(\d+)" y="(\d+)"/).slice(1).map(Number);
   const emu=inches=>Math.round(inches*914400);
   assert.deepEqual(offset(player),[emu(movie.x+movie.mainOffset),emu(movie.y)]);
   assert.deepEqual(offset(code),[emu(movie.x+movie.qrOffsetX),emu(movie.y+movie.qrOffsetY)]);
   if (placement==='left') assert.ok(offset(code)[0] < offset(player)[0]);
   if (placement==='right') assert.ok(offset(code)[0] > offset(player)[0]);
   if (placement==='below') assert.ok(offset(code)[1] > offset(player)[1]);
 }
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'video-root-'));try{await fs.symlink(path.resolve(__dirname,'fixtures/video.webm'),path.join(temp,'outside.webm'));await assert.rejects(buildPresentation('---\ntype: slides\n---\n[video:outside.webm]',{root:temp}),/outside the open folder/);}finally{await fs.rm(temp,{recursive:true,force:true});}
 console.log('Video syntax validation, slide geometry, native PowerPoint media, and file boundaries passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
