(function () {
  'use strict';
  const mappedSelector = '[data-source-start][data-source-end]';
  const headingSelector = 'h1,h2,h3,h4,h5,h6';
  const textSelector = headingSelector + ',p,li,.question-prompt,[data-preview-text]';
  const markdown = window.markdownit({ html: false });
  const selectionMarkdown = window.markdownit({ html: true });
  selectionMarkdown.inline.ruler2.disable('fragments_join');
  const cleanText = value => value.replace(/\s+/g, ' ').trim();
  const renderedWhitespace = value => value.replace(/[ \t\r\n]+/g, ' ');
  const listPrefix = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+|$)/;

  function locate(node, source, { includeChildren = false, deletion = false } = {}) {
    const lines = source.split('\n');
    const first = Number((deletion && node.dataset.previewDeleteStart) || node.dataset.sourceStart);
    let endLine = Math.min(Number((deletion && node.dataset.previewDeleteEnd) || node.dataset.sourceEnd), lines.length);
    if (!Number.isInteger(first) || !Number.isInteger(endLine) || first < 0 || endLine <= first) return null;
    if (!includeChildren && node.matches('li')) {
      for (const list of node.querySelectorAll('ul[data-source-start],ol[data-source-start]')) {
        const nested = Number(list.dataset.sourceStart);
        if (nested > first) endLine = Math.min(endLine, nested);
      }
    }
    while (endLine > first + 1 && !lines[endLine - 1].trim()) endLine--;
    const start = lines.slice(0, first).reduce((offset, line) => offset + line.length + 1, 0);
    const raw = lines.slice(first, endLine).join('\n');
    return { first, endLine, start, end: start + raw.length, raw };
  }

  function cellRange(cell, range, plainOnly = true) {
    if (range.endLine !== range.first + 1) return null;
    const html = cell.hasAttribute('data-preview-html-cell');
    let part, empty = '';
    if (html) {
      const cells = [...range.raw.matchAll(/(<(td|th)(?=[\s>])[^>]*>)(.*?)<\/\2\s*>/gi)];
      const match = cells[Number(cell.dataset.previewHtmlCell)];
      if (match && (!plainOnly || !match[3].includes('<')) && !/<(?:table|t[dh])\b/i.test(match[3])) {
        const start = match.index + match[1].length;
        part = { start, end: start + match[3].length };
      }
    } else if (cell.closest('.md-table,.slide-canvas table')) {
      const cells = window.HandoutClipboard.tableCells(range.raw);
      part = cells[cell.cellIndex];
      if (part) {
        const firstWithoutBorder = cell.cellIndex === 0 && !/^\s*\|/.test(range.raw.slice(0, part.start));
        const lastWithoutBorder = cell.cellIndex === cells.length - 1 && !/\|\s*$/.test(range.raw.slice(part.end));
        if (firstWithoutBorder || lastWithoutBorder) empty = '|';
      }
    }
    return part ? { start: range.start + part.start, end: range.start + part.end, raw: range.raw.slice(part.start, part.end), html, empty } : null;
  }

  function textParts(raw, { cell, prompt, list }) {
    if (cell) return { body: raw, prefix: '', suffix: '' };
    if (!prompt && !list) {
      const heading = raw.match(/^([ \t]{0,3}#{1,6}[ \t]+)([^\n]*?)([ \t]+#+[ \t]*)?$/);
      if (heading) return { prefix: heading[1], body: heading[2], suffix: heading[3] || '' };
      const setext = raw.match(/^([^\n]+)(\n[ \t]{0,3}(?:=+|-+)[ \t]*)$/);
      if (setext) return { prefix: '', body: setext[1], suffix: setext[2] };
    }
    const prefix = raw.match(listPrefix)?.[0] || raw.match(/^[ \t]*/)[0];
    return { body: raw.slice(prefix.length), prefix, suffix: '' };
  }

  function textEdit(visual, mapped, range) {
    const cell = visual.matches('td,th');
    if (!cell && (!visual.matches(textSelector) || visual.closest('blockquote,table,pre,.mc-choice'))) return null;
    const editRange = cell ? cellRange(visual, range) : range;
    if (!editRange) return null;
    const { raw } = editRange;
    const prompt = visual.matches('.question-prompt');
    const rendered = prompt ? visual.querySelector('.paragraph') : visual;
    if (!rendered) return null;
    const positionedParagraph = visual.matches('.slide-positioned-text') && mapped !== visual;
    const nodes = positionedParagraph ? [...visual.children].filter(child =>
      child.dataset.sourceStart === mapped.dataset.sourceStart && child.dataset.sourceEnd === mapped.dataset.sourceEnd
    ) : [...rendered.childNodes].filter(node => !node.matches?.('ul,ol,[data-preview-marker]'));
    const fragment = document.createElement('div');
    fragment.append(...nodes.map(node => node.cloneNode(true)));
    if (fragment.querySelector('a,code,img,br,.answer-lines,.inline-answer,.drawing-space,.grade-box')) return null;

    const list = visual.closest('li:not(.mc-choice),[data-preview-list]') && raw.match(listPrefix);
    const { body, prefix, suffix } = textParts(raw, { cell, prompt, list });
    if (!cell && (!list || body.trim()) && /^\s*(?::::|```|~~~|<!--)|^\s*$|(?: {2,}|\\)\n/m.test(body)) return null;
    const tokens = editRange.html ? [{ type: 'text', content: fragment.textContent }]
      : (markdown.parseInline(body.trim(), {})[0]?.children || []).filter(token => token.type !== 'text' || token.content);
    const wrapper = !editRange.html && body.trim().match(/^(\*\*|__|\*|_)([\s\S]+)\1$/)?.[1] || '';
    const wrapped = wrapper && ['strong_open', 'em_open'].includes(tokens[0]?.type) && tokens.at(-1)?.type === tokens[0].type.replace('_open', '_close');
    const textTokens = wrapped ? tokens.slice(1, -1) : tokens;
    if (textTokens.some(token => !['text', 'softbreak'].includes(token.type))) return null;
    const text = textTokens.map(token => token.type === 'softbreak' ? ' ' : token.content).join('').trim();
    if ((!text && !cell && !list) || cleanText(text) !== cleanText(fragment.textContent)) return null;
    const content = nodes.filter(node => node.nodeType === Node.ELEMENT_NODE || node.textContent.trim());
    const soleElement = content.length === 1 && content[0].matches?.('strong,em,span') ? content[0] : null;
    const host = nodes.length === rendered.childNodes.length ? rendered : soleElement;
    return { text, prefix, suffix, wrapper: wrapped ? wrapper : '', host, nodes, range: editRange, list };
  }

  function plainMarkdown(value) {
    return value.replace(/[\\`*_{}\[\]<>~&|]/g, '\\$&')
      .replace(/^(?:[#+-](?=\s|$)|-{2,}|:{3,}|={2,})/, '\\$&')
      .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
      .replace(/(^|\s)(#+)$/, '$1\\$2');
  }

  function visibleCharacters(raw) {
    const tokens = [], characters = [];
    selectionMarkdown.inline.parse(raw, selectionMarkdown, {}, tokens);
    let cursor = 0;
    const add = (text, size = text.length) => {
      for (let i = 0; i < text.length; i++) {
        const start = cursor + Math.floor(i * size / text.length);
        const end = cursor + Math.ceil((i + 1) * size / text.length);
        const value = renderedWhitespace(text[i]);
        if (value === ' ' && characters.at(-1)?.value === ' ') characters.at(-1).end = end;
        else characters.push({ value, start, end });
      }
      cursor += size;
    };
    for (const token of tokens) {
      switch (token.type) {
        case 'softbreak': case 'hardbreak': {
          const whitespace = raw.slice(cursor).match(/^(?:[ \t]*|\\)\n[ \t]*/)?.[0];
          if (!whitespace) return null;
          add(' ', whitespace.length);
          break;
        }
        case 'text': case 'text_special': {
          const literal = token.type === 'text' ? token.content : token.markup;
          if (!raw.startsWith(literal, cursor)) return null;
          add(token.content, literal.length);
          break;
        }
        case 'link_open':
          if (!raw.startsWith(token.markup === 'autolink' ? '<' : '[', cursor)) return null;
          cursor++;
          break;
        case 'link_close': {
          if (token.markup === 'autolink' && raw[cursor] === '>') { cursor++; break; }
          if (!raw.startsWith('](', cursor)) return null;
          const start = cursor + 2 + (raw.slice(cursor + 2).match(/^\s*/)?.[0].length || 0);
          const { parseLinkDestination, parseLinkTitle } = selectionMarkdown.helpers;
          const url = parseLinkDestination(raw, start, raw.length);
          const afterUrl = url.ok ? url.pos : start;
          const afterSpace = afterUrl + raw.slice(afterUrl).match(/^\s*/)[0].length;
          const title = afterSpace > afterUrl ? parseLinkTitle(raw, afterSpace, raw.length) : null;
          cursor = title?.ok ? title.pos + raw.slice(title.pos).match(/^\s*/)[0].length : afterSpace;
          if (raw[cursor++] !== ')') return null;
          break;
        }
        case 'code_inline': {
          if (!raw.startsWith(token.markup, cursor)) return null;
          cursor += token.markup.length;
          const closing = raw.indexOf(token.markup, cursor);
          const body = raw.slice(cursor, closing).replace(/\n/g, ' ');
          const offset = body.indexOf(token.content);
          if (closing < 0 || offset < 0) return null;
          cursor += offset;
          add(raw.slice(cursor, cursor + token.content.length));
          cursor = closing + token.markup.length;
          break;
        }
        case 'image': {
          const image = window.HandoutMediaSizing.imageRanges(raw.slice(cursor))[0];
          if (image?.start !== 0) return null;
          cursor += image.end;
          break;
        }
        default: {
          const literal = token.type === 'html_inline' ? token.content : token.markup;
          if (!literal || !raw.startsWith(literal, cursor)) return null;
          cursor += literal.length;
        }
      }
    }
    if (cursor !== raw.length) return null;
    if (characters[0]?.value === ' ') characters.shift();
    if (characters.at(-1)?.value === ' ') characters.pop();
    return { characters, text: characters.map(({ value }) => value).join('') };
  }

  function textOffsets(content, selected) {
    const before = content.cloneRange(), through = content.cloneRange();
    before.setEnd(selected.startContainer, selected.startOffset);
    through.setEnd(selected.endContainer, selected.endOffset);
    const whole = renderedWhitespace(content.toString());
    const leading = whole.startsWith(' ') ? 1 : 0;
    return { text: whole.trim(), start: Math.max(0, renderedWhitespace(before.toString()).length - leading),
      end: Math.min(whole.trim().length, renderedWhitespace(through.toString()).length - leading) };
  }

  function textEndpoint(preview, node, offset, source, side) {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const visual = element.closest(textSelector + ',td,th');
    if (!visual || !preview.contains(visual)) return null;
    const mapped = element.closest(mappedSelector);
    const location = mapped && locate(mapped, source);
    const cell = visual.matches('td,th');
    const range = location && (cell ? cellRange(visual, location, false) : location);
    if (!range) return null;
    const root = visual.matches('.question-prompt') ? visual.querySelector('.paragraph') : visual;
    if (!root?.contains(node)) return null;
    const content = document.createRange(), selected = document.createRange();
    content.selectNodeContents(root);
    const sublist = root.querySelector(':scope > :is(ul, ol)');
    if (sublist) content.setEndBefore(sublist);
    selected.setStart(node, offset); selected.collapse(true);
    const { text, start } = textOffsets(content, selected);
    const list = visual.closest('li,[data-preview-list]');
    const { body, prefix } = textParts(range.raw, { cell, prompt: root !== visual, list });
    const projected = visibleCharacters(body);
    if (projected?.text !== text || !projected.characters.length) return null;
    const character = side === 'start' ? projected.characters[start]?.start ?? projected.characters.at(-1).end
      : projected.characters[start - 1]?.end ?? projected.characters[0].start;
    return { offset: range.start + prefix.length + character, root };
  }

  function cellsInDirection(cell, key, backwards) {
    const table = cell.closest('table');
    const cells = [...table.rows].flatMap(row => [...row.cells]);
    if (key === 'Tab') {
      const index = cells.indexOf(cell);
      return backwards ? cells.slice(0, index).reverse() : cells.slice(index + 1);
    }

    const direction = key === 'Enter' ? (backwards ? 'ArrowUp' : 'ArrowDown') : key;
    const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight';
    const forward = direction === 'ArrowRight' || direction === 'ArrowDown';
    const [near, far] = horizontal ? ['left', 'right'] : ['top', 'bottom'];
    const [crossNear, crossFar] = horizontal ? ['top', 'bottom'] : ['left', 'right'];
    const origin = cell.getBoundingClientRect();
    const center = (origin[crossNear] + origin[crossFar]) / 2;
    return cells.filter(candidate => candidate !== cell).map(candidate => {
      const rect = candidate.getBoundingClientRect();
      const distance = forward ? rect[near] - origin[far] : origin[near] - rect[far];
      return { candidate, distance, aligned: center >= rect[crossNear] && center <= rect[crossFar] };
    }).filter(({ distance, aligned }) => aligned && distance >= -1)
      .sort((a, b) => a.distance - b.distance).map(({ candidate }) => candidate);
  }

  function atCaretEdge(field, key) {
    const selected = window.getSelection();
    if (!selected.rangeCount || !field.contains(selected.anchorNode) || !field.contains(selected.focusNode)) return false;
    const content = document.createRange();
    content.selectNodeContents(field);
    if (!selected.isCollapsed) return selected.toString() === content.toString();
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (key === 'ArrowLeft') content.setEnd(selected.focusNode, selected.focusOffset);
      else content.setStart(selected.focusNode, selected.focusOffset);
      return !content.toString();
    }
    const caret = selected.getRangeAt(0).getBoundingClientRect();
    if (!caret.height) return true;
    const middle = (caret.top + caret.bottom) / 2;
    return ![...content.getClientRects()].some(rect => rect.width && (key === 'ArrowUp' ? rect.bottom < middle : rect.top > middle));
  }

  function removeLines(source, range, text = '') {
    return {
      start: range.start,
      end: range.end + (source[range.end] === '\n' ? 1 : 0),
      text: text && source[range.end] === '\n' ? text + '\n' : text
    };
  }

  function removeHtmlBlock(node, source, range) {
    const tag = node.localName;
    const start = range.start + Number(node.dataset.previewHtmlColumn);
    const endLine = Number(node.dataset.previewHtmlEnd);
    const rest = source.slice(range.start).split('\n', endLine - range.first).join('\n').slice(start - range.start);
    const opening = new RegExp(`^<${tag}(?=[\\s>])`, 'i');
    if (!opening.test(rest)) return null;
    let depth = 0;
    for (const token of rest.matchAll(new RegExp(`</?${tag}(?=[\\s>])[^>]*>`, 'gi'))) {
      depth += token[0].startsWith('</') ? -1 : 1;
      if (!depth) {
        const end = start + token.index + token[0].length;
        return !source.slice(range.start, start).trim() && (source[end] === '\n' || end === source.length)
          ? removeLines(source, { start: range.start, end })
          : { start, end, text: '' };
      }
    }
    return null;
  }

  function removeImage(visual, mapped, source, range) {
    const images = window.HandoutMediaSizing.imageRanges(range.raw);
    let match;
    if (visual.hasAttribute('data-preview-image-occurrence')) {
      match = images[Number(visual.dataset.previewImageOccurrence)];
    } else if (visual.hasAttribute('data-image-path')) {
      const samePath = images.filter(image => image.path === visual.dataset.imagePath);
      const rendered = [...mapped.querySelectorAll('img[data-image-path]')].filter(image => image.dataset.imagePath === visual.dataset.imagePath);
      match = samePath.length === 1 ? samePath[0] : samePath[rendered.indexOf(visual)];
    }
    if (!match) {
      const html = [...range.raw.matchAll(/<img(?=[\s>])[^>\n]*>/gi)];
      if (html.length !== 1) return null;
      match = { start: html[0].index, end: html[0].index + html[0][0].length };
    }
    const leftover = range.raw.slice(0, match.start) + range.raw.slice(match.end);
    return leftover.trim() ? { start: range.start + match.start, end: range.start + match.end, text: '' }
      : removeLines(source, range);
  }

  function deleteSelection(source, { visual, mapped }) {
    if (visual.closest('[data-preview-delete-disabled]')) return null;
    const positioned = visual.closest('.slide-positioned-text');
    const question = visual.matches('.question-prompt') ? visual.closest('.question') : null;
    const owner = positioned || question || visual.closest('[data-preview-delete-start]') || mapped;
    const range = locate(owner, source, { deletion: true });
    if (!range) return null;
    if (visual.matches('td,th')) {
      const cell = cellRange(visual, range, false);
      return cell ? { start: cell.start, end: cell.end, text: cell.empty } : null;
    }
    if (visual.matches('tr') && [...visual.cells].some(cell => cell.matches('th'))) return null;
    if (range.raw.trimStart().startsWith(':::')) {
      return /\n[ \t]*:::[ \t]*$/.test(range.raw) ? removeLines(source, range) : null;
    }
    if (visual.matches('img:not(.slide-qr)')) return removeImage(visual, mapped, source, range);
    if (mapped.hasAttribute('data-preview-html-column')) return removeHtmlBlock(mapped, source, range);
    if (visual.matches('.slide-text[data-preview-text]') && owner === mapped) {
      const sameRange = `[data-source-start="${mapped.dataset.sourceStart}"][data-source-end="${mapped.dataset.sourceEnd}"]`;
      const imageCount = visual.closest('.slide-canvas').querySelectorAll(`[data-preview-image-occurrence]${sameRange}`).length;
      if (imageCount) {
        const images = window.HandoutMediaSizing.imageRanges(range.raw);
        return images.length === imageCount ? removeLines(source, range, images.map(({ start, end }) => range.raw.slice(start, end)).join('\n\n')) : null;
      }
    }
    if (visual.matches('li')) {
      const whole = locate(owner, source, { includeChildren: true });
      if (whole && whole.end > range.end) {
        // Keep nested items when deleting the parent label.
        const nested = source.slice(range.end + 1, whole.end);
        const parentIndent = range.raw.match(/^[ \t]*/)[0];
        const childIndent = nested.match(/^(?:[ \t]*\n)*([ \t]*)(?=(?:[-+*]|\d+[.)])[ \t])/)?.[1] ?? '';
        if (childIndent.startsWith(parentIndent) && childIndent.length > parentIndent.length) {
          const promoted = nested.split('\n').map(line => line.startsWith(childIndent)
            ? parentIndent + line.slice(childIndent.length) : line).join('\n');
          return removeLines(source, whole, promoted);
        }
      }
    }
    return removeLines(source, range);
  }

  function keepSlideAfterDelete(source, change) {
    if (!window.HandoutSlides.metadata(source).enabled) return change;
    const slides = window.HandoutSlides.parse(source).slides;
    const lines = source.split('\n');
    const start = lines.slice(0, slides[0].startLine).reduce((offset, line) => offset + line.length + 1, 0);
    const updated = source.slice(0, change.start) + change.text + source.slice(change.end);
    if (slides.length > 1 && slides[0].markerLine < 0 && window.HandoutSlides.parse(updated).slides.length < slides.length) {
      return { start, end: change.end, text: '---\n' + source.slice(start, change.start) + change.text };
    }
    // Keep the caret on the current slide when its following separator shifts up.
    if (source[change.start - 1] === '\n' && /^---[ \t]*(?:\n|$)/.test(source.slice(change.end))) {
      return { ...change, start: change.start - 1, text: '\n' + change.text };
    }
    return change;
  }

  function mount({ source, preview, panel, edit, refresh, status, insertLink, revealText, selectSlideElement }) {
    let selection, draft, renderedSource, deferredRender, printDraft, openingClick, blankDrag, beganInDraft, awaitingRedraw;
    let textSelection;
    const focusPreview = () => preview.focus({ preventScroll: true });
    const isCurrent = () => selection && !source.disabled && source.value === selection.version;
    function highlightText(start, end, label, canLink) {
      if (textSelection?.start === start && textSelection.end === end && textSelection.version === source.value &&
          source.selectionStart === start && source.selectionEnd === end) return;
      textSelection = { start, end, label, canLink, version: source.value };
      revealText(start, end);
    }
    function syncTextSelection() {
      if (source.disabled || document.activeElement === source || source.value !== renderedSource) return false;
      const selected = window.getSelection();
      if (!selected.rangeCount || selected.isCollapsed || !preview.contains(selected.anchorNode) || !preview.contains(selected.focusNode)) return false;
      const range = selected.getRangeAt(0), label = renderedWhitespace(range.toString()).trim();
      if (!label) return false;
      if (draft && draft.field.contains(range.startContainer) && draft.field.contains(range.endContainer)) {
        const contents = document.createRange(); contents.selectNodeContents(draft.field);
        draft.selectedText = { ...textOffsets(contents, range), label };
        if (draft.selectedText.text !== selection.text.text) return true;
      }
      const start = textEndpoint(preview, range.startContainer, range.startOffset, source.value, 'start');
      const end = textEndpoint(preview, range.endContainer, range.endOffset, source.value, 'end');
      if (!start || !end || end.offset <= start.offset) {
        textSelection = { version: source.value, canLink: false };
        return true;
      }
      const canLink = start.root === end.root && ![range.startContainer, range.endContainer].some(node => (node.parentElement || node).closest('a')) &&
        !range.cloneContents().querySelector('a') && visibleCharacters(source.value.slice(start.offset, end.offset))?.text === label;
      highlightText(start.offset, end.offset, label, canLink);
      return true;
    }
    function endDraft(keepText = false) {
      if (!draft) return;
      blankDrag?.abort();
      blankDrag = null;
      const { field, original, temporary, attributes, listContainer } = draft;
      draft = null;
      listContainer?.classList.remove('preview-list-editing');
      field.classList.remove('preview-editable-text', 'preview-edit-bold', 'preview-edit-italic', 'preview-edit-list-label');
      for (const [name, value] of attributes) {
        if (value === null) field.removeAttribute(name);
        else field.setAttribute(name, value);
      }
      if (temporary) field.replaceWith(...(keepText ? field.childNodes : original));
      else if (!keepText) field.replaceChildren(...original);
      selection.visual.classList.remove('is-preview-editing');
    }
    function clear({ keepText = false } = {}) {
      endDraft(keepText);
      selection?.visual.classList.remove('is-preview-selected');
      selection = null;
      deferredRender = null;
    }
    function bookmark(mapped, visual) {
      const selector = `${mapped.localName}[data-source-start="${CSS.escape(mapped.dataset.sourceStart)}"][data-source-end="${CSS.escape(mapped.dataset.sourceEnd)}"]`;
      const occurrence = [...preview.querySelectorAll(selector)].indexOf(mapped);
      const path = [];
      for (let node = visual; node !== mapped && mapped.contains(node); node = node.parentElement) {
        path.unshift([...node.parentElement.children].indexOf(node));
      }
      return { selector, occurrence, path };
    }
    function select(target, event) {
      if (source.disabled || source.value !== renderedSource) return null;
      textSelection = null;
      const mapped = target.closest(mappedSelector);
      if (!mapped || !preview.contains(mapped)) { clear(); return null; }
      const range = locate(mapped, renderedSource);
      if (!range) return null;
      const visual = target.closest('img,.qr-code,.qr-code-error,td,th,' + textSelector) || mapped;
      if (!preview.contains(visual)) return null;
      clear();
      const click = event?.detail === 1 ? { x: event.clientX, y: event.clientY } : null;
      selection = { visual, mapped, click, version: renderedSource, text: textEdit(visual, mapped, range),
        bookmark: awaitingRedraw ? bookmark(mapped, visual) : null };
      visual.classList.add('is-preview-selected');
      return range;
    }
    function open(caret) {
      if (draft || !isCurrent() || !selection.text || !selection.visual.isConnected) return false;
      const { host, nodes, wrapper } = selection.text;
      const field = host || document.createElement('span');
      if (!host) {
        nodes[0].before(field);
        field.append(...nodes);
      }
      const original = [...field.childNodes].map(node => node.cloneNode(true));
      const attributes = new Map(['contenteditable', 'role', 'aria-label', 'aria-multiline', 'style']
        .map(name => [name, field.getAttribute(name)]));
      const item = selection.text.list ? selection.visual.closest('li') : null;
      let listContainer = item?.parentElement;
      while (listContainer?.parentElement.matches('li')) listContainer = listContainer.parentElement.parentElement;
      draft = { field, original, temporary: !host, attributes, listContainer };
      listContainer?.classList.add('preview-list-editing');
      const whiteSpace = getComputedStyle(field).whiteSpace;
      field.style.whiteSpace = whiteSpace;
      if (whiteSpace === 'normal' || whiteSpace === 'nowrap') {
        const textNodes = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
        while (textNodes.nextNode()) textNodes.currentNode.data = textNodes.currentNode.data.replace(/[ \t\r\n]+/g, ' ');
      }
      field.contentEditable = 'plaintext-only';
      field.setAttribute('role', 'textbox');
      field.setAttribute('aria-label', 'Element text');
      field.setAttribute('aria-multiline', 'false');
      field.classList.add('preview-editable-text');
      if (!host && selection.visual.matches('li')) field.classList.add('preview-edit-list-label');
      if (wrapper) field.classList.add(wrapper.length === 2 ? 'preview-edit-bold' : 'preview-edit-italic');
      selection.visual.classList.add('is-preview-editing');
      field.focus({ preventScroll: true });
      const selected = window.getSelection();
      selected.selectAllChildren(field);
      if (caret === 'start') selected.collapseToStart();
      else if (caret === 'end') selected.collapseToEnd();
      else if (caret) {
        const point = document.caretRangeFromPoint(caret.clientX, caret.clientY);
        if (point && field.contains(point.startContainer)) selected.collapse(point.startContainer, point.startOffset);
        else selected.collapseToEnd();
      }
      return true;
    }
    function cancel({ keepFocus = false } = {}) {
      if (!draft) return;
      const pending = deferredRender;
      deferredRender = null;
      endDraft();
      if (!selection?.visual.isConnected) clear();
      if (keepFocus) {
        if (pending) requestAnimationFrame(pending);
      } else {
        pending?.();
        focusPreview();
      }
    }
    function apply({ clickAway = false } = {}) {
      if (!draft || !isCurrent()) { clear(); return false; }
      syncTextSelection();
      const { field, selectedText } = draft;
      const value = field.innerText.replace(/[ \t]*\r?\n[ \t]*/g, ' ').trim();
      const { text, prefix, suffix, wrapper, range } = selection.text;
      if (value === text) { cancel({ keepFocus: clickAway }); return true; }
      const escaped = range.html ? value.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]) : plainMarkdown(value);
      const block = value ? wrapper + escaped + wrapper : range.empty || '';
      const { start, end } = range;
      const markup = prefix + block + (value || !suffix.startsWith('\n') ? suffix : '');
      const previous = source.value;
      clear({ keepText: clickAway });
      edit(markup, prefix.length + block.length, { start, end }, { focus: !clickAway });
      if (clickAway) {
        // Keep the clicked control in the DOM until its click has been handled.
        // The input event queues a render, so keep the old ranges usable until then.
        const first = previous.slice(0, start).split('\n').length - 1;
        const last = first + previous.slice(start, end).split('\n').length - 1;
        const shift = markup.split('\n').length - (last - first + 1);
        if (shift) for (const node of preview.querySelectorAll(mappedSelector)) {
          const startLine = Number(node.dataset.sourceStart), endLine = Number(node.dataset.sourceEnd);
          const insertAfter = Number(node.dataset.slideInsertAfter);
          if (insertAfter > last) node.dataset.slideInsertAfter = insertAfter + shift;
          else if (insertAfter > first) node.dataset.slideInsertAfter = first + 1;
          if (startLine > last) node.dataset.sourceStart = startLine + shift;
          else if (startLine > first) node.dataset.sourceStart = first;
          if (endLine > last) node.dataset.sourceEnd = endLine + shift;
          else if (endLine > first) node.dataset.sourceEnd = first + 1;
        }
        renderedSource = source.value;
        awaitingRedraw = true;
      } else {
        refresh();
        focusPreview();
      }
      if (selectedText?.text === value) {
        const projected = visibleCharacters(block);
        const first = projected?.characters[selectedText.start], last = projected?.characters[selectedText.end - 1];
        if (first && last) highlightText(start + prefix.length + first.start, start + prefix.length + last.end, selectedText.label, true);
      }
      status.textContent = 'Preview text updated';
      return true;
    }
    function selectFromBlank(event) {
      if (event.button !== 0 || !selection.visual.contains(event.target)) return;
      const { field } = draft;
      const content = document.createRange();
      content.selectNodeContents(field);
      const line = [...content.getClientRects()].filter(rect => rect.width && rect.top <= event.clientY && rect.bottom >= event.clientY);
      if (!line.length) return;
      const right = Math.max(...line.map(rect => rect.right));
      if (event.clientX <= right) return;

      const offset = document.caretRangeFromPoint(right - 0.5, event.clientY);
      if (!offset || !field.contains(offset.startContainer)) return;
      event.preventDefault();
      field.focus({ preventScroll: true });
      const selected = window.getSelection();
      const anchor = offset.startContainer, start = offset.startOffset;
      selected.collapse(anchor, start);
      const drag = new AbortController();
      blankDrag?.abort();
      blankDrag = drag;
      window.addEventListener('mousemove', move => {
        const box = field.getBoundingClientRect();
        const x = Math.max(box.left + 0.5, Math.min(move.clientX, box.right - 0.5));
        const y = Math.max(box.top + 0.5, Math.min(move.clientY, box.bottom - 0.5));
        const caret = document.caretRangeFromPoint(x, y);
        if (caret && field.contains(caret.startContainer)) {
          selected.setBaseAndExtent(anchor, start, caret.startContainer, caret.startOffset);
        }
      }, { signal: drag.signal });
      window.addEventListener('mouseup', () => {
        drag.abort();
        blankDrag = null;
      }, { once: true, signal: drag.signal });
    }
    panel.addEventListener('mousedown', event => {
      if (draft) {
        if (!switchListItem(event)) selectFromBlank(event);
        return;
      }
      const click = selection?.click;
      // Element settings can move the canvas after the first click. Use the
      // browser's click count and the original pointer position for the second.
      if (event.button !== 0 || event.detail !== 2 || !click ||
          Math.abs(event.clientX - click.x) > 4 || Math.abs(event.clientY - click.y) > 4) return;
      if (open(selection.text?.list ? event : undefined)) {
        openingClick = { x: event.clientX, y: event.clientY };
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    preview.addEventListener('dblclick', event => {
      if (!selection?.visual.contains(event.target) || event.target.closest('a,button')) return;
      if (open(selection.text?.list ? event : undefined)) event.preventDefault();
    });
    function navigateCell(event) {
      const cell = selection.visual;
      const { key, shiftKey } = event;
      if (!cell.matches('td,th') || event.ctrlKey || event.metaKey || event.altKey) return false;
      const arrow = /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/.test(key);
      if (arrow ? shiftKey || !atCaretEdge(draft.field, key) : key !== 'Enter' && key !== 'Tab') return false;
      const next = cellsInDirection(cell, key, shiftKey).find(candidate => {
        const mapped = candidate.closest(mappedSelector);
        const range = mapped && locate(mapped, source.value);
        return range && textEdit(candidate, mapped, range);
      });
      if (!next && arrow) return false;
      event.preventDefault();
      if (!next) { apply(); return true; }

      if (apply({ clickAway: true })) {
        const range = select(next);
        if (range) {
          source.dispatchEvent(new CustomEvent('editor:reveal-lines', {
            detail: { startLine: range.first, endLine: range.endLine }
          }));
          next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          open();
        }
      }
      return true;
    }
    const listLabel = item => item.querySelector(':scope > p') || item;
    function itemsInList(item) {
      const { listContainer } = draft;
      return listContainer ? [...listContainer.querySelectorAll('li[data-source-start]')]
        : [...preview.querySelectorAll(`[data-preview-list="${item.dataset.previewList}"]`)];
    }
    function isEditableListItem(item) {
      const label = listLabel(item);
      const mapped = label.closest(mappedSelector);
      const range = mapped && locate(mapped, source.value);
      return range && textEdit(label, mapped, range)?.list;
    }
    function switchListItem(event) {
      if (!selection.text.list || event.button !== 0 || event.target.closest('a,button')) return false;
      const item = selection.visual.closest('li,[data-preview-list]');
      const next = event.target.closest('li,[data-preview-list]');
      if (!next || next === item || !itemsInList(item).includes(next) || !isEditableListItem(next)) return false;
      if (apply({ clickAway: true })) focusListItem(next, event);
      return true;
    }
    function editNextListItem(line, caret = 'start') {
      const target = preview.querySelector(`li[data-source-start="${line}"], [data-preview-list][data-source-start="${line}"]`);
      if (target && focusListItem(target, caret)) draft.field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function focusListItem(item, caret) {
      const range = select(listLabel(item));
      if (!range) return false;
      source.dispatchEvent(new CustomEvent('editor:reveal-lines', {
        detail: { startLine: range.first, endLine: range.endLine }
      }));
      selectSlideElement(item);
      return open(caret);
    }
    function listKey(event) {
      const { list, range, wrapper } = selection.text;
      if (!list || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
      const { field } = draft;
      if (/^Arrow(?:Up|Down|Left|Right)$/.test(event.key)) {
        if (!window.getSelection().isCollapsed || !atCaretEdge(field, event.key)) return false;
        const previous = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
        const item = selection.visual.closest('li,[data-preview-list]');
        const items = itemsInList(item);
        const next = items[items.indexOf(item) + (previous ? -1 : 1)];
        if (!next || !isEditableListItem(next)) return false;
        event.preventDefault();
        const line = Number(next.dataset.sourceStart), previousLines = source.value.split('\n').length;
        if (apply()) {
          const shift = line > range.first ? source.value.split('\n').length - previousLines : 0;
          editNextListItem(line + shift, previous ? 'end' : 'start');
        }
        return true;
      }
      if (event.key !== 'Enter') return false;
      event.preventDefault();
      const value = field.innerText.trim();
      const item = markdown.parse(source.value, {}).find(token => token.type === 'list_item_open' && token.map?.[0] === range.first);
      const lines = source.value.split('\n');
      let endLine = item?.map[1] ?? range.endLine;
      while (endLine > range.endLine && !lines[endLine - 1].trim()) endLine--;
      const end = range.end + lines.slice(range.endLine, endLine).reduce((offset, line) => offset + line.length + 1, 0);
      if (!value) {
        if (end !== range.end) { apply(); return true; }
        const change = keepSlideAfterDelete(source.value, removeLines(source.value, range));
        clear();
        edit(change.text, 0, change, { focus: false });
        refresh();
        focusPreview();
        return true;
      }
      const selected = window.getSelection();
      const caret = selected.rangeCount && field.contains(selected.anchorNode) && field.contains(selected.focusNode) ? selected.getRangeAt(0) : null;
      const before = document.createRange(), after = document.createRange();
      before.selectNodeContents(field); after.selectNodeContents(field);
      if (caret) {
        before.setEnd(caret.startContainer, caret.startOffset);
        after.setStart(caret.endContainer, caret.endOffset);
      }
      const first = before.toString().replace(/\s*\n\s*/g, ' ').trim();
      const second = caret ? after.toString().replace(/\s*\n\s*/g, ' ').trim() : '';
      const marker = list[2].replace(/^\d+/, number => String(Number(number) + 1));
      const label = text => text ? wrapper + plainMarkdown(text) + wrapper : '';
      const kept = source.value.slice(range.end, end);
      const nextPrefix = list[1] + marker + (list[3] || ' ');
      const head = list[0] + label(first) + kept + '\n' + nextPrefix;
      clear();
      edit(head + label(second), head.length, { start: range.start, end }, { focus: false });
      refresh();
      editNextListItem(range.first + head.split('\n').length - 1);
      return true;
    }
    function deleteElement() {
      if (!isCurrent() || !selection.visual.isConnected) return false;
      const removal = deleteSelection(source.value, selection);
      if (!removal || source.value.slice(removal.start, removal.end) === removal.text) return false;
      const change = keepSlideAfterDelete(source.value, removal);
      clear();
      edit(change.text, 0, { start: change.start, end: change.end });
      refresh();
      focusPreview();
      status.textContent = 'Preview element deleted';
      return true;
    }
    preview.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault(); event.stopPropagation(); insertLink(); return;
      }
      if (draft) {
        event.stopPropagation();
        if (event.isComposing) return;
        if (event.key === 'Escape') { event.preventDefault(); cancel(); }
        if (draft && (listKey(event) || navigateCell(event))) return;
        if (event.key === 'Enter' && draft?.field.contains(event.target)) { event.preventDefault(); apply(); }
        return;
      }
      const deleteKey = event.key === 'Delete' || event.key === 'Backspace' && window.handoutDesktop?.platform === 'darwin';
      if (deleteKey && event.target === preview && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && deleteElement()) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape' && selection) { clear(); focusPreview(); }
      if (event.key === 'F2' && open()) event.preventDefault();
    });
    const reset = () => { awaitingRedraw = false; textSelection = null; clear(); };
    source.addEventListener('input', reset);
    source.addEventListener('editor:content-loaded', reset);
    document.addEventListener('pointerdown', event => {
      if (preview.contains(event.target) && (event.button === 2 || event.button === 0 && event.ctrlKey && !event.metaKey)) {
        syncTextSelection();
        return;
      }
      beganInDraft = !!draft && selection.visual.contains(event.target);
      if (draft && !beganInDraft) syncTextSelection();
      if (source.contains(event.target) || !draft && preview.contains(event.target)) textSelection = null;
    }, true);
    source.addEventListener('focus', () => { textSelection = null; });
    document.addEventListener('selectionchange', () => {
      const selected = window.getSelection();
      if (draft && selected.isCollapsed && draft.field.contains(selected.anchorNode)) draft.selectedText = null;
      syncTextSelection();
    });
    preview.addEventListener('click', event => {
      if (!draft && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && syncTextSelection()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    document.addEventListener('click', event => {
      const started = openingClick;
      openingClick = null;
      const startedInDraft = beganInDraft;
      beganInDraft = false;
      if (started && event.detail === 2 && Math.abs(event.clientX - started.x) <= 4 && Math.abs(event.clientY - started.y) <= 4) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!draft) return;
      if (startedInDraft || selection.visual.contains(event.target)) {
        // Keep preview selection handlers from stealing focus from the edit.
        event.stopImmediatePropagation();
      } else apply({ clickAway: true });
    }, true);
    preview.addEventListener('focusout', event => {
      if (!draft || !event.relatedTarget || selection.visual.contains(event.relatedTarget)) return;
      apply({ clickAway: true });
    });
    preview.addEventListener('contextmenu', event => {
      if (draft) event.stopImmediatePropagation();
    }, true);
    document.addEventListener('click', event => {
      if (selection && !draft && !preview.contains(event.target) &&
          !event.target.closest('.handout-inspector,.slide-inspector,.media-resize-outline')) clear();
    });
    new MutationObserver(() => {
      if (!selection || selection.visual.isConnected) return;
      const previous = selection.bookmark;
      clear();
      if (previous) {
        const mapped = preview.querySelectorAll(previous.selector)[previous.occurrence];
        const target = previous.path.reduce((node, index) => node?.children[index], mapped);
        if (target) select(target);
      }
    }).observe(preview, { subtree: true, childList: true });
    window.addEventListener('beforeprint', () => {
      if (!draft || printDraft) return;
      printDraft = { field: draft.field, nodes: [...draft.field.childNodes] };
      draft.field.replaceChildren(...draft.original.map(node => node.cloneNode(true)));
    });
    window.addEventListener('afterprint', () => {
      if (draft && printDraft?.field === draft.field) draft.field.replaceChildren(...printDraft.nodes);
      printDraft = null;
    });
    return { clear, select, apply, get active() { return !!draft; }, get isRendered() { return source.value === renderedSource; }, prepareLink() {
      syncTextSelection();
      if (draft && !apply({ clickAway: true })) return false;
      if (textSelection?.version !== source.value) return null;
      if (!textSelection.canLink) {
        status.textContent = 'Select text within one paragraph or list item to insert a link.';
        return false;
      }
      return textSelection;
    }, afterDraft(refreshPreview) {
      if (draft) deferredRender ||= refreshPreview;
      else refreshPreview();
    }, sync(value) {
      renderedSource = value;
      if (draft && isCurrent()) { deferredRender = refresh; return false; }
      awaitingRedraw = false;
      if (selection && !isCurrent()) clear();
      return true;
    } };
  }

  window.HandoutPreviewEditing = { mount };
})();
