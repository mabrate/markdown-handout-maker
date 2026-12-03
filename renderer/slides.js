/* Shared slideshow parser and geometry. Handout parsing stays in app.js. */
(function (root, factory) {
  const api = typeof module === 'object'
    ? factory(require('./vendor/markdown-it.min.js'), require('./qr-block'), require('./video-block'), require('./thinking-map'), require('./media-sizing'))
    : factory(root.markdownit, root.HandoutQr, root.HandoutVideo, root.HandoutThinkingMap, root.HandoutMediaSizing);
  if (typeof module === 'object') module.exports = api; else root.HandoutSlides = api;
})(typeof window === 'object' ? window : globalThis, function (MarkdownIt, qr, video, thinkingMap, mediaSizing) {
  'use strict';
  const { lengthInches } = mediaSizing;
  const markdown = new MarkdownIt({ html: false, breaks: true });
  const footerMarkdown = new MarkdownIt({ html: false, breaks: true });
  // Footer labels often include a selected trailing space, as in **Objective: **.
  // Keep Markdown's delimiter pairing, escapes, and code spans, but allow that
  // space before a closing emphasis marker in footer paragraphs.
  footerMarkdown.inline.ruler.before('emphasis', 'footer_emphasis', (state, silent) => {
    const marker = state.src.charCodeAt(state.pos);
    if (silent || ![42, 95].includes(marker) || !/[ \t]/.test(state.src[state.pos - 1] || '')) return false;
    const scanned = state.scanDelims(state.pos, marker === 42);
    for (let i = 0; i < scanned.length; i++) {
      state.push('text', '', 0).content = String.fromCharCode(marker);
      state.delimiters.push({ marker, length: scanned.length, token: state.tokens.length - 1, end: -1, open: scanned.can_open, close: true });
    }
    state.pos += scanned.length;
    return true;
  });
  const themes = {
    classroom: { name: 'Classroom', background: 'FFFDF7', ink: '172C3B', accent: '175A80', muted: '516776', font: 'Trebuchet MS' },
    light: { name: 'Light', background: 'FFFFFF', ink: '202936', accent: '2454A4', muted: '566476', font: 'Arial' },
    dark: { name: 'Dark', background: '20252D', ink: 'F5F5EF', accent: 'FFAF63', muted: 'BBC4CF', font: 'Arial' }
  };
  function metadata(text) {
    const match = String(text).match(/^\uFEFF?---[^\S\n]*\r?\n([\s\S]*?)\r?\n---[^\S\n]*(?:\r?\n|$)/);
    const values = {};
    if (match) for (const line of match[1].split(/\r?\n/)) {
      const item = line.match(/^([\w-]+)\s*:\s*(.*?)\s*$/);
      if (item) values[item[1]] = item[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return { values, prefix: match ? match[0] : '', enabled: values.type === 'slides' };
  }
  function runsFromTokens(tokens) {
    const runs = []; let bold = false, italic = false, href;
    for (const token of tokens || []) {
      if (token.type === 'strong_open') bold = true;
      else if (token.type === 'strong_close') bold = false;
      else if (token.type === 'em_open') italic = true;
      else if (token.type === 'em_close') italic = false;
      else if (token.type === 'link_open') { const url = token.attrGet('href'); href = /^(https?:|mailto:|#)/i.test(url || '') ? url : undefined; }
      else if (token.type === 'link_close') href = undefined;
      else if (['text', 'code_inline', 'softbreak', 'hardbreak', 'image'].includes(token.type)) runs.push({ text: /break$/.test(token.type) ? '\n' : token.content, bold, italic, ...(href ? { href } : {}), ...(token.type === 'code_inline' ? { code: true } : {}) });
    }
    return runs;
  }
  const plain = runs => runs.map(run => run.text).join('');
  const anchors = { center: [ .5, .5 ], left: [0, .5], right: [1, .5], top: [.5, 0], bottom: [.5, 1], 'top-left': [0, 0], 'top-right': [1, 0], 'bottom-left': [0, 1], 'bottom-right': [1, 1] };
  const colors = { white: 'FFFFFF', black: '000000', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', orange: 'FFA500', gray: '808080', grey: '808080', navy: '000080', teal: '008080', purple: '800080', pink: 'FFC0CB', brown: 'A52A2A', cyan: '00FFFF', magenta: 'FF00FF' };
  const textOptions = ['x', 'y', 'width', 'size', 'color', 'align', 'font', 'letter-spacing'];
  const letterSpacingLimit = 20;
  function listOptions(raw, warnings) {
    const values = {};
    for (const part of (raw || '').split(/\s+/).filter(Boolean)) {
      const match = part.match(/^([\w-]+)=(\S+)$/);
      if (!match || !['columns', 'layout', 'widths', 'align', 'number-color', 'number-size', 'gap'].includes(match[1])) warnings.push(`Unknown list option “${part}”.`);
      else values[match[1]] = match[2];
    }
    // Read previously saved layouts, but author new blocks with columns only.
    const legacy = values.layout === 'vertical' ? 1 : /^[12]x[234]$/.test(values.layout || '') ? Number(values.layout.at(-1)) : null;
    if (values.layout && legacy === null) warnings.push('Invalid list layout; use columns=1, 2, 3, or 4. Using one column.');
    let columns = legacy || 1;
    if (values.columns !== undefined) {
      if (!/^[1-4]$/.test(values.columns)) warnings.push('Invalid list columns; use 1, 2, 3, or 4. Using one column.');
      columns = /^[1-4]$/.test(values.columns) ? Number(values.columns) : 1;
    }
    if (values.gap && !['small', 'medium', 'large'].includes(values.gap)) warnings.push('Invalid list gap; use small, medium, or large. Using medium.');
    let widths = null, customWidths = null;
    if (values.widths !== undefined) {
      const parts = values.widths.split(',');
      const parsed = parts.map(value => lengthInches(/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? value + 'in' : value, 0));
      if (![1, columns].includes(parsed.length) || parsed.some(value => !Number.isFinite(value) || value <= 0 || value > 40)) warnings.push('Invalid list widths; use one absolute width for all columns or one per column, such as widths=2in or widths=2in,4in,2in (in, cm, mm, or px). Bare numbers mean inches. Using automatic equal widths.');
      else { widths = parsed.length === 1 ? Array(columns).fill(parsed[0]) : parsed; customWidths = values.widths; }
    }
    const align = ['left', 'center', 'right'].includes(values.align) ? values.align : 'left';
    if (values.align !== undefined && !['left', 'center', 'right'].includes(values.align)) warnings.push('Invalid list alignment; use left, center, or right for all columns. Using left.');
    let numberColor = null, numberSize = null;
    if (values['number-color']) {
      const value = values['number-color'], hex = value.replace(/^#/, '');
      numberColor = Object.hasOwn(colors, value.toLowerCase()) ? colors[value.toLowerCase()] : /^[a-f\d]{6}$/i.test(hex) ? hex.toUpperCase() : /^[a-f\d]{3}$/i.test(hex) ? [...hex].map(c => c + c).join('').toUpperCase() : null;
      if (!numberColor) warnings.push('Invalid list number-color; use a basic color name or #RRGGBB. Using the theme accent.');
    }
    if (values['number-size'] && values['number-size'] !== 'auto') {
      const value = values['number-size'];
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || Number(value) < 8 || Number(value) > 144) warnings.push('Invalid list number-size; use auto or 8–144 points. Using auto.');
      else numberSize = Number(value);
    }
    return { columnCount: columns, widths, customWidths, align, numberColor, numberSize, gap: ['small', 'medium', 'large'].includes(values.gap) ? values.gap : 'medium' };
  }
  function blockOptions(type, raw, warnings) {
    const allowed = type === 'background' ? ['position', 'overlay', 'opacity'] : textOptions;
    const values = {};
    for (const part of (raw || '').trim().split(/\s+/).filter(Boolean)) {
      const match = part.match(/^([\w-]+)=(\S+)$/);
      if (!match || !allowed.includes(match[1])) warnings.push(`Unknown ${type} option “${part}”.`);
      else values[match[1]] = match[2];
    }
    const number = (key, fallback, min, max, percent = false) => {
      if (values[key] === undefined) return fallback;
      const pattern = percent ? /^(?:\d+(?:\.\d*)?|\.\d+)%$/ : min < 0 ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/ : /^(?:\d+(?:\.\d*)?|\.\d+)$/;
      const value = Number.parseFloat(values[key]);
      if (!pattern.test(values[key]) || value < min || value > max) { warnings.push(`Invalid ${type} ${key}; use ${min}–${max}${percent ? '%' : ''}.`); return fallback; }
      return value;
    };
    if (type === 'background') {
      const position = Object.hasOwn(anchors, values.position) ? values.position : 'center';
      const overlay = ['dark', 'light', 'none'].includes(values.overlay) ? values.overlay : 'none';
      if (values.position && !Object.hasOwn(anchors, values.position)) warnings.push('Unknown background position; using center.');
      if (values.overlay && !['dark', 'light', 'none'].includes(values.overlay)) warnings.push('Unknown background overlay; use dark, light, or none.');
      return { position, overlay, opacity: number('opacity', overlay === 'none' ? 0 : 35, 0, 100) };
    }
    const value = values.color || 'white', hex = value.replace(/^#/, '');
    const color = (Object.hasOwn(colors, value.toLowerCase()) ? colors[value.toLowerCase()] : null) || (/^[\da-f]{6}$/i.test(hex) ? hex.toUpperCase() : /^[\da-f]{3}$/i.test(hex) ? [...hex].map(c => c + c).join('').toUpperCase() : null);
    if (!color) warnings.push('Invalid text color; use a color name or #RRGGBB. Using white.');
    if (values.align && !['left', 'center', 'right'].includes(values.align)) warnings.push('Invalid text alignment; using left.');
    const fonts = { Arial: 'Arial', TrebuchetMS: 'Trebuchet MS', Calibri: 'Calibri', Georgia: 'Georgia', Verdana: 'Verdana', CourierNew: 'Courier New' };
    if (values.font && !Object.hasOwn(fonts, values.font)) warnings.push('Unknown text font; using Arial.');
    return { x: number('x', 10, 0, 100, true), y: number('y', 65, 0, 100, true), width: number('width', 80, 1, 100, true), size: number('size', 54, 8, 144), color: color || 'FFFFFF', align: ['left', 'center', 'right'].includes(values.align) ? values.align : 'left', font: Object.hasOwn(fonts, values.font) ? fonts[values.font] : values.font ? 'Arial' : null,
      letterSpacing: number('letter-spacing', 0, -letterSpacingLimit, letterSpacingLimit) };
  }
  function footerOptions(raw, warnings) {
    const values = {};
    for (const part of (raw || '').split(/\s+/).filter(Boolean)) {
      const match = part.match(/^([a-z]+)=(\S+)$/);
      if (!match || !['height','size','color','background','padding','gap','persist','hidden','overlay','align'].includes(match[1])) warnings.push(`Unknown footer option “${part}”.`);
      else values[match[1]] = match[2];
    }
    const number = (key, fallback, min, max) => {
      if (values[key] === undefined) return fallback;
      const n = Number(values[key]);
      if (!Number.isFinite(n) || n < min || n > max) { warnings.push(`Invalid footer ${key}; use ${min}–${max}.`); return fallback; }
      return n;
    };
    const color = key => {
      if (!values[key]) return null;
      const value = values[key].replace(/^#/, '');
      if (/^[a-f0-9]{6}$/i.test(value)) return value;
      if (colors[values[key].toLowerCase()]) return colors[values[key].toLowerCase()];
      warnings.push(`Invalid footer ${key}; use a color name or #RRGGBB.`); return null;
    };
    for (const key of ['persist','hidden','overlay']) if (values[key] && !['true','false'].includes(values[key])) warnings.push(`Footer ${key} must be true or false.`);
    if (values.align && !['left','center','right'].includes(values.align)) warnings.push('Footer align must be left, center, or right.');
    return { height: number('height', .65, .25, 2), size: number('size', 16, 8, 48), padding: number('padding', .12, 0, .5), gap: number('gap', .25, 0, 1), color: color('color'), background: color('background'), persist: values.persist === 'true', hidden: values.hidden === 'true', overlay: values.overlay === 'true', align: ['left','center','right'].includes(values.align) ? values.align : 'left' };
  }
  function mediaOptions(attributes) {
    const dimension = key => attributes.match(new RegExp(`(?:^|\\s)${key}=(\\d+(?:\\.\\d+)?(?:in|cm|mm|px|%))(?:\\s|$)`, 'i'))?.[1];
    return { mediaWidth: dimension('width'), mediaHeight: dimension('height'), mediaAlign: /(?:^|\s)\.float-right(?:\s|$)/i.test(attributes) ? 'right' : /(?:^|\s)\.float-left(?:\s|$)/i.test(attributes) ? 'left' : 'center' };
  }
  function blocksFromMarkdown(text, sourceLines = text.split('\n').map((_, index) => index), preserveOrder = false, parsedTokens = null) {
    const location = map => map ? { sourceStart: sourceLines[map[0]], sourceEnd: sourceLines[map[1] - 1] + 1 } : {};
    const tokens = parsedTokens || (preserveOrder ? footerMarkdown : markdown).parse(text, {}), blocks = [], lists = [], itemEnds = []; let nextListId = 0;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.type === 'bullet_list_open') lists.push({ ordered: false, id: lists[0]?.id ?? nextListId++ });
      if (token.type === 'ordered_list_open') lists.push({ ordered: true, next: Number(token.attrGet('start') || 1), id: lists[0]?.id ?? nextListId++ });
      if (/^(bullet|ordered)_list_close$/.test(token.type)) lists.pop();
      if (token.type === 'list_item_open') itemEnds.push(location(token.map).sourceEnd);
      if (token.type === 'list_item_close') itemEnds.pop();
      // An insertion must follow the enclosing item, including any nested bullets.
      const insertAfterLine = itemEnds[0];
      if (token.type === 'list_item_open' && tokens[i + 1]?.type === 'list_item_close') {
        const list = lists.at(-1);
        if (list) blocks.push({ type: 'text', runs: [], ...location(token.map), insertAfterLine, bullet: list.ordered ? `${list.next++}.` : '•', depth: lists.length - 1, listId: list.id });
      }
      if (token.type === 'table_open') {
        const rows = [], rowSources = [], cellRuns=[], alignments=[]; let row, richRow;
        for (++i; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
          if (tokens[i].type === 'tr_open') { row = []; richRow=[];rows.push(row);cellRuns.push(richRow);rowSources.push(location(tokens[i].map)); }
          if(tokens[i].type==='th_open')alignments[row.length]=tokens[i].attrGet('style')?.match(/text-align:(left|center|right)/)?.[1]||'left';
          if (tokens[i].type === 'inline' && row) { const runs=runsFromTokens(tokens[i].children);row.push(plain(runs));richRow.push(runs); }
        }
        blocks.push({ type: 'table', rows, rowSources, cellRuns, alignments, ...location(token.map), insertAfterLine }); continue;
      }
      if (token.type === 'fence' || token.type === 'code_block') { blocks.push({ type: 'text', runs: [{ text: token.content.replace(/\n$/, ''), code: true }], code: true, ...location(token.map), insertAfterLine }); continue; }
      if (token.type !== 'inline') continue;
      const images = (token.children || []).filter(child => child.type === 'image');
      const imageAttributes = new Map();
      (token.children || []).forEach((child, n, children) => {
        if (child.type !== 'image') return;
        const suffix = children[n + 1]; const attributes = suffix?.type === 'text' && suffix.content.match(/^\{([^}]*)\}/);
        if (attributes) { imageAttributes.set(child, attributes[1]); suffix.content = suffix.content.slice(attributes[0].length); }
      });
      if (preserveOrder && images.length) {
        let pending = [], formatting = [], mediaOccurrence = 0;
        const flush = () => {
          const runs = runsFromTokens(pending);
          if (plain(runs).trim()) blocks.push({ type: 'text', runs, ...location(token.map) });
          pending = [...formatting];
        };
        for (const child of token.children || []) {
          if (child.type === 'image') {
            flush();
            blocks.push({ type: 'image', src: child.attrGet('src'), alt: child.content || 'Image', ...location(token.map), ...mediaOptions(imageAttributes.get(child) || ''), mediaOccurrence: mediaOccurrence++ });
          } else {
            pending.push(child);
            if (/_(open|close)$/.test(child.type)) formatting.push(child);
          }
        }
        flush(); continue;
      }
      const textTokens = (token.children || []).filter(child => child.type !== 'image');
      const runs = runsFromTokens(textTokens);
      const heading = tokens[i - 1]?.type === 'heading_open' ? Number(tokens[i - 1].tag.slice(1)) : 0;
      if (plain(runs).trim()) {
        const list = lists.at(-1);
        blocks.push({ type: 'text', runs, heading, ...location(heading ? tokens[i - 1].map : token.map), insertAfterLine, ...(list ? { bullet: list.ordered ? `${list.next++}.` : '•', depth: lists.length - 1, listId: list.id } : {}) });
      }
      for (const [mediaOccurrence, image] of images.entries()) blocks.push({ type: 'image', src: image.attrGet('src'), alt: image.content || 'Image', ...location(token.map), insertAfterLine, ...mediaOptions(imageAttributes.get(image) || ''), mediaOccurrence });
    }
    return blocks;
  }
  function listItems(text, sourceLines, warnings) {
    const tokens = markdown.parse(text, {}), roots = tokens.filter(token => token.level === 0 && token.nesting !== -1);
    if (roots.length !== 1 || !['ordered_list_open', 'bullet_list_open'].includes(roots[0].type)) {
      warnings.push('A list layout needs one Markdown ordered or unordered list. Showing its content without the layout.');
      return null;
    }
    const ordered = roots[0].type === 'ordered_list_open', items = [];
    let number = Number(roots[0].attrGet('start') || 1);
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.type !== 'list_item_open' || token.level !== 1) continue;
      const start = i++;
      while (i < tokens.length && !(tokens[i].type === 'list_item_close' && tokens[i].level === 1)) i++;
      const sourceStart = sourceLines[token.map[0]], sourceEnd = sourceLines[token.map[1] - 1] + 1;
      const blocks = start + 1 === i ? [{ type: 'text', runs: [], sourceStart, sourceEnd }]
        : blocksFromMarkdown(text, sourceLines, false, tokens.slice(start + 1, i));
      items.push({ marker: ordered ? String(number++) : '•', ordered, blocks, sourceStart, sourceEnd });
    }
    return items;
  }
  function elementBlocks(lines, warnings, sourceLines) {
    let index = 0;
    function read(stops = [], footerContent = false) {
      const blocks = []; let pending = [], locations = [], fence = null;
      const append = line => { pending.push(line); locations.push(sourceLines[index]); };
      const flush = () => { blocks.push(...blocksFromMarkdown(pending.join('\n'), locations, footerContent)); pending = []; locations = []; };
      while (index < lines.length) {
        const line = lines[index], code = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (code) { if (!fence) fence = code[1]; else if (code[1][0] === fence[0] && code[1].length >= fence.length) fence = null; append(line); index++; continue; }
        if (fence) { append(line); index++; continue; }
        const marker = /^:::(?:column|cell)\s*$/.test(line) ? 'column' : /^:::\s*$/.test(line) ? 'close' : null;
        if (stops.includes(marker)) { flush(); return { blocks, stop: marker }; }
        const diagram = thinkingMap.read(lines, index);
        if (diagram) {
          flush();
          warnings.push(...diagram.warnings);
          if (!diagram.closed) warnings.push(thinkingMap.warning);
          else blocks.push({ type: 'thinking-map', map: diagram.map, sourceStart: sourceLines[index], sourceEnd: sourceLines[diagram.end - 1] + 1 });
          index = diagram.end;
          continue;
        }
        const movie = video.parse(line);
        if (movie) {
          flush();
          if (movie.error) { warnings.push(movie.error); blocks.push({type:'text',runs:[{text:movie.error}],sourceStart:sourceLines[index],sourceEnd:sourceLines[index]+1}); }
          else blocks.push({...movie,sourceStart:sourceLines[index],sourceEnd:sourceLines[index]+1});
          index++;continue;
        }
        const qrLine = line.match(/^\s*\[qr:([^\]]*)\](?:\{([^}]*)\})?\s*$/i);
        if (qrLine) {
          flush(); const result = qr.createQrSvg(qrLine[1]);
          if (result.error) { warnings.push(result.error); blocks.push({ type: 'text', runs: [{ text: result.error }], sourceStart: sourceLines[index], sourceEnd: sourceLines[index] + 1 }); }
          else blocks.push({ type: 'image', qrSvg: result.svg, qrUrl: result.url, src: 'data:image/svg+xml,' + encodeURIComponent(result.svg), alt: 'QR code for ' + result.url, ...mediaOptions(qrLine[2] || ''), sourceStart: sourceLines[index], sourceEnd: sourceLines[index] + 1 });
          index++; continue;
        }
        const footer = line.match(/^:::footer(?:\s+(.*?))?\s*$/);
        if (footer) {
          flush(); const sourceStart = sourceLines[index], settings = footerOptions(footer[1], warnings);
          index++; const result = read(['close'], true);
          const sourceEnd = sourceLines[Math.min(index, sourceLines.length - 1)] + 1;
          if (result.stop === 'close') index++; else warnings.push('Footer block is missing its closing ::: marker.');
          const children = result.blocks.filter(block => ['text', 'image'].includes(block.type));
          if (children.length !== result.blocks.length) warnings.push('Footer content supports paragraphs and images only.');
          blocks.push({ type: 'footer', ...settings, blocks: children, sourceStart, sourceEnd }); continue;
        }
        const special = line.match(/^:::(background|text)(?:\s+(.*?))?\s*$/);
        if (special) {
          flush(); const sourceStart = sourceLines[index], type = special[1], settings = blockOptions(type, special[2], warnings);
          index++; const result = read(['close']);
          const sourceEnd = sourceLines[Math.max(0, index - (result.stop === 'close' ? 0 : 1))] + 1;
          if (result.stop === 'close') index++; else warnings.push(`${type} block is missing its closing ::: marker.`);
          if (type === 'background') {
            const images = result.blocks.filter(block => block.type === 'image');
            if (images.length !== 1 || result.blocks.length !== 1) warnings.push('A background block needs exactly one Markdown image and no other content.');
            if (images[0]) blocks.push({ ...images[0], type: 'background', ...settings, blockStart: sourceStart, blockEnd: sourceEnd });
          } else {
            const runs = [], paragraphs = [];
            for (const block of result.blocks) {
              if (block.type !== 'text') { warnings.push('A positioned text block supports text and lists; put images, tables, and layout blocks outside it.'); continue; }
              if (runs.length) runs.push({ text: block.bullet && paragraphs.at(-1).bullet ? '\n' : '\n\n' });
              const content = block.runs.filter(run => run.text).map(run => ({ ...run, bold: !!(run.bold || block.heading), sourceStart: block.sourceStart, sourceEnd: block.sourceEnd }));
              if(block.bullet)runs.push({text:'  '.repeat(block.depth || 0)+block.bullet+' '});
              runs.push(...content);paragraphs.push({...block,runs:content});
            }
            if (!runs.length) warnings.push('A positioned text block needs some text.');
            blocks.push({ type: 'positioned-text', runs, paragraphs, ...settings, sourceStart, sourceEnd });
          }
          continue;
        }
        const list = line.match(/^:::list(?:\s+(.*))?\s*$/);
        if (list) {
          flush(); const sourceStart = sourceLines[index], settings = listOptions(list[1], warnings);
          index++; const content = [], contentSources = []; let listFence = null;
          while (index < lines.length) {
            const row = lines[index], code = row.match(/^ {0,3}(`{3,}|~{3,})/);
            if (!listFence && /^:::\s*$/.test(row)) break;
            if (code) { if (!listFence) listFence = code[1]; else if (code[1][0] === listFence[0] && code[1].length >= listFence.length) listFence = null; }
            content.push(row); contentSources.push(sourceLines[index++]);
          }
          const sourceEnd = sourceLines[Math.min(index, sourceLines.length - 1)] + 1;
          if (index < lines.length) index++; else warnings.push('List layout is missing its closing ::: marker.');
          const text = content.join('\n'), items = listItems(text, contentSources, warnings);
          if (!items) blocks.push(...blocksFromMarkdown(text, contentSources));
          else blocks.push({ type: 'list-layout', ...settings, items, sourceStart, sourceEnd });
          continue;
        }
        const grid = line.match(/^:::grid(?:\s+(.*))?\s*$/);
        const gridWidths = grid?.[1]?.match(/(?:^|\s)widths=(\S+)/)?.[1];
        const columns = (grid ? ':::columns' + (gridWidths ? ' widths=' + gridWidths : '') : line).match(/^:::columns(?:\s+widths=([^\s]+))?\s*$/);
        if (columns) {
          flush(); const sourceStart=sourceLines[index];index++; const parts = []; let started = false, closed = false;
          while (index < lines.length) {
            const part = read(['column', 'close']);
            if (part.blocks.length || started) parts.push(part.blocks);
            if (part.stop === 'column') { index++; started = true; continue; }
            if (part.stop === 'close') { index++; closed = true; } break;
          }
          if (!closed) warnings.push('Columns are missing their closing ::: marker.');
          if (!parts.length) parts.push([]);
          let widths = (columns[1] || '').split(',').map(value => { const [n, d = '1'] = value.split('/'); return Number(n) / Number(d); });
          if (!columns[1] || widths.length !== parts.length || widths.some(value => !Number.isFinite(value) || value <= 0)) {
            if (columns[1]) warnings.push('Column widths must be positive numbers or fractions, one per column.');
            widths = parts.map(() => 1);
          }
          if (parts.length > 4) warnings.push('More than four columns may be difficult to read.');
          const count=grid?.[1]?.match(/(?:^|\s)columns=(\d+)/)?.[1];if(count && Number(count)!==parts.length)warnings.push('Grid column count does not match the number of :::cell blocks.');
          blocks.push({ type: 'columns', columns: parts, widths, cards:!!grid && /(?:^|\s)cards(?:\s|$)/.test(grid[1]||''), sourceStart,sourceEnd:sourceLines[Math.max(0,index-1)]+1 }); continue;
        }
        if (/^:::(center|fit|checklist)\s*$/.test(line)) {
          const type = line.trim().slice(3);
          flush(); const sourceStart = sourceLines[index]; index++; const result = read(['close']);
          const sourceEnd = sourceLines[Math.min(index, sourceLines.length - 1)] + 1;
          if (type === 'center' && result.stop === 'close' && result.blocks.length === 1 && result.blocks[0].type === 'text' && result.blocks[0].heading) {
            result.blocks[0].flowAlignment = { type: 'center', sourceStart, sourceEnd };
          }
          if (result.stop === 'close') index++; else warnings.push(`${type === 'fit' ? 'Fit' : 'Centered content'} block is missing its closing ::: marker.`);
          if (type === 'checklist') {
            for (const block of result.blocks) {
              block.insertAfterLine = sourceEnd;
              if (block.bullet) block.bullet = '☐';
              if (block.paragraphs) for (const paragraph of block.paragraphs) if (paragraph.bullet) paragraph.bullet = '☐';
            }
            blocks.push(...result.blocks);
          }
          else blocks.push({ type, blocks: result.blocks }); continue;
        }
        if (/^:::/.test(line)) warnings.push('Unrecognized block marker. See Help for slide content blocks.');
        append(line); index++;
      }
      flush(); return { blocks };
    }
    return read().blocks;
  }
  function parse(text) {
    const meta = metadata(text), warnings = [];
    if (!meta.enabled) return { enabled: false, slides: [], warnings, settings: {} };
    const theme = themes[meta.values.theme] ? meta.values.theme : 'classroom';
    const aspect = meta.values.aspect === '4:3' ? '4:3' : '16:9';
    if (meta.values.theme && !themes[meta.values.theme]) warnings.push(`Unknown theme “${meta.values.theme}”; using Classroom.`);
    if (meta.values.aspect && !['4:3', '16:9'].includes(meta.values.aspect)) warnings.push('Unknown aspect ratio; using 16:9.');
    const lines = String(text).split(/\r?\n/), prefixLines = (meta.prefix.match(/\n/g) || []).length + (meta.prefix && !meta.prefix.endsWith('\n') ? 1 : 0);
    const slides = []; let current = { markerLine: -1, startLine: prefixLines, raw: [], rawSources: [], noteLines: [], noteSources: [] };
    let fence = null, notes = false;
    function finish(endLine) {
      if (!current.raw.some(line => line.trim()) && !current.noteLines.length && current.markerLine < 0) return;
      const slideWarnings = [];
      const raw = current.raw;
      let blocks = elementBlocks(raw, slideWarnings, current.rawSources);
      const flowing = blocks.filter(block => !['background', 'positioned-text', 'footer'].includes(block.type));
      const fit = flowing.length === 1 && flowing[0].type === 'fit';
      if (fit) blocks = blocks.flatMap(block => block === flowing[0] ? block.blocks : [block]);
      const headingIndex = blocks.findIndex(block => block.type === 'text' && block.heading === 1 || block.type === 'center' && block.blocks.length === 1 && block.blocks[0].type === 'text' && block.blocks[0].heading === 1);
      const titleContainer = headingIndex >= 0 ? blocks.splice(headingIndex, 1)[0] : null;
      const titleBlock = titleContainer?.type === 'center' ? titleContainer.blocks[0] : titleContainer;
      const title = titleBlock?.runs || [];
      if (/<\/?(?:table|div|style|script|iframe)\b/i.test(raw.join('\n'))) slideWarnings.push('HTML is shown as text. Use Markdown tables and ::: blocks.');
      const nestedHeading = blocks.flatMap(block => block.type === 'center' ? block.blocks : []).find(block => block.heading === 1);
      const positionedTitle = blocks.find(block => block.type === 'positioned-text');
      slides.push({ fit, markerLine: current.markerLine, startLine: current.startLine, endLine, title, titleAlign: titleContainer?.type === 'center' ? 'center' : 'left', titleAlignmentBlock: titleBlock?.flowAlignment,
        titleSource: titleBlock && { sourceStart: titleBlock.sourceStart, sourceEnd: titleBlock.sourceEnd }, outlineTitle: title.length ? title : nestedHeading?.runs || positionedTitle?.runs || [], blocks, notes: current.noteLines.join('\n').trim(), noteSource: current.noteSources.length ? { sourceStart: current.noteSources[0], sourceEnd: current.noteSources.at(-1) + 1 } : null, warnings: slideWarnings });
    }
    for (let index = prefixLines; index < lines.length; index++) {
      const line = lines[index], code = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (!notes && code) { if (!fence) fence = code[1]; else if (code[1][0] === fence[0] && code[1].length >= fence.length) fence = null; current.raw.push(line); current.rawSources.push(index); continue; }
      if (!fence && !notes && /^:::notes\s*$/.test(line)) { notes = true; continue; }
      if (notes) { if (/^:::\s*$/.test(line)) notes = false; else { current.noteLines.push(line); current.noteSources.push(index); } continue; }
      if (!fence && /^ {0,3}---[ \t]*$/.test(line)) {
        finish(index);
        current = { markerLine: index, startLine: index + 1, raw: [], rawSources: [], noteLines: [], noteSources: [] }; continue;
      }
      current.raw.push(line); current.rawSources.push(index);
    }
    finish(lines.length);
    if (notes) warnings.push('Presenter notes are missing their closing ::: marker.');
    if (!slides.length) slides.push({ markerLine: -1, startLine: prefixLines, endLine: lines.length, title: [], outlineTitle: [], blocks: [], notes: '', warnings: [] });
    let persistentFooter = null;
    for (const slide of slides) {
      const footers = slide.blocks.filter(block => block.type === 'footer');
      if (footers.length > 1) slide.warnings.push('Use one footer block per slide; the last one is used.');
      const local = footers.at(-1);
      if (local?.persist) persistentFooter = local.hidden ? null : local;
      slide.footer = local || persistentFooter;
    }
    return { enabled: true, settings: { theme, aspect }, slides, warnings };
  }
  function lineCount(text, width, fontSize, letterSpacing) {
    // Fallback for Node-only PowerPoint export. Native PowerPoint list
    // paragraphs wrap themselves; browser scenes use rendered text below.
    const characterWidth = Math.max(fontSize * .1, fontSize * .53 + letterSpacing);
    const capacity = Math.max(5, width * 72 / characterWidth);
    return String(text).split('\n').reduce((total, line) => {
      let length = 0, count = 1;
      for (const word of line.split(/\s+/)) { if (length && length + word.length + 1 > capacity) { count++; length = 0; } const needed = Math.max(1, Math.ceil(word.length / capacity)); count += needed - 1; length += word.length % capacity + 1; }
      return total + count;
    }, 0);
  }
  function layoutScene(deck, index, scale = 1, imageDimensions = new Map()) {
    const slide = deck.slides[index], theme = themes[deck.settings.theme];
    const width = deck.settings.aspect === '4:3' ? 10 : 40 / 3, height = 7.5;
    const footer = slide.footer && !slide.footer.hidden ? slide.footer : null;
    const elements = [], lists = [], warnings = [...slide.warnings], margin = .62;
    // Use the browser's own line breaking, including proportional fonts and
    // inline formatting. Character counts can reserve a blank second line for
    // text that actually fits, pushing every subsequent bullet down.
    const heightCache = new Map();
    const textHeight = (runs, w, size, lineHeight = 1.2, props = {}) => {
      const letterSpacing = props.letterSpacing || 0;
      if (!runs.length || typeof document === 'undefined' || !document.body || props.paragraphs?.some(paragraph => paragraph.bullet)) {
        return Math.max(.25, lineCount(plain(runs), w, size, letterSpacing) * size / 72 * lineHeight + .035);
      }
      const font = props.code ? 'Courier New' : props.font || theme.font;
      const key = JSON.stringify([runs.map(run => [run.text, !!run.bold, !!run.italic, !!run.code]), w, size, lineHeight, !!props.bold, font, letterSpacing]);
      if (heightCache.has(key)) return heightCache.get(key);
      const node = document.createElement('div');
      node.style.cssText = 'all:initial;position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;display:block;box-sizing:content-box;padding:0;border:0;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;';
      node.style.width = `${w * 96}px`;
      node.style.fontFamily = `"${font}", Arial, sans-serif`;
      node.style.fontSize = `${size * 96 / 72}px`;
      node.style.fontWeight = props.bold ? 'bold' : 'normal';
      node.style.lineHeight = String(lineHeight);
      if (letterSpacing) {
        node.style.letterSpacing = `${letterSpacing}pt`;
        node.style.fontKerning = 'none';
      }
      for (const run of runs) {
        const span = document.createElement('span'); span.textContent = run.text;
        if (run.bold) span.style.fontWeight = 'bold';
        if (run.italic) span.style.fontStyle = 'italic';
        if (run.code) span.style.fontFamily = 'Courier New';
        node.append(span);
      }
      document.body.append(node);
      const h = Math.max(.25, node.getBoundingClientRect().height / 96 + .035);
      node.remove(); heightCache.set(key, h); return h;
    };
    const footerPadding = footer ? Math.min(footer.padding, footer.height / 4) : 0;
    const footerGap = footer?.blocks.length > 1 ? Math.min(footer.gap, (width - 2 * margin) / (footer.blocks.length * 2)) : 0;
    const footerCell = footer ? Math.max(.01, (width - 2 * margin - footerGap * Math.max(0, footer.blocks.length - 1)) / Math.max(1, footer.blocks.length)) : 0;
    const footerTextHeight = footer ? Math.max(0, ...footer.blocks.filter(block => block.type === 'text').map(block => textHeight(block.runs, footerCell, footer.size))) : 0;
    // Honor the chosen point size. Height is a minimum; reserve the expanded
    // footer before laying out slide content rather than silently shrinking text.
    const footerHeight = footer ? Math.min(height - margin, Math.max(footer.height, footerTextHeight + 2 * footerPadding)) : 0;
    const bottom = footer && !footer.overlay ? Math.min(6.96, height - footerHeight - .15) : 6.96;
    const addText = (runs, x, y, w, size, props = {}) => {
      const h = textHeight(runs, w, size, props.lineHeight, props); elements.push({ type: 'text', runs, x, y, w, h, fontSize: size, color: theme.ink, ...props }); return h;
    };
    const fontSize = block => (block.code ? 18 : block.heading === 1 ? 40 : block.heading ? 27 : 23) * scale;
    function mediaBox(block, parentWidth, available = 2.7) {
      const dimensions = imageDimensions.get(block.src), ratio = block.qrSvg ? 1 : dimensions ? dimensions.width / dimensions.height : 1.5;
      const requestedWidth = lengthInches(block.mediaWidth, parentWidth), requestedHeight = lengthInches(block.mediaHeight, parentWidth);
      if (!block.qrSvg && requestedHeight === null) {
        // Width is a maximum: preserve the image's aspect ratio and reserve room
        // for the text that follows, rather than pushing it off the slide.
        const maxWidth=Math.min(parentWidth,Math.max(.75,available-.2)*ratio);
        const w=Math.min(maxWidth,requestedWidth || parentWidth);
        return {w,h:w/ratio,maxWidth:parentWidth};
      }
      const w = Math.min(parentWidth, requestedWidth || (requestedHeight ? requestedHeight * ratio : 1.5));
      return { w, h: requestedHeight || w / ratio };
    }
    const specialBlocks = [];
    function collect(blocks) {
      for (const block of blocks) {
        if (['background', 'positioned-text', 'footer'].includes(block.type)) specialBlocks.push(block);
        if (block.blocks && block.type !== 'footer') collect(block.blocks);
        if (block.columns) block.columns.forEach(collect);
        if (block.items) block.items.forEach(item => collect(item.blocks));
      }
    }
    collect(slide.blocks);
    const backgrounds = specialBlocks.filter(block => block.type === 'background');
    if (backgrounds.length > 1) warnings.push('Use one background per slide; the first background is used.');
    const background = backgrounds[0];
    if (background) {
      elements.push({ ...background, type: 'image', background: true, position: background.position, anchor: anchors[background.position], x: 0, y: 0, w: width, h: height });
      if (background.overlay !== 'none' && background.opacity > 0) elements.push({ type: 'shape', x: 0, y: 0, w: width, h: height, color: background.overlay === 'dark' ? '000000' : 'FFFFFF', opacity: background.opacity });
    }
    const columnSizes = (block, w) => { const gap = .4, total = block.widths.reduce((a, b) => a + b, 0); return block.widths.map(value => Math.max(.15, w - gap * (block.columns.length - 1)) * value / total); };
    function listGeometry(block, w) {
      const columns = block.columnCount, ordered = !!block.items[0]?.ordered, stacked = columns > 1 && ordered;
      const gap = { small: .2, medium: .4, large: .6 }[block.gap];
      const availableWidth = Math.max(.2, w - gap * (columns - 1));
      const sizes = block.widths || Array(columns).fill(availableWidth / columns);
      const gridWidth = sizes.reduce((a, b) => a + b, 0) + gap * (columns - 1);
      const groupOffset = Math.max(0, w - gridWidth) * { left: 0, center: .5, right: 1 }[block.align];
      const positions = sizes.map((_, n) => groupOffset + sizes.slice(0, n).reduce((a, b) => a + b, 0) + n * gap);
      const markerSize = ordered ? (block.numberSize || 46) * scale : 0;
      const markerWidth = ordered ? Math.max(.18, ...block.items.map(item => item.marker.length * markerSize / 72 * .62 + .04)) : 0;
      const markerHeight = ordered ? textHeight([{ text: block.items[0]?.marker || '1' }], markerWidth, markerSize, 1, { bold: true }) : 0;
      const indent = ordered && !stacked ? markerWidth + .14 : 0;
      const textOffset = stacked ? markerHeight + .1 : 0;
      const heights = [], cells = block.items.map((item, n) => {
        const row = Math.floor(n / columns), column = n % columns, cellWidth = sizes[column], align = block.align;
        let textWidth = Math.max(.2, cellWidth - indent);
        if (ordered && !stacked && align !== 'left') {
          // Align the number and its text as one group. Long content still
          // uses the full available width; short items can sit centrally or right.
          const naturalWidth = Math.max(.2, ...item.blocks.map(child => child.type !== 'text' ? textWidth :
            Math.max(...plain(child.runs).split('\n').map(line => line.length)) * fontSize(child) * .53 / 72 + .08 + (child.bullet ? .4 + (child.depth || 0) * .22 : 0)));
          textWidth = Math.min(textWidth, naturalWidth);
        }
        const offset = ordered && !stacked ? Math.max(0, cellWidth - indent - textWidth) * { left: 0, center: .5, right: 1 }[align] : 0;
        heights[row] = Math.max(heights[row] || 0, markerHeight, textOffset + estimate(item.blocks, textWidth));
        return { x: positions[column] + offset, textWidth, markerWidth: stacked ? cellWidth : markerWidth, align, cellWidth };
      });
      return { columns, gap, cells, markerSize, markerWidth, indent, textOffset, heights, tooWide: gridWidth > w + .01,
        height: heights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, heights.length - 1) };
    }
    function videoBox(block, width, available = Infinity) {
      const qrSide = video.sideSpace(block, width);
      const size = video.metrics(block, 0, qrSide);
      const fitWidth = block.showEmbed ? Math.max(.35, (available - .2 - size.linkHeight - (qrSide ? 0 : size.qrHeight)) * 16 / 9) : width;
      const maxMainWidth = Math.min(width - size.w, fitWidth);
      const mainWidth = Math.min(maxMainWidth, lengthInches(block.mediaWidth, width) || width);
      return { ...video.metrics(block, mainWidth, qrSide), maxWidth: maxMainWidth + size.w };
    }
    const mapBox = (block, w, available = Infinity) => thinkingMap.layout(block.map, Math.max(32, w * 96),
      { isSlide: true, maxHeight: available * 96 });
    function estimate(blocks, w) {
      return blocks.reduce((total, block) => {
        if (['background', 'positioned-text', 'footer'].includes(block.type)) return total;
        if (block.type === 'image') return total + mediaBox(block, w).h + .2;
        if (block.type === 'video') return total + videoBox(block, w).h + .2;
        if (block.type === 'thinking-map') return total + mapBox(block, w).h / 96 + .2;
        if (block.type === 'center' || block.type === 'fit') return total + estimate(block.blocks, w);
        if (block.type === 'columns') { const sizes = columnSizes(block, w); return total + Math.max(...block.columns.map((col, i) => estimate(col, sizes[i]))) + .2; }
        if (block.type === 'list-layout') return total + listGeometry(block, w).height + .2;
        if (block.type === 'table') return total + block.rows.reduce((sum, row) => sum + Math.max(...row.map(cell => textHeight([{ text: cell }], w / Math.max(1, row.length) - .16, 19 * scale))) + .18, 0) + .22;
        const markerWidth = block.bullet ? Math.max(.28, block.bullet.length * .17) : 0;
        const indent = block.bullet ? markerWidth + .09 + (block.depth || 0) * .22 : 0;
        return total + textHeight(block.runs, Math.max(.2, w - indent), fontSize(block), 1.2, { bold: !!block.heading, code: !!block.code }) + .16;
      }, 0);
    }
    function stack(blocks, x, y, w, limit = bottom, align = 'left') {
      let list = null;
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i], available = Math.max(.4, limit - y - estimate(blocks.slice(i + 1), w));
        if (!block.bullet) list = null;
        if (['background', 'positioned-text', 'footer'].includes(block.type)) continue;
        if (block.type === 'columns') {
          const sizes = columnSizes(block, w), gap = i < blocks.length - 1 ? .2 : 0; let left = x;
          const top=y,cards=[];
          if(block.cards){let cardLeft=x;for(const size of sizes){const card={type:'shape',x:cardLeft-.08,y:top-.08,w:size+.16,h:.16,color:theme.background,opacity:100,stroke:theme.muted,sourceStart:block.sourceStart,sourceEnd:block.sourceEnd};cards.push(card);elements.push(card);cardLeft+=size+.4;}}
          y = Math.max(y, ...block.columns.map((col, n) => { const end = stack(col, left, y, sizes[n], y + Math.max(.4, available - gap), align); left += sizes[n] + .4; return end; })) + gap;
          for(const card of cards)card.h=Math.max(.3,y-gap-top+.16);
        } else if (block.type === 'list-layout') {
          const geometry = listGeometry(block, w); let rowY = y;
          if (geometry.tooWide) warnings.push('Content extends beyond the slide width. Reduce the list column widths or use fewer columns.');
          for (const [n, item] of block.items.entries()) {
            if (n && n % geometry.columns === 0) rowY += geometry.heights[Math.floor(n / geometry.columns) - 1] + geometry.gap;
            const cell = geometry.cells[n], left = x + cell.x, start = elements.length;
            if (Math.max(geometry.indent + .2, geometry.markerWidth) > cell.cellWidth) warnings.push('Content extends beyond a list column. Increase its width, reduce the number size, or use fewer columns.');
            if (item.ordered) addText([{ text: item.marker }], left, rowY, cell.markerWidth, geometry.markerSize, {
              bold: true, color: block.numberColor || theme.accent,
              listMarker: true, lineHeight: 1, align: cell.align, sourceStart: item.sourceStart, sourceEnd: item.sourceEnd
            });
            stack(item.blocks, left + geometry.indent, rowY + geometry.textOffset, cell.textWidth, rowY + geometry.heights[Math.floor(n / geometry.columns)], cell.align);
            for (let element = start; element < elements.length; element++) elements[element].listLayout = block;
          }
          y += geometry.height + .2;
        } else if (block.type === 'center' || block.type === 'fit') y = stack(block.blocks, x, y, w, y + available, block.type === 'center' ? 'center' : align);
        else if (block.type === 'video') {
          const size = videoBox(block, w, available);
          elements.push({ ...block, ...size, x, y });
          y += size.h + .2;
        }
        else if (block.type === 'thinking-map') {
          const geometry = mapBox(block, w, available - .2), h = geometry.h / 96;
          if (geometry.crowded) warnings.push('Some Circle Map labels extend below the circle. Make more room or shorten them to fit.');
          if (geometry.dimensionWarning) warnings.push(geometry.dimensionWarning);
          if (geometry.tooNarrow) warnings.push(thinkingMap.widthWarnings[block.map.kind]);
          if (geometry.w > w * 96 + 1) warnings.push('Content extends beyond the map column. Increase its width.');
          elements.push({ ...block, x, y, w, h, geometry });
          y += h + .2;
        }
        else if (block.type === 'image') { const box = mediaBox(block, w, available); elements.push({ ...block, x: x + (w - box.w) * {left:0,center:.5,right:1}[block.mediaAlign || 'center'], y, maxWidth:w, ...box }); y += box.h + .2; }
        else if (block.type === 'table') { const h = estimate([block], w) - .22; elements.push({ ...block, x, y, w, h, fontSize: 19 * scale }); y += h + .22; }
        else {
          const size = fontSize(block), markerWidth = block.bullet ? Math.max(.28, block.bullet.length * .17) : 0;
          const indent = block.bullet ? markerWidth + .09 + (block.depth || 0) * .22 : 0;
          if (block.bullet && (!list || list.sourceId !== block.listId)) {
            list = { x, y, w, h: 0, items: [], sourceId: block.listId, id: lists.length }; lists.push(list);
          }
          const props = { bold: !!block.heading, heading: block.heading, flowAlignment: block.flowAlignment, code: !!block.code, align, ...(block.bullet ? { listId: list.id } : {}) };
          props.sourceStart = block.sourceStart; props.sourceEnd = block.sourceEnd; props.insertAfterLine = block.insertAfterLine;
          if (block.bullet) addText([{ text: block.bullet }], x + (block.depth || 0) * .22, y, markerWidth, size, { bulletMarker: true, listId: list.id, sourceStart: block.sourceStart, sourceEnd: block.sourceEnd });
          const h = addText(block.runs, x + indent, y, Math.max(.2, w - indent), size, props);
          if (block.bullet) { list.items.push({ ...block, ...props, y, h, indent, fontSize: size }); list.h = y + h - list.y; }
          y += h + .16;
        }
      }
      if (y > bottom + .02) warnings.push('Content extends beyond the slide. Shorten it or add another slide.');
      return y;
    }
    let top = margin;
    if (slide.title.length) top += addText(slide.title, margin, top, width - margin * 2, 34 * scale, { bold: true, heading: 1, align: slide.titleAlign, flowAlignment: slide.titleAlignmentBlock, color: theme.accent, ...slide.titleSource }) + .3;
    stack(slide.blocks, margin, top, width - margin * 2);
    for (const block of specialBlocks.filter(block => block.type === 'positioned-text')) {
      const x = block.x / 100 * width, y = block.y / 100 * height, w = block.width / 100 * width;
      const h = addText(block.runs, x, y, w, block.size * scale, { ...block, type: 'text', x, y, w, positioned: true, color: block.color, fontSize: block.size * scale, letterSpacing: block.letterSpacing * scale });
      if (x + w > width + .01 || y + h > height + .01) warnings.push('Content extends beyond the slide. Move or resize the positioned text, reduce its size, or use :::fit.');
    }
    if (!background && !slide.footer) elements.push({ type: 'text', runs: [{ text: String(index + 1) }], x: width - 1, y: 7.12, w: .4, h: .2, fontSize: 11, color: theme.muted, footer: true });
    if (footer) {
      const y = height - footerHeight, padding = footerPadding, children = footer.blocks;
      if (footer.background) elements.push({ type: 'shape', x: 0, y, w: width, h: footerHeight, color: footer.background, opacity: 100, footer: true });
      const gap = footerGap, cell = footerCell, available = footerHeight - 2 * padding;
      for (const [n, block] of children.entries()) {
        const x = margin + n * (cell + gap);
        if (block.type === 'image') {
          const dimensions = imageDimensions.get(block.src), ratio = block.qrSvg ? 1 : dimensions ? dimensions.width / dimensions.height : 1.5;
          const w = Math.min(cell, available * ratio), h = w / ratio;
          elements.push({ ...block, x: x + (cell - w) * ({ left: 0, center: .5, right: 1 }[footer.align]), y: y + (footerHeight - h) / 2, w, h, footer: true });
        } else {
          const size = footer.size;
          const h = textHeight(block.runs, cell, size);
          if (h > available) warnings.push('Footer text does not fit on the slide. Shorten the text or reduce its size.');
          elements.push({ ...block, x, y: y + Math.max(padding, (footerHeight - h) / 2), w: cell, h, fontSize: size, color: footer.color || theme.muted, align: footer.align, footer: true });
        }
      }
    }
    return { width, height, theme, elements, lists, textScale: scale, warnings: [...new Set(warnings)], overflow: warnings.some(warning => warning.startsWith('Content extends beyond')) };
  }
  function scene(deck, index, imageDimensions) {
    let result = layoutScene(deck, index, 1, imageDimensions);
    if (deck.slides[index].fit) {
      for (let percent = 95; result.overflow && percent >= 65; percent -= 5) result = layoutScene(deck, index, percent / 100, imageDimensions);
      if (result.overflow) result.warnings.push('Text has reached the minimum fit size. Use columns, shorten it, or add another slide.');
    }
    return result;
  }
  // Move complete source chunks, using parser boundaries so separators inside
  // fenced code and teacher notes stay attached to their slide.
  function reorderEdit(text, from, to) {
    const deck=parse(text),count=deck.slides.length;
    if(!deck.enabled || !Number.isInteger(from) || !Number.isInteger(to) || from<0 || to<0 || from>=count || to>=count || from===to || deck.warnings.some(warning=>warning.includes('missing their closing')))return null;
    const rows=text.split('\n'),offset=line=>Math.min(text.length,rows.slice(0,line).reduce((sum,row)=>sum+row.length+1,0));
    const start=offset(deck.slides[0].startLine),eol=text.includes('\r\n')?'\r\n':'\n';
    const chunks=deck.slides.map(slide=>text.slice(offset(slide.startLine),offset(slide.endLine)));
    const [moved]=chunks.splice(from,1);chunks.splice(to,0,moved);
    let body=chunks.map((chunk,index)=>index<chunks.length-1 && !chunk.endsWith('\n')?chunk+eol:chunk).join('---'+eol);
    // An initial empty slide needs its own opening separator; otherwise the
    // parser treats its whitespace as the gap after document metadata.
    if(parse(text.slice(0,start)+body).slides.length<count)body='---'+eol+body;
    return {start,end:text.length,text:body,index:to};
  }
  function duplicateEdit(text, index) {
    const deck = parse(text);
    if (!deck.enabled || !Number.isInteger(index) || !deck.slides[index] || deck.warnings.some(warning => warning.includes('missing their closing'))) return null;
    const rows = text.split('\n'), offset = line => Math.min(text.length, rows.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0));
    const start = offset(deck.slides[0].startLine), eol = text.includes('\r\n') ? '\r\n' : '\n';
    const chunks = deck.slides.map(slide => text.slice(offset(slide.startLine), offset(slide.endLine)));
    chunks.splice(index + 1, 0, chunks[index]);
    let body = chunks.map((chunk, i) => i < chunks.length - 1 && !chunk.endsWith('\n') ? chunk + eol : chunk).join('---' + eol);
    if (parse(text.slice(0, start) + body).slides.length < chunks.length) body = '---' + eol + body;
    return { start, end: text.length, text: body, index: index + 1 };
  }
  function deleteEdit(text, index) {
    const deck = parse(text);
    if (!deck.enabled || !Number.isInteger(index) || !deck.slides[index] || deck.warnings.some(warning => warning.includes('missing their closing'))) return null;
    const rows = text.split('\n'), offset = line => Math.min(text.length, rows.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0));
    const start = offset(deck.slides[0].startLine), eol = text.includes('\r\n') ? '\r\n' : '\n';
    const chunks = deck.slides.map(slide => text.slice(offset(slide.startLine), offset(slide.endLine)));
    chunks.splice(index, 1);
    let body = chunks.map((chunk, i) => i < chunks.length - 1 && !chunk.endsWith('\n') ? chunk + eol : chunk).join('---' + eol);
    if (chunks.length && parse(text.slice(0, start) + body).slides.length < chunks.length) body = '---' + eol + body;
    if (text.slice(start) === body) return null;
    return { start, end: text.length, text: body, index: Math.min(index, Math.max(0, chunks.length - 1)) };
  }
  // An explicit source edit, never an invisible layout change. Only uncomplicated
  // one-image slides qualify; manual columns, backgrounds and overlays stay intact.
  function imageTextEdit(text, index, imageDimensions = new Map()) {
    const deck=parse(text), slide=deck.slides[index];
    if(!deck.enabled || !slide || slide.warnings.length || !slide.blocks.every(block=>['text','image'].includes(block.type)))return null;
    const images=slide.blocks.filter(block=>block.type==='image');
    if(images.length!==1 || images[0].qrSvg || !slide.blocks.some(block=>block.type==='text'))return null;
    const image=images[0], lines=text.split(/\r?\n/), picture=lines.slice(image.sourceStart,image.sourceEnd).join('\n').trim();
    if(image.sourceEnd!==image.sourceStart+1 || !/^!\[[^\]]*\]\([^\n]+\)(?:\{[^}]*\})?$/.test(picture))return null;
    const title=slide.titleSource?lines.slice(slide.titleAlignmentBlock?.sourceStart ?? slide.titleSource.sourceStart,slide.titleAlignmentBlock?.sourceEnd ?? slide.titleSource.sourceEnd).join('\n'):'';
    const content=[],notes=[];let inNotes=false, fence=null;
    for(let line=slide.startLine;line<slide.endLine;line++){
      const value=lines[line];
      if(inNotes){notes.push(value);if(/^:::\s*$/.test(value))inNotes=false;continue;}
      const code=value.match(/^ {0,3}(`{3,}|~{3,})/);
      if(code){if(!fence)fence=code[1];else if(code[1][0]===fence[0]&&code[1].length>=fence.length)fence=null;}
      if(!fence && !code && /^:::notes\s*$/.test(value)){inNotes=true;notes.push(value);continue;}
      if(line===image.sourceStart || (slide.titleSource && line>=(slide.titleAlignmentBlock?.sourceStart ?? slide.titleSource.sourceStart) && line<(slide.titleAlignmentBlock?.sourceEnd ?? slide.titleSource.sourceEnd)))continue;
      content.push(value);
    }
    if(inNotes)return null;
    let body=content.join('\n').trim();
    if(slide.fit)body=body.replace(/^:::fit\s*\n/,'').replace(/\n:::\s*$/,'').trim();
    if(!body)return null;
    const offset=line=>Math.min(text.length,lines.slice(0,line).reduce((sum,value)=>sum+value.length+(text.includes('\r\n')?2:1),0));
    const start=offset(slide.startLine),end=offset(slide.endLine),eol=text.includes('\r\n')?'\r\n':'\n';
    const dimensions=imageDimensions.get(image.src),ratio=dimensions?dimensions.width/dimensions.height:1.5;
    const length=plain(slide.blocks.filter(block=>block.type==='text').flatMap(block=>block.runs)).length;
    const preferred=length>420?'2/3,1/3':length>220 || ratio<.85?'3/5,2/5':length<100 && ratio>1.8?'2/5,3/5':'1/2,1/2';
    const widths=[preferred,...['1/2,1/2','3/5,2/5','2/3,1/3','2/5,3/5'].filter(value=>value!==preferred)];
    let best=null;
    for(const [rank,width] of widths.entries()){
      let value=(title?title+'\n\n':'')+':::columns widths='+width+'\n:::column\n'+body+'\n\n:::column\n'+picture+'\n:::';
      if(slide.fit)value=':::fit\n'+value+'\n:::';
      value+=(notes.length?'\n\n'+notes.join('\n'):'')+'\n\n';
      value=value.replace(/\n/g,eol);
      const proposed=parse(text.slice(0,start)+value+text.slice(end)),layout=scene(proposed,index,imageDimensions);
      const overflow=Math.max(0,...layout.elements.filter(element=>!element.footer).map(element=>element.y+element.h-6.96));
      const score=overflow*1000+(layout.overflow?100:0)+rank;
      if(!best || score<best.score)best={start,end,text:value,score};
    }
    return best && {start:best.start,end:best.end,text:best.text};
  }
  // Return a source edit for one slide, preserving other slides and private notes.
  function overflowEdit(text, index, action) {
    if(action==='columns'){const smart=imageTextEdit(text,index);if(smart)return smart;}
    const deck = parse(text), slide = deck.slides[index];
    if (!deck.enabled || !slide || !['fit', 'columns'].includes(action)) return null;
    const positioned = blocks => blocks.some(block => ['background', 'positioned-text', 'footer'].includes(block.type) || (block.blocks && positioned(block.blocks)) || (block.columns && block.columns.some(positioned)));
    if (action === 'columns' && positioned(slide.blocks)) return null;
    const lines = text.split('\n'), offset = line => lines.slice(0, line).reduce((sum, value) => sum + value.length + 1, 0);
    const start = Math.min(text.length, offset(slide.startLine)), end = Math.min(text.length, offset(slide.endLine));
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const content = [], notes = []; let fence = null, inNotes = false;
    for (const line of text.slice(start, end).split(/\r?\n/)) {
      if (inNotes) { notes.push(line); if (/^:::\s*$/.test(line)) inNotes = false; continue; }
      const code = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (code) { if (!fence) fence = code[1]; else if (code[1][0] === fence[0] && code[1].length >= fence.length) fence = null; }
      if (!fence && /^:::notes\s*$/.test(line)) { inNotes = true; notes.push(line); } else content.push(line);
    }
    // Do not rewrite an incomplete notes block or a malformed content block.
    if (inNotes || slide.warnings.length) return null;
    let body = content.join('\n').trim();
    if (slide.fit) body = body.replace(/^:::fit\s*\n/, '').replace(/\n:::\s*$/, '').trim();
    if (action === 'fit') {
      if (slide.fit) return null;
    } else {
      const containsColumns = blocks => blocks.some(block => ['columns', 'list-layout'].includes(block.type) || (block.blocks && containsColumns(block.blocks)));
      if (containsColumns(slide.blocks)) return null;
      // Only split at top-level Markdown blocks or direct list items. Keep fenced
      // code, tables, nested lists and ::: groups intact.
      function boundaries(value) {
        const rows = value.split('\n'), safe = []; let depth = 0, codeFence = null;
        for (const [n, row] of rows.entries()) {
          safe[n] = depth === 0 && !codeFence && !/^:::\s*$/.test(row);
          const code = row.match(/^ {0,3}(`{3,}|~{3,})/);
          if (code) { if (!codeFence) codeFence = code[1]; else if (code[1][0] === codeFence[0] && code[1].length >= codeFence.length) codeFence = null; }
          if (!codeFence && !code) { if (/^:::\s*$/.test(row)) depth--; else if (/^:::\w/.test(row)) depth++; }
        }
        const tokens = markdown.parse(value, {});
        return { rows, safe, tokens, at: line => rows.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) };
      }
      let data = boundaries(body), title = '';
      const heading = data.tokens.find(token => token.type === 'heading_open' && token.tag === 'h1' && token.level === 0 && data.safe[token.map[0]]);
      if (heading) {
        title = data.rows.slice(...heading.map).join('\n');
        body = [...data.rows.slice(0, heading.map[0]), ...data.rows.slice(heading.map[1])].join('\n').trim();
      }
      data = boundaries(body);
      const candidates = [...new Set(data.tokens.filter(token => token.map && data.safe[token.map[0]] &&
        ((token.level === 0 && /^(heading_open|paragraph_open|fence|code_block|table_open|bullet_list_open|ordered_list_open)$/.test(token.type)) || (token.type === 'list_item_open' && token.level === 1)))
        .map(token => data.at(token.map[0])))].filter(position => body.slice(0, position).trim() && body.slice(position).trim() &&
          !data.tokens.some(token => token.type === 'heading_open' && data.at(token.map[1]) <= position && !body.slice(data.at(token.map[1]), position).trim()));
      if (!candidates.length) return null;
      const split = candidates.sort((a, b) => Math.abs(a - body.length / 2) - Math.abs(b - body.length / 2))[0];
      body = (title ? title + '\n\n' : '') + ':::columns\n:::column\n' + body.slice(0, split).trim() + '\n\n:::column\n' + body.slice(split).trim() + '\n:::';
    }
    if (slide.fit || action === 'fit') body = ':::fit\n' + body + '\n:::';
    return { start, end, text: (body + (notes.length ? '\n\n' + notes.join('\n') : '') + '\n\n').replace(/\n/g, eol) };
  }
  function positionEdit(text, sourceLine, values) {
    const lines = text.split('\n'), line = lines[sourceLine];
    if (!line || !/^:::text(?:\s|$)/.test(line)) return null;
    let replacement = line.replace(/\r$/, '');
    for (const [key, value] of Object.entries(values)) {
      if (!textOptions.includes(key) || /\s/.test(String(value))) return null;
      const percent = ['x', 'y', 'width'].includes(key);
      if (percent && (!Number.isFinite(value) || value < (key === 'width' ? 1 : 0) || value > 100)) return null;
      if (key === 'size' && (!Number.isFinite(value) || value < 8 || value > 144)) return null;
      if (!percent && key !== 'size') { const warnings = []; blockOptions('text', `${key}=${value}`, warnings); if (warnings.length) return null; }
      const attribute = `${key}=${percent ? Math.round(value * 10) / 10 + '%' : value}`, pattern = new RegExp(`(^|\\s)${key}=\\S+`);
      replacement = pattern.test(replacement) ? replacement.replace(pattern, (_, space) => space + attribute) : replacement.trimEnd() + ' ' + attribute;
    }
    const start = lines.slice(0, sourceLine).reduce((sum, line) => sum + line.length + 1, 0);
    return { start, end: start + line.length, text: replacement + (line.endsWith('\r') ? '\r' : '') };
  }
  function mediaSource(text, element) {
    const lines = text.split('\n'), start = lines.slice(0, element.sourceStart).reduce((sum, line) => sum + line.length + 1, 0);
    const end = Math.min(text.length, start + lines.slice(element.sourceStart, element.sourceEnd).join('\n').length);
    return { start, end };
  }
  function qrUrlEdit(text, element, value) {
    const { url, error } = qr.validatedUrl(value);
    if (!element.qrSvg || error || /[\s\[\]]/.test(url)) return null;
    const { start, end } = mediaSource(text, element);
    const original = text.slice(start, end);
    if (!/^\s*\[qr:[^\]\r\n]*\]/i.test(original)) return null;
    const replacement = original.replace(/^(\s*\[qr:)[^\]\r\n]*\]/i, (_, prefix) => prefix + url + ']');
    return { start, end, text: replacement };
  }
  function mediaEdit(text, element, width) {
    if (!Number.isFinite(width) || width < .1 || width > 40 || element.background) return null;
    const { start, end } = mediaSource(text, element);
    let occurrence = 0;
    const pattern = element.qrSvg ? /(\[qr:[^\]]*\])(?:\{([^}]*)\})?/gi : /(!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))(?:\{([^}]*)\})?/g;
    const replacement = text.slice(start, end).replace(pattern, (match, media, attributes = '') => {
      if (occurrence++ !== (element.mediaOccurrence || 0)) return match;
      const retained = attributes.split(/\s+/).filter(value => value && !/^(width|height)=/i.test(value));
      return media + '{' + [...retained, `width=${Math.round(width * 100) / 100}in`].join(' ') + '}';
    });
    return replacement === text.slice(start, end) ? null : { start, end, text: replacement };
  }
  function movableTextEdit(text, element, scene, position = {}) {
    if (element.type !== 'text' || element.footer || element.positioned || element.listLayout || !Number.isInteger(element.sourceStart)) return null;
    if(element.listId !== undefined){const list=scene.lists[element.listId];element={...element,...list,sourceStart:Math.min(...list.items.map(item=>item.sourceStart)),sourceEnd:Math.max(...list.items.map(item=>item.sourceEnd)),fontSize:list.items[0].fontSize};}
    const lines = text.split('\n'), start = lines.slice(0, element.sourceStart).reduce((sum, line) => sum + line.length + 1, 0), end = Math.min(text.length, start + lines.slice(element.sourceStart, element.sourceEnd).join('\n').length);
    const percent = value => Math.round(value * 1000) / 10;
    const x = position.x ?? percent(element.x / scene.width);
    const y = position.y ?? percent(element.y / scene.height);
    const width = position.width ?? percent(element.w / scene.width);
    const align = element.align && element.align !== 'left' ? ` align=${element.align}` : '';
    return { start, end, text: `:::text x=${x}% y=${y}% width=${width}% size=${Math.max(8, Math.min(144, Math.round(element.fontSize / scene.textScale)))} color=#${element.color}${align}\n${text.slice(start, end)}\n:::` };
  }
  function backgroundEdit(text, element, values) {
    const lines = text.split('\n'), line = lines[element.blockStart];
    if (!element.background || !line || !/^:::background(?:\s|$)/.test(line)) return null;
    const start = lines.slice(0, element.blockStart).reduce((sum, line) => sum + line.length + 1, 0);
    const end = Math.min(text.length, lines.slice(0, element.blockEnd).reduce((sum, line) => sum + line.length + 1, 0));
    if (values.remove === true) return { start, end, text: '' };
    let replacement = text.slice(start, end), opening = line;
    for (const [key, value] of Object.entries(values)) {
      if (key === 'imagePath') {
        if (typeof value !== 'string' || !value.trim() || /[\r\n\0]|^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(value.trim())) return null;
        const path = value.trim().replace(/[\s()]/g, character => encodeURIComponent(character));
        replacement = replacement.replace(/(!\[[^\]]*\]\()[^)\s]+/, (_, prefix) => prefix + path); continue;
      }
      if (!['position', 'overlay', 'opacity'].includes(key)) return null;
      const warnings = []; blockOptions('background', `${key}=${value}`, warnings); if (warnings.length) return null;
      const pattern = new RegExp(`(^|\\s)${key}=\\S+`), attribute = `${key}=${value}`;
      opening = pattern.test(opening) ? opening.replace(pattern, (_, space) => space + attribute) : opening.trimEnd() + ' ' + attribute;
    }
    return { start, end, text: opening + replacement.slice(line.length) };
  }
  function listLayoutEdit(text, block, values) {
    const lines = text.split('\n'), line = lines[block.sourceStart];
    if (!/^:::list(?:\s|$)/.test(line || '')) return null;
    let opening = line.replace(/\r$/, '');
    const changes = { ...values };
    if (Object.hasOwn(changes, 'columns')) {
      const count = changes.columns === '' ? 1 : Number(changes.columns);
      if (!Number.isInteger(count) || count < 1 || count > 4) return null;
      if (block.customWidths?.includes(',') && !Object.hasOwn(changes, 'widths')) changes.widths = Array.from({ length: count }, (_, n) => block.customWidths.split(',')[n] || '2in').join(',');
    }
    if (/(?:^|\s)layout=\S+/.test(opening)) {
      opening = opening.replace(/\s+layout=\S+/g, '');
      if (!/(?:^|\s)columns=/.test(opening)) opening += ` columns=${block.columnCount}`;
    }
    for (const [key, value] of Object.entries(changes)) {
      if (!['columns', 'widths', 'align', 'number-color', 'number-size', 'gap'].includes(key) || /\s/.test(String(value))) return null;
      const pattern = new RegExp(`(^|\\s)${key}=\\S+`, 'g');
      if (value === '') opening = opening.replace(pattern, '');
      else if (pattern.test(opening)) { pattern.lastIndex = 0; opening = opening.replace(pattern, (_, space) => `${space}${key}=${value}`); }
      else opening += ` ${key}=${value}`;
    }
    const warnings = []; listOptions(opening.replace(/^:::list\s*/, ''), warnings);
    if (warnings.length) return null;
    const start = lines.slice(0, block.sourceStart).reduce((sum, row) => sum + row.length + 1, 0);
    return { start, end: start + line.length, text: opening + (line.endsWith('\r') ? '\r' : '') };
  }
  function headingAlignmentEdit(text, element, align) {
    if (element.type !== 'text' || !element.heading || element.positioned || element.footer || element.listLayout || element.listId !== undefined || !['left', 'center'].includes(align) || !Number.isInteger(element.sourceStart)) return null;
    if ((element.align || 'left') === align) return null;
    const lines = text.split('\n'), offset = line => Math.min(text.length, lines.slice(0, line).reduce((sum, row) => sum + row.length + 1, 0));
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    if (align === 'left') {
      const wrapper = element.flowAlignment;
      if (!wrapper || !/^:::center\s*$/.test(lines[wrapper.sourceStart] || '') || !/^:::\s*$/.test(lines[wrapper.sourceEnd - 1] || '')) return null;
      return { start: offset(wrapper.sourceStart), end: offset(wrapper.sourceEnd), text: text.slice(offset(element.sourceStart), offset(element.sourceEnd)) };
    }
    const start = offset(element.sourceStart), end = offset(element.sourceEnd), heading = text.slice(start, end), trailing = heading.endsWith('\n');
    return { start, end, text: ':::center' + eol + (trailing ? heading : heading + eol) + ':::' + (trailing ? eol : '') };
  }
  function listTypeEdit(text, block, ordered) {
    if (typeof ordered !== 'boolean' || block.items[0]?.ordered === ordered) return null;
    const lines = text.split('\n');
    if (!/^:::list(?:\s|$)/.test(lines[block.sourceStart] || '') || !/^:::\s*$/.test(lines[block.sourceEnd - 1] || '')) return null;
    const width = value => [...value].reduce((column, char) => column + (char === '\t' ? 4 - column % 4 : 1), 0);
    const contentIndent = (prefix, spacing) => {
      const end = width(prefix), gap = width(prefix + spacing) - end;
      return end + (gap > 4 ? 1 : gap);
    };
    for (const [n, item] of block.items.entries()) {
      const first = lines[item.sourceStart], cr = first.endsWith('\r') ? '\r' : '';
      const match = first.replace(/\r$/, '').match(/^( {0,3})(\d{1,9}[.)]|[-+*])([ \t]+|$)(.*)$/);
      if (!match) return null;
      const marker = ordered ? `${n + 1}.` : '-', spacing = match[3] || ' ', oldIndent = contentIndent(match[1] + match[2], spacing), newIndent = contentIndent(match[1] + marker, spacing);
      lines[item.sourceStart] = match[1] + marker + spacing + match[4] + cr;
      for (let row = item.sourceStart + 1; row < item.sourceEnd; row++) {
        const leading = lines[row]?.match(/^[ \t]*/)?.[0] || '';
        if (!lines[row]?.trim() || width(leading) < oldIndent) continue;
        lines[row] = ' '.repeat(newIndent + width(leading) - oldIndent) + lines[row].slice(leading.length);
      }
    }
    const start = text.split('\n').slice(0, block.sourceStart).reduce((sum, row) => sum + row.length + 1, 0);
    const end = Math.min(text.length, text.split('\n').slice(0, block.sourceEnd).reduce((sum, row) => sum + row.length + 1, 0));
    return { start, end, text: lines.slice(block.sourceStart, block.sourceEnd).join('\n') + (end > start && text[end - 1] === '\n' ? '\n' : '') };
  }
  function footerInsertionEdit(text, index) {
    const deck = parse(text), slide = deck.slides[index];
    if (!deck.enabled || !slide || slide.footer || deck.warnings.length || slide.warnings.length) return null;
    const start = Math.min(text.length, text.split('\n').slice(0, slide.endLine).reduce((sum, line) => sum + line.length + 1, 0));
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    return { start, end: start, text: eol + [':::footer height=0.65 size=16', 'Footer text', ':::', ''].join(eol) + eol };
  }
  function footerEdit(text, element, values) {
    const lines = text.split('\n'), line = lines[element.sourceStart];
    if (!/^:::footer(?:\s|$)/.test(line || '')) return null;
    let opening = line.replace(/\r$/, '');
    for (const [key, value] of Object.entries(values)) {
      if (!['height','size','color','background','padding','gap','persist','hidden','overlay','align'].includes(key) || /\s/.test(String(value))) return null;
      const warnings = [];
      if (value !== '') footerOptions(`${key}=${value}`, warnings);
      if (warnings.length) return null;
      const pattern = new RegExp(`(^|\\s)${key}=\\S+`);
      opening = opening.replace(pattern, '');
      if (value !== '') opening += ` ${key}=${value}`;
    }
    const start = lines.slice(0, element.sourceStart).reduce((sum, row) => sum + row.length + 1, 0);
    return { start, end: start + line.length, text: opening + (line.endsWith('\r') ? '\r' : '') };
  }
  function setting(text, key, value) {
    const meta = metadata(text); if (!meta.enabled || !['theme', 'aspect'].includes(key)) return text;
    const lines = meta.prefix.split(/\r?\n/); const index = lines.findIndex(line => new RegExp(`^${key}\\s*:`).test(line));
    if (index >= 0) lines[index] = `${key}: ${value}`; else lines.splice(lines.map(line => line.trim()).lastIndexOf('---'), 0, `${key}: ${value}`);
    return lines.join('\n') + text.slice(meta.prefix.length);
  }
  const starter = '---\ntype: slides\ntheme: classroom\naspect: 16:9\n---\n\n# New lesson\n\nA short introduction to today’s learning.\n\n---\n\n# Investigate\n\n- Observe the example.\n- Test one idea.\n- Record your evidence.\n\n:::notes\nMaterials and teacher reminders go here.\n:::\n\n---\n\n# Reflect\n\nWhat changed your thinking today?\n';
  return { metadata, parse, scene, reorderEdit, duplicateEdit, deleteEdit, imageTextEdit, overflowEdit, positionEdit, mediaEdit, qrUrlEdit, movableTextEdit, backgroundEdit, footerInsertionEdit, footerEdit, listLayoutEdit, listTypeEdit, headingAlignmentEdit, setting, themes, starter, plain, blocksFromMarkdown, letterSpacingLimit };
});
