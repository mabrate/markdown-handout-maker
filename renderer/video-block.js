/* Shared, validated video syntax. Remote embeds load only on an explicit click. */
(function(root,factory){const api=factory(typeof module==='object'?require('./qr-block'):root.HandoutQr);if(typeof module==='object'&&module.exports)module.exports=api;else root.HandoutVideo=api;})(typeof globalThis!=='undefined'?globalThis:this,function(qr){
  'use strict';
  const extensions=/\.(mp4|m4v|webm|ogv|ogg|mov)$/i;
  const syntax=/^\s*\[(youtube|video):([^\]\r\n]*)\](?:\{([^}\r\n]*)\})?\s*$/i;
  const widthPattern = /^(?:\d+(?:\.\d+)?|\.\d+)(?:in|cm|mm|px|%)$/;
  const toggles = [
    ['embed', 'showEmbed', 'Embed player', true],
    ['link', 'showLink', 'Show clickable URL', true],
    ['qr', 'showQr', 'Show QR code', false]
  ];
  const linkHeight = .26, qrSize = 1.1, qrGap = .14;
  const qrPlacements = ['below', 'left', 'right'];
  function escape(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function parse(line){
    const match=syntax.exec(line);if(!match)return null;
    const provider=match[1].toLowerCase()==='youtube'?'youtube':'local',value=match[2].trim(),attrs=match[3]||'';
    const result={type:'video',provider,value,attributes:attrs};
    const options=Object.fromEntries(attrs.split(/\s+/).filter(Boolean).map(token=>token.split('=')));
    if(options.width && (!widthPattern.test(options.width)||parseFloat(options.width)<=0))return {...result,error:'Video width needs a positive size such as 4in or 100%.'};
    result.mediaWidth=options.width||'';
    result.showEmbed = true;
    let start=options.start;
    if(provider==='youtube'){
      result.qrPlacement = options['qr-placement'] ?? 'below';
      if (!qrPlacements.includes(result.qrPlacement)) return { ...result, error: 'QR placement must be below, left, or right.' };
      for (const [key, property, label, fallback] of toggles) {
        if (options[key] !== undefined && !['true', 'false'].includes(options[key])) return { ...result, error: label + ' must be true or false.' };
        result[property] = options[key] === undefined ? fallback : options[key] === 'true';
      }
      let id=value;
      if(!/^[\w-]{11}$/.test(id)){
        let url;try{url=new URL(value);}catch{return {...result,error:'Use a YouTube watch, share, Shorts, or embed URL.'};}
        if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return {...result,error:'Use a YouTube web URL.'};
        const host=url.hostname.toLowerCase(),parts=url.pathname.split('/').filter(Boolean);
        if(host==='youtu.be')id=parts[0];
        else if(['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host))id=parts[0]==='watch'?url.searchParams.get('v'):['embed','shorts','live'].includes(parts[0])?parts[1]:'';
        else return {...result,error:'Only YouTube URLs can be embedded here.'};
        if(start===undefined){const time=url.searchParams.get('start')||url.searchParams.get('t');if(time){const duration=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(time);start=/^\d+$/.test(time)?time:duration?String((Number(duration[1])||0)*3600+(Number(duration[2])||0)*60+(Number(duration[3])||0)):undefined;}}
      }
      if(!/^[\w-]{11}$/.test(id||''))return {...result,error:'The YouTube video ID must contain 11 letters, numbers, dashes, or underscores.'};
      if(start!==undefined && (!/^\d+$/.test(start)||Number(start)>86400))return {...result,error:'Start time must be a whole number of seconds from 0 to 86400.'};
      result.start=Number(start)||0;result.id=id;result.url=`https://www.youtube.com/watch?v=${id}${result.start?'&t='+result.start:''}`;
      result.src=`https://www.youtube-nocookie.com/embed/${id}?playsinline=1${result.start?'&start='+result.start:''}`;result.label='YouTube video';
    }else{
      let decoded;try{decoded=decodeURIComponent(value);}catch{return {...result,error:'The video filename has invalid URL encoding.'};}
      if(!decoded || /^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(decoded)||/[\\\x00-\x1f?#]/.test(decoded)||!extensions.test(decoded))return {...result,error:'Use a relative MP4, M4V, WebM, OGV, OGG, or MOV filename from your open folder.'};
      result.src=value;result.label=decoded.split('/').pop();result.url='';
    }
    return result;
  }
  function withOptions(line, changes) {
    const original = parse(line);
    if (!original) return { error: 'Enter a YouTube URL or video ID.' };
    const values = new Map(original.attributes.split(/\s+/).filter(Boolean).map(attribute => [attribute.split('=')[0], attribute]));
    for (const [key, value] of Object.entries(changes)) {
      const toggle = toggles.find(option => option[0] === key);
      if (key !== 'width' && (!(toggle || key === 'qr-placement') || original.provider !== 'youtube')) continue;
      if (key === 'width' && value && (!widthPattern.test(value) || parseFloat(value) <= 0)) {
        return { error: 'Video width needs a positive size such as 4in or 100%.' };
      }
      if (value === '' || toggle?.[3] === value || key === 'qr-placement' && value === 'below') values.delete(key);
      else values.set(key, key + '=' + value);
    }
    const ending = line.match(/[ \t\r]*$/)[0];
    const marker = line.trimEnd().replace(/\{[^}]*\}$/, '');
    const text = marker + (values.size ? '{' + [...values.values()].join(' ') + '}' : '') + ending;
    const result = parse(text);
    return result && !result.error ? { text } : { error: result?.error || 'Enter a YouTube URL or video ID.' };
  }
  function edit(source, line, changes) {
    const lines = source.split('\n');
    const raw = lines[line] ?? '';
    const result = withOptions(raw, changes);
    if (result.error) return result;
    const start = lines.slice(0, line).reduce((offset, part) => offset + part.length + 1, 0);
    return { ...result, start, end: start + raw.length };
  }
  function addSettings(parent, block, change) {
    const fields = [['width', 'Video width', block.mediaWidth]];
    if (block.provider === 'youtube') {
      for (const [key, property, label] of toggles) fields.push([key, label, block[property]]);
    }
    for (const [key, label, value] of fields) {
      const field = document.createElement('label'), input = document.createElement('input');
      field.append(label + ' ', input);
      if (typeof value === 'boolean') {
        input.type = 'checkbox';
        input.checked = value;
      } else {
        input.type = 'text';
        input.value = value || '';
        input.placeholder = block.mainWidth ? 'Auto (' + Number(block.mainWidth.toFixed(2)) + 'in)' : 'Auto';
        input.title = 'Enter a width such as 4in or 75%, or leave blank to fit automatically.';
      }
      input.oninput = () => input.setCustomValidity('');
      input.onchange = () => {
        const result = change({ [key]: input.type === 'checkbox' ? input.checked : input.value.trim() });
        if (result?.error) { input.setCustomValidity(result.error); input.reportValidity(); }
      };
      parent.append(field);
    }
    if (block.provider === 'youtube') {
      const field = document.createElement('label'), select = document.createElement('select');
      field.append('QR placement ', select);
      select.setAttribute('aria-label', 'QR placement');
      for (const placement of qrPlacements) {
        select.add(new Option(placement[0].toUpperCase() + placement.slice(1), placement));
      }
      select.value = block.qrPlacement;
      select.disabled = !block.showQr;
      select.onchange = () => change({ 'qr-placement': select.value });
      parent.append(field);
    }
  }
  function qrBeside(block) {
    return block.showQr && (block.showEmbed || block.showLink) && block.qrPlacement !== 'below';
  }
  function sideSpace(block, width) {
    return qrBeside(block) ? { size: Math.min(qrSize, width * .4), gap: Math.min(qrGap, width * .08) } : null;
  }
  function metrics(block, mainWidth, qrSide) {
    const playerHeight = block.showEmbed ? mainWidth * 9 / 16 : 0;
    const captionHeight = block.showLink || block.provider === 'local' ? linkHeight : 0;
    const mainHeight = playerHeight + captionHeight;
    const qrHeight = block.showQr ? qrSide?.size ?? qrSize : 0;
    const sideWidth = qrSide ? qrHeight + qrSide.gap : 0;
    return {
      w: mainWidth + sideWidth, h: Math.max(.3, qrSide ? Math.max(mainHeight, qrHeight) : mainHeight + qrHeight),
      mainWidth, mainOffset: block.qrPlacement === 'left' ? sideWidth : 0,
      qrOffsetX: qrSide && block.qrPlacement === 'right' ? mainWidth + qrSide.gap : 0,
      qrOffsetY: qrSide ? 0 : mainHeight, qrSide, playerHeight, linkHeight: captionHeight, qrHeight
    };
  }
  function reference(block){return `${block.label}\n${block.provider==='youtube'?block.url:block.value+' (play in the app)'}`;}
  function markup(block,resolve=()=>null){
    if(block.error)return `<div class="video-error" role="note">${escape(block.error)}</div>`;
    let player = '';
    if(block.provider==='youtube')player='<button type="button" class="youtube-load">▶ Load YouTube video</button>';
    else{const url=resolve(block.src);player=url?`<video controls playsinline preload="metadata" src="${escape(url)}" aria-label="${escape(block.label)}"></video>`:'<div class="video-unavailable">Video not found. Check the filename and open its lesson folder.</div>';}
    const local = block.provider === 'local';
    const caption = block.showLink ? `<div class="video-caption"><a class="video-watch-link" href="${escape(block.url)}" target="_blank" rel="noopener">${escape(block.url)}</a></div>`
      : local ? `<div class="video-caption">${escape(block.label)}</div>` : '';
    const code = block.showQr ? qr.createQrSvg(block.url).svg : '';
    const hidden = !block.showEmbed && !caption && !code;
    const placement = qrBeside(block) ? block.qrPlacement : 'below';
    const screen = block.showEmbed ? `<div class="video-player">${player}</div><div class="video-print-reference">${escape(local ? reference(block) : block.label)}</div>` : '';
    const main = screen || caption ? `<div class="video-main">${screen}${caption}</div>` : '';
    return `<figure class="video-block${hidden ? ' video-block-hidden' : ''}" data-qr-placement="${placement}" data-video-provider="${block.provider}" data-video-source="${escape(block.value)}"${!local?` data-embed-url="${escape(block.src)}"`:''}${block.mediaWidth?` style="--video-width:${escape(block.mediaWidth)}"`:''}>` +
      main + (code ? `<div class="video-qr" role="img" aria-label="QR code for this YouTube video">${code}</div>` : '') +
      (hidden ? '<div class="video-hidden-label">YouTube video hidden</div>' : '') + '</figure>';
  }
  function create(block,resolve){const container=document.createElement('div');container.innerHTML=markup(block,resolve);return container.firstElementChild;}
  function activate(event){
    const button=event.target.closest('.youtube-load');if(!button)return false;
    const block=button.closest('.video-block'),url=block?.dataset.embedUrl;
    if(!/^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?playsinline=1(?:&start=\d+)?$/.test(url||''))return false;
    const frame=document.createElement('iframe');frame.src=url;frame.title='YouTube video player';frame.allow='accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
    button.replaceWith(frame);return true;
  }
  function stop(container){for(const video of container?.querySelectorAll('video')||[])video.pause();for(const frame of container?.querySelectorAll('.video-block iframe')||[])frame.src='about:blank';}
  return {parse,withOptions,edit,addSettings,metrics,sideSpace,markup,create,activate,stop,reference,extensions};
});
