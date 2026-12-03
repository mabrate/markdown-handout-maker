/* Slideshow UI; independent of the handout renderer and its CSS. */
(function () {
  'use strict';
  const model = window.HandoutSlides;
  function mount(options) {
    const { source, preview, previewPanel } = options;
    const templates = {
      'image-columns': '# Slide topic\n\n:::columns widths=3/5,2/5\n:::column\n## Key idea\n\n- Make one clear point.\n- Add a short supporting detail.\n- Ask students what they notice.\n\n:::column\n![Describe the image](image.jpg)\n:::',
      content: '# New slide\n\nAdd your content here.',
      'image-text': ':::background overlay=dark opacity=35\n![Background](image.jpg)\n:::\n\n:::text x=8% y=65% width=84% size=54 color=white\n**Your title here**\n:::',
      title: ':::text x=8% y=25% width=84% size=72 color=$ink align=center\n**Presentation title**\n:::\n\n:::text x=12% y=52% width=76% size=32 color=$ink align=center\nSubtitle or a short description\n:::',
      'bell-ringer': "# Class Topic or Goal\n\n**Bell Ringer:** What is the most interesting organism you've observed in the garden\n\n**Agenda:**\n- Observe the example.\n- Test one idea.\n- Record your evidence.\n\n:::notes\nMaterials and teacher reminders go here.\n:::"
    };
    preview.addEventListener('pointerdown', () => { releaseTab = false; });
    const lineOffset = line => source.value.split('\n').slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
    const insertionOffset = () => lineOffset(deck.slides[selected].endLine);
    function prepareInsertion(offset) {
      if (!mode) return;
      offset ??= insertionOffset();
      source.setSelectionRange(offset, offset);
    }
    function insertContent(text) {
      if (!mode) return;
      prepareInsertion(); options.edit('\n' + text, 1);
    }
    function insertTemplate(after, kind = 'content') {
      closeTemplates();
      if (source.value !== lastText) options.refresh();
      if (!mode || !deck.slides[after]) return;
      const offset = Math.min(source.value.length, lineOffset(deck.slides[after].endLine));
      const separator = '\n---\n\n';
      const content = templates[kind].replace(/\$ink/g, '#' + model.themes[deck.settings.theme].ink);
      options.edit(separator + content + '\n\n', separator.length, { start: offset, end: offset });
      options.refresh();
    }
    function insertSnippet(kind, afterOffset) {
      if (!mode) return;
      if(kind==='table'){const offset=lineOffset(deck.slides[selected].endLine);source.setSelectionRange(offset,offset);return;}
      if(kind==='fit'){fitContent();return;}
      if(kind==='footer'){openFooter();return;}
      if (kind === 'notes' && deck.slides[selected].notes) {
        const note = deck.slides[selected].noteSource; source.focus(); source.setSelectionRange(lineOffset(note.sourceStart), lineOffset(note.sourceEnd)); return;
      }
      const snippets = {
        columns: '\n:::columns\n:::column\n## First column\n\nAdd text or an image.\n\n:::column\n## Second column\n\nAdd text or an image.\n:::\n\n',
        background: '\n:::background\n![Background](image.jpg)\n:::\n\n',
        text: '\n:::text x=10% y=65% width=80% size=54 color=white\n**Your text here**\n:::\n\n',
        notes: '\n:::notes\nTeacher reminders go here.\n:::\n\n',
        youtube: '\n[youtube:https://www.youtube.com/watch?v=M7lc1UVf-VE]\n\n',
        video: '\n[video:media/clip.mp4]\n\n',
        qr: '\n[qr:https://example.com]{width=1.5in}\n\n',
        center: '\n:::center\n## Centered text\n\nAdd your content here.\n:::\n\n',
        checklist: '\n:::checklist\n- First item\n- Second item\n:::\n\n',
        list: '\n:::list columns=3\n1. **Observe** — Look closely at the example.\n2. **Ask** — Write a question.\n3. **Predict** — Explain what you expect.\n4. **Test** — Try your idea.\n5. **Record** — Capture your evidence.\n6. **Reflect** — Explain what changed.\n:::\n\n',
        grid: '\n:::grid columns=2 widths=1/2,1/2 cards\n:::cell\n## First card\n\nAdd your content here.\n:::cell\n## Second card\n\nAdd your content here.\n:::\n\n'
      };
      if (!snippets[kind]) return;
      if (afterOffset !== undefined) {
        options.insertBlock(snippets[kind].trim(), afterOffset);
        return;
      }
      const offset = lineOffset(kind === 'background' ? deck.slides[selected].startLine : deck.slides[selected].endLine);
      source.setSelectionRange(offset, offset); options.edit(snippets[kind], 1);
    }
    const navigation = previewPanel.querySelector('.slide-navigation');
    const previous = navigation.querySelector('.slide-previous');
    const next = navigation.querySelector('.slide-next');
    const counter = navigation.querySelector('.slide-counter');
    previous.onclick = () => jump(selected - 1, false);
    next.onclick = () => jump(selected + 1, false);
    navigation.querySelector('.slide-present').addEventListener('click', present);
    const outline = document.createElement('nav'); outline.className = 'slide-outline'; outline.hidden = true; outline.setAttribute('aria-label', 'Slide outline');
    const templateMenu = document.createElement('div');
    templateMenu.id = 'slide-template-menu';
    templateMenu.className = 'insert-options slide-template-menu';
    templateMenu.popover = 'auto';
    templateMenu.setAttribute('role', 'group');
    templateMenu.setAttribute('aria-label', 'Slide templates');
    let templateTrigger, templateOpenTimer, templateCloseTimer;
    for (const [kind, label] of [['bell-ringer', 'Bell-ringer'], ['image-text', 'Fullscreen image with text'], ['title', 'Title slide'], ['image-columns', 'Two columns: text + image']]) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = label;
      choice.onclick = () => { if (templateTrigger) insertTemplate(Number(templateTrigger.dataset.insertAfter), kind); };
      templateMenu.append(choice);
    }
    function clearTemplateTimers() {
      clearTimeout(templateOpenTimer);
      clearTimeout(templateCloseTimer);
    }
    function closeTemplates() {
      clearTemplateTimers();
      if (templateMenu.matches(':popover-open')) templateMenu.hidePopover();
    }
    function positionTemplateMenu() {
      if (!templateTrigger || !templateMenu.matches(':popover-open')) return;
      const anchor = templateTrigger.getBoundingClientRect(), strip = outline.getBoundingClientRect();
      if (anchor.right <= strip.left || anchor.left >= strip.right || anchor.bottom <= 0 || anchor.top >= innerHeight) {
        closeTemplates();
        return;
      }
      const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
      const center = anchor.left + (anchor.width - templateMenu.offsetWidth) / 2;
      templateMenu.style.left = Math.max(8, Math.min(center, width - templateMenu.offsetWidth - 8)) + 'px';
      templateMenu.style.top = (anchor.bottom + templateMenu.offsetHeight + 12 <= height
        ? anchor.bottom + 4 : Math.max(8, anchor.top - templateMenu.offsetHeight - 4)) + 'px';
    }
    function openTemplates(trigger, focus = false) {
      clearTemplateTimers();
      if (draggedSlide || !trigger.isConnected) return;
      if (templateTrigger !== trigger || !templateMenu.matches(':popover-open')) {
        closeTemplates();
        templateTrigger = trigger;
        trigger.setAttribute('aria-expanded', 'true');
        templateMenu.showPopover({ source: trigger });
        positionTemplateMenu();
      }
      if (focus && templateTrigger) templateMenu.firstElementChild.focus();
    }
    function scheduleTemplateClose() {
      clearTimeout(templateCloseTimer);
      if (!templateMenu.contains(document.activeElement)) templateCloseTimer = setTimeout(closeTemplates, 220);
    }
    function insertGap(index) {
      const gap = document.createElement('div');
      gap.className = 'slide-insert-gap';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      plus.dataset.insertAfter = index;
      plus.setAttribute('aria-label', `Add slide after slide ${index + 1}`);
      plus.setAttribute('aria-description', 'Press Down Arrow for slide templates.');
      plus.setAttribute('aria-controls', templateMenu.id);
      plus.setAttribute('aria-expanded', 'false');
      plus.onclick = () => insertTemplate(index);
      plus.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'mouse') return;
        clearTemplateTimers();
        if (templateTrigger !== plus) templateOpenTimer = setTimeout(() => openTemplates(plus), 240);
      });
      plus.addEventListener('pointerleave', () => {
        clearTimeout(templateOpenTimer);
        if (templateTrigger) scheduleTemplateClose();
      });
      plus.addEventListener('keydown', event => {
        if (event.key !== 'ArrowDown') return;
        event.preventDefault();
        openTemplates(plus, true);
      });
      plus.addEventListener('contextmenu', event => {
        event.preventDefault();
        openTemplates(plus, true);
      });
      gap.append(plus);
      return gap;
    }
    templateMenu.addEventListener('beforetoggle', event => {
      if (event.newState !== 'closed') return;
      templateTrigger?.setAttribute('aria-expanded', 'false');
      templateTrigger = null;
    });
    templateMenu.addEventListener('pointerenter', clearTemplateTimers);
    templateMenu.addEventListener('pointerleave', scheduleTemplateClose);
    for (const scroller of [outline, previewPanel]) scroller.addEventListener('scroll', positionTemplateMenu, { passive: true });
    window.addEventListener('resize', positionTemplateMenu);
    const reorderStatus=document.createElement('span');reorderStatus.className='slide-reorder-status';reorderStatus.setAttribute('role','status');navigation.append(reorderStatus);
    let draggedSlide=null,dropBoundary=null,dragScrollFrame=null;
    const summary = document.createElement('p'); summary.className = 'slide-warning-summary'; summary.hidden = true; summary.setAttribute('role', 'status');
    preview.before(outline, templateMenu, summary);
    const inspector = document.createElement('div'); inspector.className = 'slide-inspector'; inspector.hidden = true; inspector.setAttribute('aria-label', 'Selected slide element'); summary.after(inspector);
    let selectedElement = null, imageDimensions = new Map(), imageReady = Promise.resolve(); const dimensionCache = new Map();
    let deck, scenes = [], linkTargets = [], selected = 0, presentation, stage, presentationIndex = 0, mode = false, imageResolver, lastText, suppressPresentationJump = false;
    let finishingPresentation = false;
    let releaseTab = false;
    function cursorSlide() {
      const line = source.value.slice(0, source.selectionStart).split('\n').length - 1;
      const index = deck.slides.findIndex(slide => line >= (slide.markerLine >= 0 ? slide.markerLine : slide.startLine) && line < slide.endLine);
      return index >= 0 ? index : line < deck.slides[0].startLine ? 0 : deck.slides.length - 1;
    }
    function jump(index, focusEditor = false) {
      if (!deck || index < 0 || index >= deck.slides.length) return;
      // Commit the destination before rendering. Preview navigation owns the
      // current slide; asynchronous textarea selection events must not undo it.
      const slide=deck.slides[index],first=slide.blocks.find(block=>Number.isInteger(block.sourceStart)),firstLine=first?.sourceStart ?? slide.startLine,location=slide.titleSource||{sourceStart:firstLine,sourceEnd:firstLine+1};
      if(focusEditor)source.focus();else preview.focus({preventScroll:true});
      source.setSelectionRange(lineOffset(location.sourceStart),Math.min(source.value.length,lineOffset(location.sourceEnd)));
      showCurrent(index);
      source.dispatchEvent(new CustomEvent('editor:reveal-lines',{detail:{startLine:location.sourceStart,endLine:location.sourceEnd,focusEditor}}));
    }
    preview.addEventListener('keydown', event => {
      if (event.target.isContentEditable || event.target.closest('.video-player')) return;
      if (!mode || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target === preview && event.key === 'Escape') releaseTab = true;
      if (event.target === preview && event.key === 'Insert' && !event.shiftKey && window.handoutDesktop) {
        const element = preview.querySelector('.is-preview-selected')?.closest('[data-slide-insert-after]');
        if (!element) return;
        event.preventDefault(); event.stopPropagation();
        options.openInsertAfter(event, element);
        return;
      }
      if (event.target === preview && event.key === 'Tab') {
        if (releaseTab) { releaseTab = false; return; }
        const elements = [...preview.querySelectorAll('.slide-canvas [data-slide-tab]')].sort((a, b) => {
          const first = scenes[selected].elements[Number(a.dataset.slideElement)];
          const second = scenes[selected].elements[Number(b.dataset.slideElement)];
          return first.y - second.y || first.x - second.x;
        });
        if (!elements.length) return;
        const current = preview.querySelector('.is-preview-selected');
        const index = elements.findIndex(item => item.contains(current));
        const next = elements[index < 0 ? (event.shiftKey ? elements.length - 1 : 0)
          : (index + (event.shiftKey ? -1 : 1) + elements.length) % elements.length];
        event.preventDefault(); event.stopPropagation();
        selectElement(next);
        if (!options.navigateElement?.(next)) {
          current?.classList.remove('is-preview-selected');
          next.classList.add('is-preview-selected');
        }
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      if (event.shiftKey) return;
      if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      jump(selected + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1), false);
    });
    function mapSource(node, location) {
      if (Number.isInteger(location?.sourceStart) && Number.isInteger(location?.sourceEnd)) {
        node.dataset.sourceStart = location.sourceStart; node.dataset.sourceEnd = location.sourceEnd;
      }
    }
    const elementKey = element => ({ line: element.background ? element.blockStart : element.flowAlignment?.sourceStart ?? element.sourceStart, kind: element.background ? 'background' : element.type, occurrence: element.mediaOccurrence || 0 });
    function applyEdit(edit) { if (edit) { source.setSelectionRange(edit.start, edit.end); options.edit(edit.text, 0); } }
    function fitContent() {
      if(source.value!==lastText)options.refresh();
      if (!mode) return;
      const edit=model.overflowEdit(source.value,selected,'fit');
      if(edit){applyEdit(edit);options.refresh();}
    }
    function openFooter() {
      if(source.value!==lastText)options.refresh();
      if (!mode) return;
      let created=false;
      if(!deck.slides[selected].footer){
        const edit=model.footerInsertionEdit(source.value,selected);
        if(!edit)return;
        applyEdit(edit);options.refresh();created=true;
      }
      const footer=deck.slides[selected].footer;
      if(created){
        source.setSelectionRange(lineOffset(footer.sourceStart+1),lineOffset(footer.sourceEnd-1)-1);
        source.dispatchEvent(new CustomEvent('editor:reveal-lines',{detail:{startLine:footer.sourceStart+1,endLine:footer.sourceEnd-1,focusEditor:true}}));
      }
      showInspector(footer);
    }
    function showInspector(element) {
      if (element?.footer && deck.slides[selected].footer) element = deck.slides[selected].footer;

      inspector.replaceChildren(); inspector.hidden = !element || (element.footer && !deck.slides[selected].footer) || element.type==='shape' || !Number.isInteger(element.sourceStart);
      if (inspector.hidden) {preview.querySelectorAll('.slide-positioned-host').forEach(host=>host.classList.remove('is-selected'));return;}
      selectedElement = elementKey(element);
      preview.querySelectorAll('.slide-positioned-host').forEach(host=>{const target=scenes[selected].elements[Number(host.dataset.slideElement)];const key=elementKey(target);host.classList.toggle('is-selected',key.line===selectedElement.line && key.kind===selectedElement.kind && key.occurrence===selectedElement.occurrence);});
      if (element.type === 'thinking-map') {
        const diagram = preview.querySelector(`[data-thinking-map][data-source-start="${element.sourceStart}"]`);
        const button = options.thinkingMapEditButton?.(diagram);
        if (button) inspector.append(button);
        inspector.hidden = !button;
        requestAnimationFrame(fit);
        return;
      }
      const scene = scenes[selected];
      if (!element.qrSvg) {
        const label = document.createElement('strong');
        label.textContent = element.type === 'video' ? 'Video' : element.listLayout ? 'List layout' : element.type === 'footer' ? 'Footer' : element.background ? 'Background' : element.type === 'image' ? 'Image' : element.type === 'table' ? 'Table' : 'Text';
        inspector.append(label);
      }
      const field = (name, value, change, config = {}) => {
        const wrapper = document.createElement('label'); wrapper.textContent = name + ' ';
        const input = document.createElement(config.values ? 'select' : 'input'); input.setAttribute('aria-label', name);
        if (config.values) for (const [value, name] of config.values) { const option = document.createElement('option'); option.value = value; option.textContent = name; input.append(option); }
        else { input.type = config.type || 'number'; if (config.min !== undefined) input.min = config.min; if (config.max !== undefined) input.max = config.max; input.step = config.step || '1'; }
        input.value = value; input.onchange = () => { if (input.checkValidity()) change(config.values || ['text', 'color', 'url'].includes(input.type) ? input.value : Number(input.value)); else input.reportValidity(); };
        input.addEventListener('click', event => event.stopPropagation()); wrapper.append(input); inspector.append(wrapper); return input;
      };
      if (element.qrSvg) {
        field('QR Code width (in)', Math.round(element.w * 100) / 100,
          value => applyEdit(model.mediaEdit(source.value, element, value)), { min: .1, max: element.maxWidth, step: 'any' });
        const url = field('URL', element.qrUrl, value => {
          const edit = model.qrUrlEdit(source.value, element, value);
          if (edit) applyEdit(edit);
          else { url.setCustomValidity('Enter an http:// or https:// URL.'); url.reportValidity(); }
        }, { type: 'url' });
        url.addEventListener('input', () => url.setCustomValidity(''));
      } else if (element.type === 'video') {
        window.HandoutVideo.addSettings(inspector, element, changes => {
          if (source.value !== lastText) return;
          const result = window.HandoutVideo.edit(source.value, element.sourceStart, changes);
          if (!result.error) applyEdit(result);
          return result;
        });
      } else if (element.listLayout) {
        const block = element.listLayout, update = (key, value) => applyEdit(model.listLayoutEdit(source.value, block, { [key]: value }));
        field('List type', block.items[0]?.ordered ? 'ordered' : 'unordered', value => applyEdit(model.listTypeEdit(source.value, block, value === 'ordered')), { values: [['ordered', 'Ordered (numbers)'], ['unordered', 'Unordered']] });
        field('List columns', String(block.columnCount), value => update('columns', value), { values: [['1', '1 (vertical list)'], ['2', '2'], ['3', '3'], ['4', '4']] });
        const widths = field('Column widths', block.customWidths || '', value => {
          const edit = model.listLayoutEdit(source.value, block, { widths: value });
          widths.setCustomValidity(edit ? '' : `Enter one width for all columns, or ${block.columnCount} widths separated by commas, such as 2in or 5cm. Bare numbers mean inches. Leave blank for automatic equal widths.`);
          if (edit) applyEdit(edit); else widths.reportValidity();
        }, { type: 'text' });
        widths.placeholder = 'Auto, 2in, or ' + Array(block.columnCount).fill('2in').join(',');
        widths.oninput = () => widths.setCustomValidity('');
        field('List alignment', block.align, value => update('align', value), { values: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] });
        const color = field('Number color', block.numberColor ? '#' + block.numberColor : '', value => {
          const edit = model.listLayoutEdit(source.value, block, { 'number-color': value });
          color.setCustomValidity(edit ? '' : 'Use a basic color name or #RRGGBB, or leave blank for the theme accent.');
          if (edit) applyEdit(edit); else color.reportValidity();
        }, { type: 'text' });
        color.placeholder = 'Theme accent'; color.oninput = () => color.setCustomValidity('');
        const size = field('Number size (pt)', block.numberSize || '', value => {
          const edit = model.listLayoutEdit(source.value, block, { 'number-size': value });
          size.setCustomValidity(edit ? '' : 'Use auto or 8–144 points.');
          if (edit) applyEdit(edit); else size.reportValidity();
        }, { type: 'text' });
        size.placeholder = 'Auto'; size.oninput = () => size.setCustomValidity('');
        field('List gap', block.gap, value => update('gap', value), { values: ['small', 'medium', 'large'].map(value => [value, value]) });
      } else if (element.type === 'footer') {
        const update = (key, value) => applyEdit(model.footerEdit(source.value, element, { [key]: value }));
        for (const [key,name,min,max,step] of [['height','Footer height (in)',.25,2,.05],['size','Footer text size (pt)',8,48,1],['padding','Footer padding (in)',0,.5,.01],['gap','Footer gap (in)',0,1,.05]]) field(name,element[key],value=>update(key,value),{min,max,step});
        for (const [key,name] of [['color','Footer text color'],['background','Footer background']]) {
          const input=field(name,element[key] ? '#'+element[key] : '',value=>{const edit=model.footerEdit(source.value,element,{[key]:value});input.setCustomValidity(edit?'':'Use a color name or #RRGGBB, or leave blank.');if(edit)applyEdit(edit);else input.reportValidity();},{type:'text'});
          input.placeholder=key==='color'?'Theme color':'Transparent'; input.oninput=()=>input.setCustomValidity('');
        }
        field('Footer alignment',element.align,value=>update('align',value),{values:['left','center','right'].map(value=>[value,value])});
        for (const [key,name] of [['persist','Continue on following slides'],['hidden','Hide footer'],['overlay','Overlay slide content']]) field(name,String(element[key]),value=>update(key,value),{values:[['false','No'],['true','Yes']]});
        const hint=document.createElement('span');hint.textContent='Edit footer images and paragraphs in Markdown. Height is a minimum; the footer grows to fit the text size. Editing an inherited footer changes its original block.';inspector.append(hint);
      } else if (element.background) {
        const imagePath=field('Image path', element.src, value => {const edit=model.backgroundEdit(source.value,element,{imagePath:value});imagePath.setCustomValidity(edit?'':'Use a relative image filename from your lesson folder.');if(edit)applyEdit(edit);else imagePath.reportValidity();}, { type: 'text' });
        imagePath.oninput=()=>imagePath.setCustomValidity('');
        field('Crop position', element.position, value => applyEdit(model.backgroundEdit(source.value, element, { position: value })), { values: ['center','left','right','top','bottom','top-left','top-right','bottom-left','bottom-right'].map(value => [value,value]) });
        field('Overlay', element.overlay, value => applyEdit(model.backgroundEdit(source.value, element, { overlay: value })), { values: [['none','None'],['dark','Dark'],['light','Light']] });
        field('Overlay opacity (%)', element.opacity, value => applyEdit(model.backgroundEdit(source.value, element, { opacity: value })), { min:0,max:100 });
        const remove = document.createElement('button'); remove.textContent = 'Remove background'; remove.onclick = () => { applyEdit(model.backgroundEdit(source.value, element, { remove:true })); selectedElement = null; inspector.hidden = true; }; inspector.append(remove);
      } else if (element.positioned) {
        const update = (key, value) => applyEdit(model.positionEdit(source.value, element.sourceStart, { [key]:value }));
        field('Font size (pt)', Math.round(element.fontSize / scene.textScale), value => update('size',value), {min:8,max:144});
        field('Letter spacing (pt)', Number((element.letterSpacing / scene.textScale).toPrecision(12)), value => update('letter-spacing', value), { min: -model.letterSpacingLimit, max: model.letterSpacingLimit, step: 'any' });
        field('Text color', '#' + element.color, value => update('color',value), {type:'color'});
        const font = element.font || scene.theme.font;
        field('Font', font === 'Courier New' ? 'CourierNew' : font === 'Trebuchet MS' ? 'TrebuchetMS' : font, value => update('font',value), {values:[['Arial','Arial'],['TrebuchetMS','Trebuchet MS'],['Calibri','Calibri'],['Georgia','Georgia'],['Verdana','Verdana'],['CourierNew','Courier New']]});
        field('Text alignment', element.align, value => update('align',value), {values:[['left','Left'],['center','Center'],['right','Right']]});
        for (const [key,name,value] of [['x','Left (%)',element.x / scene.width * 100],['y','Top (%)',element.y / scene.height * 100],['width','Text width (%)',element.w / scene.width * 100]]) field(name,Math.round(value * 10) / 10,value=>update(key,value),{min:key==='width'?1:0,max:100,step:.1});
      } else if (element.type === 'image') {
        field('Image width (in)',Math.round(element.w * 100) / 100,value=>applyEdit(model.mediaEdit(source.value,element,value)),{min:Math.min(.5,element.maxWidth),max:element.maxWidth,step:.01});
        const hint = document.createElement('span'); hint.textContent = 'Drag the resize handle to keep proportions.'; inspector.append(hint);
      } else if (element.type === 'text') {
        if (element.heading && element.listId === undefined) {
          const alignment = field('Heading alignment', element.align || 'left', value => applyEdit(model.headingAlignmentEdit(source.value, element, value)), { values: [['left', 'Left'], ['center', 'Center']] });
          alignment.disabled = element.align === 'center' && !element.flowAlignment;
          if (alignment.disabled) alignment.title = 'This heading is inside a larger centered group. Edit its surrounding block in Markdown.';
        }
        if (!element.heading) inspector.hidden = true;
      } else { const hint=document.createElement('span'); hint.textContent='Double-click a table cell to edit it.'; inspector.append(hint); }
      const vector = element.type === 'image' && options.imageEditButton?.(imageResolver(element.src));
      if (vector) inspector.append(vector);
      requestAnimationFrame(fit);
    }
    function refreshInspector() {
      const element = selectedElement && scenes[selected].elements.find(element => { const key=elementKey(element); return key.line===selectedElement.line && key.kind===selectedElement.kind && key.occurrence===selectedElement.occurrence; });
      showInspector(element || (selectedElement?.kind === 'footer' ? deck.slides[selected].footer : null));
    }
    function selectElement(target) {
      if (!mode || !preview.contains(target) || !target.closest('.slide-canvas')) return;
      const item = target.closest('[data-slide-element]');
      if (!item) selectedElement = null;
      showInspector(item ? scenes[selected].elements[Number(item.dataset.slideElement)] : null);
    }
    function positionedControls(host, item, element, scene, canvas, flowing) {
      const tools = document.createElement('div'); tools.className = 'slide-text-tools';
      const movie = element.type === 'video';
      const media = element.type === 'image' || movie;
      const videoSideWidth = movie ? element.w - element.mainWidth : 0;
      if (media && element.mediaAlign === 'right') { tools.style.left='0';tools.style.right='auto';tools.style.transformOrigin='top left'; }
      const controls = media ? [['resize', movie ? 'Resize video proportionally' : element.qrSvg ? 'Resize QR code proportionally' : 'Resize image proportionally']]
        : flowing ? [['move', 'Move text']] : [['move', 'Move text'], ['resize', 'Resize text width']];
      for (const [action, label] of controls) {
        const handle = document.createElement('button'); handle.type = 'button'; handle.textContent = action === 'move' ? '✥' : '↔ Width'; handle.setAttribute('aria-label', label); handle.title = action === 'move' ? 'Drag to move this text' : 'Drag to change text wrapping width';
        if (action === 'move') handle.className = 'slide-move-handle';
        if (flowing) handle.title += ' or press Enter, then use the position fields';
        handle.onclick = event => {
          event.stopPropagation();
          if (movie && event.detail === 0) inspector.querySelector('input')?.focus();
          if (flowing && event.detail === 0 && source.value === lastText) {
            applyEdit(model.movableTextEdit(lastText, element, scene));
          }
        };
        handle.onpointerdown = event => {
          if (event.button !== 0) return;
          event.preventDefault(); event.stopPropagation();
          const before = source.value, rect = canvas.getBoundingClientRect();
          const box = flowing && element.listId !== undefined ? scene.lists[element.listId] : element;
          const origin = { x: box.x / scene.width * 100, y: box.y / scene.height * 100, width: box.w / scene.width * 100 };
          const moving = box === element ? [host] : [...canvas.children].filter(node => scene.elements[Number(node.dataset.slideElement)]?.listId === element.listId);
          const positions = moving.map(node => ({ node, left: parseFloat(node.style.left), top: parseFloat(node.style.top) }));
          const style = host.getAttribute('style'), textStyle = item.getAttribute('style'), startX = event.clientX, startY = event.clientY;
          let values = { ...origin }, moved = false;
          handle.setPointerCapture(event.pointerId);
          const move = current => {
            const dx = (current.clientX - startX) / rect.width * 100, dy = (current.clientY - startY) / rect.height * 100;
            moved ||= Math.abs(current.clientX - startX) + Math.abs(current.clientY - startY) > 3;
            if (action === 'move') {
              values.x = Math.max(0, Math.min(flowing ? 99 : 100 - origin.width, origin.x + dx));
              values.y = Math.max(0, Math.min(Math.max(0, 100 - box.h / scene.height * 100), origin.y + dy));
              values.width = Math.min(origin.width, 100 - values.x);
              for (const { node, left, top } of positions) {
                node.style.left = `${left + (values.x - origin.x) / 100 * scene.width * 96}px`;
                node.style.top = `${top + (values.y - origin.y) / 100 * scene.height * 96}px`;
              }
            } else {
              values.width = Math.max(media ? Math.min(videoSideWidth + (element.qrSvg ? .75 : .5),element.maxWidth) / scene.width * 100 : 1, Math.min(media ? element.maxWidth / scene.width * 100 : 100 - origin.x, origin.width + dx * (media && element.mediaAlign === 'right' ? -1 : 1)));
              const width = values.width / 100 * scene.width * 96;
              host.style.width = item.style.width = `${width}px`;
              if (movie) {
                const size = window.HandoutVideo.metrics(element, width / 96 - videoSideWidth, element.qrSide);
                host.style.height = item.style.height = `${96 * size.h}px`;
              } else if (media) {
                const ratio = element.qrSvg ? 1 : item.naturalWidth / item.naturalHeight || element.w / element.h;
                host.style.height = item.style.height = `${width / ratio}px`;
                if (element.mediaAlign === 'right') host.style.left=`${(element.x + element.w) * 96 - width}px`;
              } else { item.style.height = 'auto'; host.style.height = `${item.scrollHeight}px`; }
            }
          };
          const finish = current => {
            handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', finish); handle.removeEventListener('lostpointercapture', finish); document.removeEventListener('keydown', escape, true);
            if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
            if (moved) {
              // A drag must not become a preview click after moving/cancelling.
              canvas.dataset.suppressClick = 'true';
              const clear = () => setTimeout(() => delete canvas.dataset.suppressClick, 0);
              if (current.type === 'keydown') document.addEventListener('pointerup', clear, { once: true }); else clear();
            }
            for (const { node, left, top } of positions) { node.style.left = `${left}px`; node.style.top = `${top}px`; }
            host.setAttribute('style', style); item.setAttribute('style', textStyle);
            if (current.type !== 'pointerup' || !moved || source.value !== before) return;
            const width = Math.round((values.width / 100 * scene.width - videoSideWidth) * 100) / 100;
            const edit = movie ? window.HandoutVideo.edit(before, element.sourceStart, { width: width + 'in' })
              : media ? model.mediaEdit(before, element, width)
              : flowing ? model.movableTextEdit(before, element, scene, Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Math.round(value * 10) / 10])))
                : model.positionEdit(before, element.sourceStart, action === 'move' ? { x: values.x, y: values.y } : { width: values.width });
            if (edit && !edit.error) options.edit(edit.text, 0, { start: edit.start, end: edit.end });
          };
          const escape = key => { if (key.key === 'Escape') { key.preventDefault(); key.stopPropagation(); finish(key); } };
          handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish); handle.addEventListener('lostpointercapture', finish); document.addEventListener('keydown', escape, true);
        };
        tools.append(handle);
      }
      host.append(tools);
    }
    function canvas(scene, interactive = false, thumbnail = false) {
      const node = document.createElement('article'); node.className = 'slide-canvas';
      node.style.width = `${scene.width * 96}px`; node.style.height = `${scene.height * 96}px`;
      node.style.backgroundColor = '#' + scene.theme.background; node.style.color = '#' + scene.theme.ink; node.style.fontFamily = scene.theme.font + ', Arial, sans-serif';
      const appendRuns=(parent,runs,element)=>{for(const run of runs){
        const span=document.createElement(run.href && !thumbnail?'a':'span');span.textContent=run.text;mapSource(span,run);
        if(run.href){if(!thumbnail)span.href=run.href;span.title=run.href.startsWith('#')?'Jump within this document':(interactive?'Shift-click':'Ctrl-click')+' (⌘-click on Mac) to open in your browser';span.style.color='#'+(element.positioned?element.color:scene.theme.accent);}
        if(run.bold)span.style.fontWeight='bold';if(run.italic)span.style.fontStyle='italic';if(run.code)span.style.fontFamily='Courier New';parent.append(span);
      }};
      for (const [elementIndex, element] of scene.elements.entries()) {
        let item;
        if (element.type === 'video') {
          if (thumbnail) {
            item = document.createElement('div');
            if (element.showEmbed || element.showLink || element.showQr) {
              item.className = 'slide-video-thumbnail';
              item.textContent = element.showEmbed ? '▶' : element.showLink ? 'URL' : 'QR';
            }
          } else {
            item = window.HandoutVideo.create(element, options.video || imageResolver);
            item.style.setProperty('--video-link-color', '#' + scene.theme.accent);
            if (element.qrSide) {
              item.style.setProperty('--video-qr-size', `${element.qrSide.size * 96}px`);
              item.style.setProperty('--video-qr-gap', `${element.qrSide.gap * 96}px`);
            }
          }
        } else if (element.type === 'image') {
          item = document.createElement('img'); item.alt = element.alt; item.draggable=false; item.src = element.qrSvg ? element.src : imageResolver(element.src) || '';
          if (element.qrSvg) item.classList.add('slide-qr');
          else if (interactive) item.dataset.previewImageOccurrence = element.mediaOccurrence || 0;
          if (element.background) { item.classList.add('slide-background'); item.style.objectFit = 'cover'; item.style.objectPosition = `${element.anchor[0] * 100}% ${element.anchor[1] * 100}%`; }
          item.addEventListener('error', () => { item.classList.add('slide-image-missing'); item.title = `Could not load ${element.src}`; if(!thumbnail){summary.hidden = false; summary.textContent = 'An image could not load. Check its relative filename before exporting.';} });
        } else if (element.type === 'thinking-map') {
          item = document.createElement('div');
          item.className = 'thinking-map';
          item.innerHTML = window.HandoutThinkingMap.markup(element.geometry, element.map.kind, { links: !thumbnail });
          item.style.setProperty('--thinking-map-link-color', '#' + scene.theme.accent);
          if (interactive) {
            item.dataset.thinkingMap = element.map.kind;
            if (window.handoutDesktop) item.title = 'Select the map to show editing controls.';
          }
        } else if (element.type === 'shape') {
          item = document.createElement('div'); item.className = element.stroke ? 'slide-grid-card' : 'slide-background-overlay'; item.style.backgroundColor = '#' + element.color; item.style.opacity = element.opacity / 100;
          if(element.stroke){item.style.border='1px solid #'+element.stroke;item.style.boxSizing='border-box';}else item.style.pointerEvents = 'none';
        } else if (element.type === 'table') {
          item = document.createElement('table');
          for (const [rowIndex, row] of element.rows.entries()) { const tr = document.createElement('tr'); mapSource(tr, element.rowSources?.[rowIndex]); for (const [columnIndex,value] of row.entries()) { const td = document.createElement(rowIndex ? 'td' : 'th');if(element.cellRuns)appendRuns(td,element.cellRuns[rowIndex][columnIndex],element);else td.textContent=value;td.style.textAlign=element.alignments?.[columnIndex]||'left'; td.style.borderColor = '#' + scene.theme.muted; tr.append(td); } item.append(tr); }
          item.style.color = '#' + scene.theme.ink;
        } else {
          item = document.createElement('div'); item.className = 'slide-text';
          if (!element.code && !element.listMarker && !element.bulletMarker && !element.footer) {
            item.dataset.previewText = '';
            if (interactive && element.listId !== undefined) item.dataset.previewList = `list-${element.listId}`;
            else if (interactive && element.listLayout) item.dataset.previewList = `layout-${element.listLayout.sourceStart}`;
          }
          if(element.positioned && element.paragraphs?.some(paragraph=>paragraph.bullet)){
            for(const [i,paragraph] of element.paragraphs.entries()){
              const row=document.createElement('div');row.style.position='relative';mapSource(row,paragraph);
              if (!paragraph.code) row.dataset.previewText = '';
              if(i>0 && !(paragraph.bullet && element.paragraphs[i-1].bullet))row.style.marginTop='1.2em';
              if(paragraph.bullet){row.style.paddingLeft=((paragraph.depth||0)+1)+'em';const marker=document.createElement('span');marker.dataset.previewMarker='';marker.textContent=paragraph.bullet;Object.assign(marker.style,{position:'absolute',left:(paragraph.depth||0)+'em',width:'1em'});row.append(marker);}
              appendRuns(row,paragraph.runs,element);item.append(row);
            }
          }else appendRuns(item,element.runs,element);
          item.style.textAlign = element.align || 'left'; item.style.color = '#' + element.color; if (element.bold) item.style.fontWeight = 'bold';
          if (element.lineHeight) item.style.lineHeight = String(element.lineHeight);
          if (element.letterSpacing) {
            item.style.letterSpacing = `${element.letterSpacing}pt`;
            item.style.fontKerning = 'none';
          }
          if (element.font) item.style.fontFamily=element.font === 'Trebuchet MS' ? '"Trebuchet MS", Arial, sans-serif' : element.font;
          if (element.code) item.style.fontFamily = 'Courier New';
        }
        mapSource(item, element);
        if (interactive) {
          if (Number.isInteger(element.sourceStart) && element.type !== 'shape' && !element.listMarker &&
              !element.bulletMarker && !element.background) item.dataset.slideTab = '';
          const slide = deck.slides[selected], footer = slide.footer;
          const localFooter = element.footer && footer && footer.sourceStart >= slide.startLine;
          const after = element.listLayout?.sourceEnd ?? element.flowAlignment?.sourceEnd ?? element.insertAfterLine ?? element.sourceEnd;
          if (item.hasAttribute('data-slide-tab') && !element.footer && Number.isInteger(after) &&
              after > element.sourceStart && after <= slide.endLine) item.dataset.slideInsertAfter = after;
          const removal = element.background ? [element.blockStart, element.blockEnd]
            : element.flowAlignment ? [element.flowAlignment.sourceStart, element.flowAlignment.sourceEnd]
            : localFooter && footer.blocks.length === 1 ? [footer.sourceStart, footer.sourceEnd] : null;
          if (removal) [item.dataset.previewDeleteStart, item.dataset.previewDeleteEnd] = removal;
          if (element.type === 'shape' || element.footer && !localFooter) item.dataset.previewDeleteDisabled = '';
        }
        item.dataset.slideElement=elementIndex;
        item.style.position = 'absolute'; item.style.left = `${element.x * 96}px`; item.style.top = `${element.y * 96}px`; item.style.width = `${element.w * 96}px`; item.style.height = `${element.h * 96}px`;
        if (element.fontSize) item.style.fontSize = `${element.fontSize * 96 / 72}px`;
        if (element.positioned) item.classList.add('slide-positioned-text');
        if (element.listMarker) item.classList.add('slide-list-marker');
        const flowing = interactive && !element.positioned && element.type === 'text' && !element.code && !element.listMarker && !element.bulletMarker &&
          !!model.movableTextEdit(lastText, element, scene);
        if ((flowing || element.positioned || element.type === 'video' || (element.type==='image' && !element.background && !element.footer)) && interactive) {
          const host = document.createElement('div'); host.className = 'slide-positioned-host' + (element.type==='image'||element.type==='video'?' slide-media-host':''); host.setAttribute('role', 'group'); host.setAttribute('aria-label', element.type==='video'?'Slide video':element.type==='image'?'Slide image':'Positioned text'); host.dataset.slideElement=elementIndex;
          const key=elementKey(element);if(selectedElement && key.line===selectedElement.line && key.kind===selectedElement.kind)host.classList.add('is-selected');
          Object.assign(host.style, { position: 'absolute', left: item.style.left, top: item.style.top, width: item.style.width, height: item.style.height });
          if (flowing) { host.classList.add('slide-flow-host'); host.setAttribute('aria-label', 'Slide text'); }
          item.style.left = '0'; item.style.top = '0'; host.append(item); positionedControls(host, item, element, scene, node, flowing); node.append(host);
        } else node.append(item);
      }
      if (interactive) node.addEventListener('click', event => {
        if (event.target.closest('.video-player')) return;
        if (node.dataset.suppressClick) { delete node.dataset.suppressClick; event.preventDefault(); event.stopImmediatePropagation(); return; }
        selectElement(event.target);
      }, true);
      return node;
    }
    function thumbnail(index) {
      const scene=scenes[index],frame=document.createElement('span');frame.className='slide-thumbnail';frame.setAttribute('aria-hidden','true');frame.inert=true;
      const width=132;frame.style.width=width+'px';frame.style.height=(width*scene.height/scene.width)+'px';
      const miniature=canvas(scene,false,true);miniature.style.transform=`scale(${width/(scene.width*96)})`;frame.append(miniature);return frame;
    }
    function refreshThumbnails() {
      for(const item of outline.querySelectorAll('button[data-slide-index]')){
        const old=item.querySelector('.slide-thumbnail');old?.replaceWith(thumbnail(Number(item.dataset.slideIndex)));
      }
    }
    function clearDropTarget() {
      outline.querySelectorAll('.drop-before,.drop-after').forEach(item=>item.classList.remove('drop-before','drop-after'));dropBoundary=null;
    }
    function stopDrag() {
      if(dragScrollFrame)cancelAnimationFrame(dragScrollFrame);dragScrollFrame=null;draggedSlide=null;clearDropTarget();outline.classList.remove('is-dragging');
    }
    function moveSlide(from,to,keyboard=false) {
      const edit=model.reorderEdit(source.value,from,to);if(!edit)return;
      const title=model.plain(deck.slides[from].outlineTitle||deck.slides[from].title)||'Untitled slide';
      // Commit one undoable source replacement before rebuilding the outline.
      source.focus({preventScroll:true});source.setSelectionRange(edit.start,edit.end);options.edit(edit.text,0);selectedElement=null;
      if(options.refresh)options.refresh();else render(source.value,imageResolver);
      jump(edit.index,false);
      if(keyboard)outline.querySelector(`button[data-slide-index="${edit.index}"]`)?.focus({preventScroll:true});
      reorderStatus.textContent=`Moved ${title} to slide ${edit.index+1} of ${deck.slides.length}.`;
    }
    let closeSlideMenu = () => {};
    function columnsEdit(index) { return model.imageTextEdit(source.value,index,imageDimensions) || model.overflowEdit(source.value,index,'columns'); }
    function slideMenu(index, event) {
      event.preventDefault(); event.stopPropagation(); closeSlideMenu();
      if(source.value!==lastText)options.refresh();
      if(!mode || !deck.slides[index])return;
      document.querySelector('.image-context-menu')?.remove();
      const original = source.value, menu = document.createElement('div'); menu.className = 'image-context-menu'; menu.setAttribute('role', 'menu');
      const outside = e => { if (!menu.contains(e.target)) closeSlideMenu(); };
      const escape = e => { if (e.key === 'Escape') { e.preventDefault(); closeSlideMenu(); (event.target.closest('button') || preview).focus({ preventScroll: true }); } };
      closeSlideMenu = () => { menu.remove(); window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape); };
      function action(label, edit, message) {
        const button=document.createElement('button');button.type='button';button.textContent=label;button.setAttribute('role','menuitem');button.disabled=!edit;
        button.onclick=()=>{
          closeSlideMenu();if(source.value!==original || !edit)return;
          source.focus({preventScroll:true});source.setSelectionRange(edit.start,edit.end);options.edit(edit.text,0);selectedElement=null;
          if(options.refresh)options.refresh();else render(source.value,imageResolver);
          jump(edit.index ?? index,false);reorderStatus.textContent=message;
        };
        menu.append(button);
      }
      const columns=columnsEdit(index);if(columns)action('Create columns',columns,`Created columns on slide ${index+1}.`);
      action('Duplicate slide',model.duplicateEdit(source.value,index),`Duplicated slide ${index+1} as slide ${index+2}.`);
      action('Delete slide',model.deleteEdit(source.value,index),`Deleted slide ${index+1}. Undo restores it.`);
      document.body.append(menu); menu.style.left = `${Math.max(0, Math.min(event.clientX, innerWidth - menu.offsetWidth - 8))}px`; menu.style.top = `${Math.max(0, Math.min(event.clientY, innerHeight - menu.offsetHeight - 8))}px`;
      window.addEventListener('pointerdown', outside); window.addEventListener('keydown', escape); menu.querySelector('button:not(:disabled)')?.focus();
    }
    function dragTarget(event) {
      const items=outline.querySelectorAll('button[data-slide-index]');
      for(const [index,item] of [...items].entries()){const box=item.getBoundingClientRect();if(event.clientX<box.left+box.width/2)return index;}
      return deck.slides.length;
    }
    let dragClientX=0;
    function scrollDrag() {
      if(!draggedSlide){dragScrollFrame=null;return;}
      const box=outline.getBoundingClientRect(),edge=32;
      const speed=dragClientX<box.left+edge?-8:dragClientX>box.right-edge?8:0;
      if(speed){outline.scrollLeft+=speed;const target=document.elementFromPoint(Math.max(box.left+2,Math.min(box.right-2,dragClientX)),box.top+box.height/2);if(target && outline.contains(target))markDrop({target,clientX:dragClientX});}
      dragScrollFrame=requestAnimationFrame(scrollDrag);
    }
    function markDrop(event) {
      const boundary=dragTarget(event);clearDropTarget();dropBoundary=boundary;
      const items=outline.querySelectorAll('button[data-slide-index]');
      if(boundary<items.length)items[boundary].classList.add('drop-before');else items[items.length-1]?.classList.add('drop-after');
    }
    outline.addEventListener('dragover',event=>{
      if(!draggedSlide || draggedSlide.source!==source.value)return;
      event.preventDefault();event.dataTransfer.dropEffect='move';dragClientX=event.clientX;markDrop(event);
      if(!dragScrollFrame)dragScrollFrame=requestAnimationFrame(scrollDrag);
    });
    outline.addEventListener('dragleave',event=>{if(!outline.contains(event.relatedTarget)){clearDropTarget();if(dragScrollFrame)cancelAnimationFrame(dragScrollFrame);dragScrollFrame=null;}});
    outline.addEventListener('drop',event=>{
      if(!draggedSlide)return;event.preventDefault();event.stopPropagation();
      const moving=draggedSlide,boundary=dropBoundary??dragTarget(event);stopDrag();
      if(moving.source!==source.value)return;
      const to=boundary>moving.index?boundary-1:boundary;
      moveSlide(moving.index,to);
    });
    outline.addEventListener('dragend',stopDrag);
    outline.addEventListener('keydown',event=>{
      const item=event.target.closest('button[data-slide-index]');if(!item)return;
      if(event.key==='Escape'){stopDrag();return;}
      if(event.altKey && event.shiftKey && ['ArrowLeft','ArrowRight'].includes(event.key)){
        event.preventDefault();event.stopPropagation();const from=Number(item.dataset.slideIndex),to=from+(event.key==='ArrowLeft'?-1:1);
        moveSlide(from,to,true);
      }
    });
    function buildOutline() {
      const scroll=outline.scrollLeft;stopDrag();closeTemplates();outline.replaceChildren();
      for(const [index,slide] of deck.slides.entries()){
        const item=document.createElement('button'),label=document.createElement('span');item.type='button';item.draggable=true;item.dataset.slideIndex=index;
        const title=`${index+1}. ${model.plain(slide.outlineTitle||slide.title)||'Untitled slide'}`;item.setAttribute('aria-label',title);item.title=title+' — Drag to reorder; Alt+Shift+Left/Right moves a focused thumbnail.';
        label.className='slide-thumbnail-label';label.textContent=title;item.append(thumbnail(index),label);
        item.onclick=()=>{if(!draggedSlide)jump(index,false);};
        item.addEventListener('contextmenu', event => slideMenu(index, event));
        item.addEventListener('dragstart',event=>{closeTemplates();draggedSlide={index,source:source.value};event.dataTransfer.setData('application/x-handout-slide',String(index));event.dataTransfer.effectAllowed='move';outline.classList.add('is-dragging');});
        outline.append(item, insertGap(index));
      }
      outline.scrollLeft=scroll;
    }
    function card(index, forExport = false) {
      const scene = scenes[index], slide = deck.slides[index];
      const item = document.createElement('section'); item.className = 'slide-card'; item.dataset.slideIndex = index;
      const frame = document.createElement('div'); frame.className = 'slide-frame'; frame.style.setProperty('--slide-width', `${scene.width}in`); frame.style.setProperty('--slide-height', `${scene.height}in`);
      frame.style.width = `${scene.width * 96}px`; frame.style.height = `${scene.height * 96}px`; frame.append(canvas(scene, !forExport)); item.append(frame);
      if (!forExport && window.handoutDesktop) addInsertAfterButton(frame, scene);
      if (forExport) {
        item.id = `slide-${index + 1}`;
        for (const target of linkTargets.filter(target => target.slideIndex === index && target.id !== item.id)) {
          const anchor = item.querySelector(`[data-source-start="${target.sourceStart}"]`);
          if (anchor) anchor.id = target.id;
        }
      } else if (!window.handoutDesktop) item.addEventListener('contextmenu', event => {
        if (!event.target.closest('img,.video-player')) slideMenu(index, event);
      });
      if (!forExport) frame.onclick = event => {
        // Mapped elements use the same source selection/reveal handler as handouts.
        if (event.target.closest('[data-source-start][data-source-end]')) return;
        event.stopPropagation(); jump(index, false);
      };
      if (scene.warnings.length) { const warning = document.createElement('p'); warning.className = 'slide-warning'; warning.textContent = scene.warnings.join(' '); item.append(warning); }
      if (!forExport && scene.overflow) overflowActions(item, index);
      if (!forExport && slide.notes) { const notes = document.createElement('details'); notes.className = 'slide-notes'; const label = document.createElement('summary'); label.textContent = 'Presenter notes'; const body = document.createElement('pre'); body.textContent = slide.notes; mapSource(body, slide.noteSource); notes.append(label, body); item.append(notes); }
      return item;
    }
    function addInsertAfterButton(frame, scene) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'slide-element-insert';
      button.textContent = '+';
      button.hidden = true;
      button.setAttribute('aria-label', 'Insert after this element');
      button.setAttribute('aria-haspopup', 'dialog');
      button.title = 'Insert after this element';
      frame.append(button);
      let target, hideTimer;
      function hideSoon() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          if (!button.matches(':hover, :focus-visible')) button.hidden = true;
        }, 150);
      }
      frame.addEventListener('pointerover', event => {
        if (event.target === button) { clearTimeout(hideTimer); return; }
        const element = event.target.closest('[data-slide-insert-after]');
        if (!element) { hideSoon(); return; }
        clearTimeout(hideTimer);
        target = element;
        const { x, y, w, h } = scene.elements[Number(element.dataset.slideElement)];
        button.style.setProperty('--insert-x', `${(x + w) / scene.width * 100}%`);
        button.style.setProperty('--insert-y', `${(y + h / 2) / scene.height * 100}%`);
        button.hidden = false;
      });
      frame.addEventListener('pointerleave', hideSoon);
      button.addEventListener('blur', hideSoon);
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (target?.isConnected) options.openInsertAfter(event, target);
      });
    }
    function overflowActions(item, index) {
      if (item.querySelector('.slide-overflow-actions')) return;
      const actions = document.createElement('div'); actions.className = 'slide-overflow-actions';
      for (const [action, label] of [['fit', 'Shrink text to fit'], ['columns', 'Create columns']]) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
        button.disabled = !(action==='columns' ? columnsEdit(index) : model.overflowEdit(source.value, index, action));
        if (button.disabled) button.title = action === 'fit' ? 'Automatic text fitting is already enabled, or a block needs fixing.' : scenes[index].elements.some(element => element.background || element.positioned) ? 'This slide uses a background or manually positioned text. Edit its blocks or use text fitting.' : 'Needs at least two paragraphs or list items, with no existing columns or incomplete blocks.';
        button.onclick = event => {
          event.stopPropagation();
          const edit = action==='columns' ? columnsEdit(index) : model.overflowEdit(source.value,index,action); if (!edit) return;
          source.setSelectionRange(edit.start, edit.end); options.edit(edit.text, 0);
        };
        actions.append(button);
      }
      item.append(actions);
    }
    function checkOverflow(parent) {
      for (const item of parent.querySelectorAll('.slide-card')) if ([...item.querySelectorAll('.slide-text')].some(node => node.scrollHeight > node.clientHeight + 4)) {
        item.classList.add('slide-overflow');
        if (!item.querySelector('.slide-warning')) { const note = document.createElement('p'); note.className = 'slide-warning'; note.textContent = 'Text may overflow its box. Shorten it or use another slide.'; item.append(note); }
        if (parent === preview) overflowActions(item, Number(item.dataset.slideIndex));
      }
    }
    function showCurrent(index) {
      selected = index; window.HandoutVideo.stop(preview); preview.replaceChildren(card(index));
      counter.textContent = `${index + 1} / ${scenes.length}`; previous.disabled = index === 0; next.disabled = index === scenes.length - 1;
      const thumbnails = outline.querySelectorAll('button[data-slide-index]');
      thumbnails.forEach((button, n) => button.setAttribute('aria-current', n === index ? 'true' : 'false'));
      const current = thumbnails[index];
      current.scrollIntoView({block:'nearest',inline:'nearest'});
      current.nextElementSibling.scrollIntoView({block:'nearest',inline:'nearest'});
      refreshInspector();
      previewPanel.scrollTop = 0;
      requestAnimationFrame(() => { fit(); checkOverflow(preview); });
    }
    function fit() {
      if (!mode || window.matchMedia('print').matches) return;
      const frame = preview.querySelector('.slide-frame');
      if (frame) {
        const node = frame.firstElementChild, width = parseFloat(node.style.width), height = parseFloat(node.style.height);
        const controlsHeight = [...previewPanel.children].filter(node => node !== preview && node !== templateMenu && !node.hidden).reduce((sum, node) => sum + node.getBoundingClientRect().height, 0);
        const scale = Math.min(1, Math.max(150, preview.clientWidth - 48) / width, Math.max(160, previewPanel.clientHeight - controlsHeight - 110) / height);
        frame.style.width = `${width * scale}px`; frame.style.height = `${height * scale}px`; node.style.transform = `scale(${scale})`; node.style.setProperty('--slide-control-scale', 1 / scale);
        node.querySelectorAll('.slide-positioned-host').forEach(host=>host.querySelector('.slide-text-tools')?.classList.toggle('inside',host.getBoundingClientRect().top-node.getBoundingClientRect().top<32));
      }
    }
    function fitStage() {
      if (!stage || !presentation) return;
      const node = stage.firstElementChild;
      const { clientWidth, clientHeight } = stage;
      if (!node || !clientWidth || !clientHeight) return;
      const scale = Math.min(clientWidth / parseFloat(node.style.width), clientHeight / parseFloat(node.style.height));
      node.style.transform = `scale(${scale})`;
    }
    function stopPresentation() { if (presentation) presentation.close(); }
    function present() {
      if (!mode || presentation || finishingPresentation) return;
      closeTemplates();
      options.beginPresentation?.();
      if (source.value !== lastText) options.refresh();
      if (!mode) return;
      window.HandoutVideo.stop(preview);
      presentationIndex = selected;
      let readyToDraw = false, enteredFullscreen = false;
      const dialog = document.createElement('dialog');
      presentation = dialog; dialog.className = 'slide-presentation'; dialog.setAttribute('aria-label', 'Slideshow presentation'); dialog.setAttribute('aria-description', 'Use arrow keys or click to change slides. Escape returns to editing.'); dialog.tabIndex = -1;
      stage = document.createElement('div'); stage.className = 'slide-stage';
      function draw() {
        window.HandoutVideo.stop(stage);
        stage.replaceChildren(canvas(scenes[presentationIndex]));
        presentation.dataset.slideIndex = presentationIndex;
        fitStage();
      }
      function advance(delta) { presentationIndex = Math.max(0, Math.min(scenes.length - 1, presentationIndex + delta)); draw(); }
      presentation.append(stage); document.body.append(presentation); presentation.showModal();
      // Native fullscreen can change the stage size after the first draw.
      const stageResize = new ResizeObserver(fitStage);
      stageResize.observe(stage);
      presentation.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); stopPresentation(); return; }
        if (!readyToDraw) { event.preventDefault(); return; }
        if (event.target.closest('.video-player')) return;
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); advance(1); }
        else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); advance(-1); }
        else if (event.key === 'Home') { event.preventDefault(); presentationIndex = 0; draw(); }
        else if (event.key === 'End') { event.preventDefault(); presentationIndex = scenes.length - 1; draw(); }
      });
      presentation.addEventListener('click', event => {
        if (!readyToDraw) return;
        if (event.target.closest('.video-player')) { window.HandoutVideo.activate(event); return; }
        const link = event.target.closest('a[href]');
        if (!link) { advance(event.shiftKey ? -1 : 1); return; }
        const href = link.getAttribute('href');
        if (href.startsWith('#')) {
          event.preventDefault();
          const target = window.HandoutLinks.resolve(href, linkTargets);
          if (target) { presentationIndex = target.slideIndex; draw(); }
          return;
        }
        const direct = link.matches('.video-watch-link, .thinking-map-link');
        if (direct && !window.handoutDesktop?.openWebLink) return;
        event.preventDefault();
        if (direct || event.ctrlKey || event.metaKey) window.handoutDesktop?.openWebLink?.(typeof link.href === 'string' ? link.href : href);
      });
      presentation.addEventListener('contextmenu', event => { if(event.target.closest('.video-player'))return;event.preventDefault(); if (readyToDraw) advance(-1); });
      const onFullscreen = () => { if (enteredFullscreen && !document.fullscreenElement) stopPresentation(); else fitStage(); };
      document.addEventListener('fullscreenchange', onFullscreen);
      const nativeTask = window.handoutDesktop?.setPresentation ? window.handoutDesktop.setPresentation(true) : null;
      const browserTask = !nativeTask && !document.fullscreenElement
        ? document.documentElement.requestFullscreen?.().then(() => { enteredFullscreen = true; })
        : null;
      presentation.addEventListener('close', () => {
        stageResize.disconnect();
        document.removeEventListener('fullscreenchange', onFullscreen); presentation = null; stage = null;
        const cleanup = nativeTask ? nativeTask.catch(() => {}).then(() => window.handoutDesktop.setPresentation(false))
          : browserTask?.then(() => { if (enteredFullscreen && document.fullscreenElement) return document.exitFullscreen(); });
        if (cleanup) {
          finishingPresentation = true;
          cleanup.catch(() => {}).finally(() => { finishingPresentation = false; });
        }
        window.HandoutVideo.stop(dialog); dialog.remove(); if (mode && !suppressPresentationJump) jump(Math.min(presentationIndex, deck.slides.length - 1)); suppressPresentationJump = false;
      }, { once: true });
      // Let the renderer receive the fullscreen viewport before painting any slide content.
      const start = () => requestAnimationFrame(() => requestAnimationFrame(() => {
        if (presentation !== dialog || !dialog.open) return;
        readyToDraw = true;
        draw();
      }));
      dialog.focus();
      if (nativeTask) nativeTask.then(start, () => { if (presentation === dialog) stopPresentation(); });
      else if (browserTask) browserTask.then(start, start);
      else start();
    }
    function render(text, resolveImage) {
      if (presentation && text !== lastText) { suppressPresentationJump = true; stopPresentation(); }
      lastText = text;
      const parsed = model.parse(text); mode = parsed.enabled;
      document.body.classList.toggle('slides-document', mode); navigation.hidden = !mode; outline.hidden = !mode; summary.hidden = true;
      if (mode) { preview.tabIndex = 0; preview.setAttribute('aria-label', 'Slide preview. Use Tab to select elements, Escape then Tab to leave, or arrow keys to change slides.'); }
      else if (window.handoutDesktop) { preview.tabIndex = 0; preview.setAttribute('aria-label', 'Handout preview'); }
      else { preview.removeAttribute('tabindex'); preview.removeAttribute('aria-label'); }
      if (!mode) { closeTemplates();stopDrag();inspector.hidden=true;selectedElement=null;if (presentation) stopPresentation(); return false; }
      deck = parsed; imageResolver = resolveImage; imageDimensions=new Map();
      linkTargets = window.HandoutLinks.targets(text, deck);
      const loading=[];
      const collect=blocks=>{for(const block of blocks){
        if(block.type==='image' && !block.qrSvg){
          const url=resolveImage(block.src);if(url){
            if(!dimensionCache.has(url)){
              const entry={value:null};const image=new Image();image.src=url;
              entry.promise=image.decode().then(()=>entry.value={width:image.naturalWidth,height:image.naturalHeight}).catch(()=>null);dimensionCache.set(url,entry);
            }
            const entry=dimensionCache.get(url);if(entry.value)imageDimensions.set(block.src,entry.value);else loading.push(entry.promise.then(value=>({src:block.src,value})));
          }
        }
        if(block.blocks)collect(block.blocks);if(block.columns)block.columns.forEach(collect);if(block.items)block.items.forEach(item=>collect(item.blocks));
      }};deck.slides.forEach(slide=>collect(slide.blocks));
      scenes = deck.slides.map((_, index) => model.scene(deck, index,imageDimensions));
      imageReady = Promise.all(loading).then(results => {
        if (deck !== parsed) return;
        const loaded = results.filter(result => result?.value);
        if (!loaded.length) return;
        for (const { src, value } of loaded) imageDimensions.set(src, value);
        scenes = deck.slides.map((_, index) => model.scene(deck, index, imageDimensions));
        refreshThumbnails();
        const updatePreview = () => {
          if (deck !== parsed) return;
          const focused = preview.contains(document.activeElement);
          showCurrent(selected);
          if (focused) preview.focus({ preventScroll: true });
        };
        (options.afterPreviewDraft || (update => update()))(updatePreview);
      });
      imageReady.then(() => { if (presentation?.open && stage.firstElementChild && deck === parsed) { window.HandoutVideo.stop(stage); stage.replaceChildren(canvas(scenes[presentationIndex])); fitStage(); } });
      buildOutline();
      if (deck.warnings.length) { summary.hidden = false; summary.textContent = deck.warnings.join(' '); }
      let style = document.querySelector('#dynamic-page-size'); if (!style) { style = document.createElement('style'); style.id = 'dynamic-page-size'; document.head.append(style); }
      style.textContent = `@page { size: ${scenes[0].width}in 7.5in; margin: 0; }`;
      showCurrent(cursorSlide()); syncSelection(); return true;
    }
    function syncSelection(event) { if(event && document.activeElement!==source)return; if (mode && deck) {
      const index = cursorSlide(); if (index !== selected) showCurrent(index);
      const line=source.value.slice(0,source.selectionStart).split('\n').length-1;
      const target=scenes[selected].elements.find(element=>!element.footer && line >= (element.background?element.blockStart:element.sourceStart) && line < (element.background?element.blockEnd:element.sourceEnd)) || scenes[selected].elements.find(element=>element.listLayout && line>=element.listLayout.sourceStart && line<element.listLayout.sourceEnd || element.flowAlignment && line>=element.flowAlignment.sourceStart && line<element.flowAlignment.sourceEnd);
      const footer=deck.slides[selected].footer;
      if(footer && line>=footer.sourceStart && line<footer.sourceEnd)showInspector(footer);else if(target)showInspector(target);else{selectedElement=null;inspector.hidden=true;}
    } }
    source.addEventListener('select', syncSelection); source.addEventListener('keyup', syncSelection); source.addEventListener('pointerup', syncSelection);
    window.addEventListener('keydown',event=>{if(mode && event.key==='F5'){event.preventDefault();present();}});
    new ResizeObserver(fit).observe(previewPanel); window.addEventListener('resize', fit);
    async function ready(parent = preview) { await document.fonts.ready; await Promise.all([...parent.querySelectorAll('img')].map(image => image.decode().catch(() => {}))); }
    function allowExport(parent = preview) {
      checkOverflow(parent);
      const warned = deck.warnings.length || scenes.some(scene => scene.warnings.length) || parent.querySelector('.slide-warning') || [...parent.querySelectorAll('img')].some(image => !image.complete || !image.naturalWidth);
      return !warned || window.confirm('Some slides have overflow or image warnings. Review the deck before sharing. Export anyway?');
    }
    let exporting = false;
    async function withAllSlides(action) {
      if (exporting) return;
      exporting = true; const printDeck = document.createElement('div'); printDeck.className = 'slide-print-deck'; printDeck.setAttribute('aria-hidden', 'true');
      const exportingDeck=deck;
      try { await imageReady;if(deck!==exportingDeck)return;scenes.forEach((_, index) => printDeck.append(card(index, true))); document.body.append(printDeck);await ready(printDeck); if (allowExport(printDeck)) return await action(); }
      finally { printDeck.remove(); exporting = false; }
    }
    return { render, fit, present, prepareInsertion, insertionOffset, insertContent, insertSnippet, ready, allowExport, withAllSlides, jump, selectElement, get deck() { return deck; }, get selected() { return selected; }, leaveDocument: () => { closeSlideMenu();stopDrag();selectedElement=null;inspector.hidden=true;if (presentation) { suppressPresentationJump = true; stopPresentation(); } }, stopPresentation };
  }
  window.SlideStudio = { mount };
})();
