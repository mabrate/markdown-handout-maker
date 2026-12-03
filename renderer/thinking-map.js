(function (root, factory) {
  const api = typeof module === 'object'
    ? factory(require('./media-sizing'), require('./vendor/markdown-it.min.js'))
    : factory(root.HandoutMediaSizing, root.markdownit);
  if (typeof module === 'object') module.exports = api;
  else root.HandoutThinkingMap = api;
})(typeof globalThis === 'object' ? globalThis : this, function (mediaSizing, MarkdownIt) {
  'use strict';

  const { lengthInches } = mediaSizing;
  const inline = new MarkdownIt({ html: false }).disable(['image', 'emphasis', 'strikethrough']);
  const opening = /^ {0,3}:::thinking-map[ \t]+(circle|flow|tree)(?:[ \t]+([^\r\n]+?))?[ \t\r]*$/;
  const close = /^ {0,3}:::[ \t\r]*$/;
  const rowBreak = /^ {0,3}:::row-break$/;
  const rowBreakWarning = 'Place :::row-break between numbered stages.';
  const widthWarnings = {
    flow: 'Flow Map boxes are too narrow. Use fewer stages per row or a wider layout.',
    tree: 'Tree Map labels have too little space. Use a wider layout or fewer levels.'
  };
  const optionNames = {
    flow: ['stages-per-row', 'stage-height', 'substep-height'],
    circle: ['inner-diameter', 'outer-diameter', 'frame-width', 'frame-height'],
    tree: []
  };
  const names = { circle: 'Circle Map', flow: 'Flow Map', tree: 'Tree Map' };
  function blank(kind) {
    if (kind === 'circle') return { kind, options: {}, topic: '', ideas: [], frame: null };
    if (kind === 'tree') return {
      kind, options: {}, topic: '',
      categories: Array.from({ length: 3 }, () => ({
        text: '', children: Array.from({ length: 3 }, () => ({ text: '', children: [] }))
      }))
    };
    return { kind, options: {}, stages: Array.from({ length: 3 }, () => ({ text: '', details: [] })) };
  }
  const heightInPixels = value => lengthInches(value) * 96;

  function optionError(key, value) {
    if (key === 'stages-per-row') {
      return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
        ? '' : 'Use a positive whole number for stages per row.';
    }
    const pixels = heightInPixels(value);
    return pixels > 0 && Number.isFinite(pixels) ? '' : 'Use a positive size with a unit such as 0.8in or 2cm.';
  }

  function circleSizeError(options) {
    const inner = heightInPixels(options['inner-diameter']), outer = heightInPixels(options['outer-diameter']);
    return outer && inner >= outer ? 'The inner diameter must be smaller than the outer diameter.' : '';
  }

  function read(lines, start) {
    const marker = opening.exec(lines[start]);
    if (!marker) return null;
    const kind = marker[1], map = blank(kind), warnings = [];
    const attributes = marker[2]?.trim().split(/\s+/).filter(Boolean) || [];
    if (kind === 'flow') map.stages = [];
    if (kind === 'tree') map.categories = [];
    for (const attribute of attributes) {
      const [key, value = ''] = attribute.split(/=(.*)/, 2);
      const error = optionNames[kind].includes(key) ? optionError(key, value) : `Unknown ${names[kind]} option “${key}”.`;
      if (error) warnings.push(error);
      else map.options[key] = value;
    }
    let end = start + 1, hasTopic = false, breakBefore = false;
    const ancestors = [];
    for (; end < lines.length; end++) {
      const line = lines[end].trimEnd();
      if (!line) continue;
      if (close.test(line)) {
        if (breakBefore) warnings.push(rowBreakWarning);
        if (kind === 'circle' && map.frame === null && (map.options['frame-width'] || map.options['frame-height'])) map.frame = '';
        return { map, end: end + 1, closed: true, warnings };
      }
      if (kind === 'circle') {
        const field = /^ {0,3}(topic|frame):[ \t]*(.*)$/.exec(line);
        const idea = /^ {0,3}[-+*](?:[ \t]+(.*)|$)/.exec(line);
        if (field?.[1] === 'topic' && !hasTopic) { map.topic = field[2]; hasTopic = true; }
        else if (field?.[1] === 'frame' && map.frame === null) map.frame = field[2];
        else if (idea) map.ideas.push(idea[1] || '');
        else break;
      } else if (kind === 'tree') {
        const topic = /^ {0,3}topic:[ \t]*(.*)$/.exec(line);
        if (topic && !hasTopic) { map.topic = topic[1]; hasTopic = true; continue; }
        const item = /^([ \t]*)[-+*](?:[ \t]+(.*)|$)/.exec(line);
        if (!item) break;
        const indent = item[1].replace(/\t/g, '    ').length;
        while (ancestors.length && ancestors.at(-1).indent >= indent) ancestors.pop();
        const node = { text: item[2] || '', children: [] };
        (ancestors.at(-1)?.node.children || map.categories).push(node);
        ancestors.push({ indent, node });
      } else {
        const stage = /^ {0,3}\d{1,9}[.)](?:[ \t]+(.*)|$)/.exec(line);
        const detail = /^(?: {2,}|\t)[-+*](?:[ \t]+(.*)|$)/.exec(line);
        if (rowBreak.test(line)) {
          if (!map.stages.length || breakBefore) warnings.push(rowBreakWarning);
          breakBefore = !!map.stages.length;
        } else if (stage) {
          map.stages.push({ text: stage[1] || '', details: [], ...(breakBefore ? { breakBefore } : {}) });
          breakBefore = false;
        } else if (detail && map.stages.length && !breakBefore) map.stages.at(-1).details.push(detail[1] || '');
        else break;
      }
    }
    return { map, end, closed: false, warnings };
  }

  function treeLines(nodes, indent = '') {
    return nodes.flatMap(node => [`${indent}- ${node.text}`, ...treeLines(node.children, indent + '  ')]);
  }

  function serialize(map) {
    const options = optionNames[map.kind].filter(key => map.options?.[key] && (map.frame !== null || !key.startsWith('frame-')))
      .map(key => `${key}=${map.options[key]}`);
    let lines;
    if (map.kind === 'circle') {
      lines = [`topic: ${map.topic}`, ...map.ideas.map(idea => `- ${idea}`), ...(map.frame === null ? [] : [`frame: ${map.frame}`])];
    } else if (map.kind === 'tree') {
      lines = [`topic: ${map.topic}`, ...treeLines(map.categories)];
    } else {
      lines = map.stages.flatMap(({ text, details, breakBefore }, index) => [
        ...(index && breakBefore ? [':::row-break'] : []),
        `${index + 1}. ${text}`, ...details.map(detail => `   - ${detail}`)
      ]);
    }
    return [[`:::thinking-map ${map.kind}`, ...options].join(' '), ...lines, ':::'].map(line => line.trimEnd()).join('\n');
  }

  const warning = 'Close the Thinking Map with :::. Use topic and idea bullets in a Circle Map, numbered stages in a Flow Map, or topic and indented categories and details in a Tree Map.';

  // Pre-wrap the same labels for SVG, PDF and editable PowerPoint text. Use
  // conservative character widths to leave room for the installed theme font.
  function textWidth(text, fontSize) {
    let units = 0;
    for (const char of text) {
      if (/\p{Mark}/u.test(char)) continue;
      units += /[ ilI.,'!:|]/.test(char) ? .34
        : /[ftjr]/.test(char) ? .42
        : /[MW@%&]/.test(char) ? 1.02
        : /[A-Z]/.test(char) ? .78
        : /[^\x00-\u024f]/.test(char) ? 1.08 : .59;
    }
    return units * fontSize;
  }

  function linkedRuns(text) {
    if (!/[<\[]/.test(text)) return [{ text }];
    const tokens = inline.parseInline(text, {})[0].children;
    if (!tokens.some(token => token.type === 'link_open')) return [{ text }];
    const runs = [];
    let href, insideLink = false;
    for (const token of tokens) {
      if (token.type === 'link_open') {
        const url = token.attrGet('href');
        href = /^(https?:\/\/|#)/i.test(url) ? url : undefined;
        insideLink = true;
      } else if (token.type === 'link_close') {
        href = undefined;
        insideLink = false;
      } else if (token.type === 'text') runs.push({ text: token.content, href });
      else if (token.type === 'code_inline') {
        runs.push({ text: insideLink ? token.content : token.markup + token.content + token.markup, href });
      } else if (token.type.endsWith('break')) runs.push({ text: ' ', href });
    }
    return runs;
  }

  function wrap(value, width, size) {
    const spans = [];
    let text = '';
    for (const run of linkedRuns(value)) {
      const normalized = run.text.replace(/\s+/g, ' ');
      const segment = text.endsWith(' ') && normalized.startsWith(' ') ? normalized.slice(1) : normalized;
      if (segment && run.href) spans.push({ start: text.length, end: text.length + segment.length, href: run.href });
      text += segment;
    }
    const lines = [];
    let line = '', start = 0, spanIndex = 0;
    function pushLine(splitsWord = false) {
      const end = start + line.length, runs = [];
      while (spanIndex < spans.length && spans[spanIndex].end <= start) spanIndex++;
      let at = start;
      for (let i = spanIndex; i < spans.length && spans[i].start < end; i++) {
        const span = spans[i], from = Math.max(at, span.start), to = Math.min(end, span.end);
        if (at < from) runs.push({ text: text.slice(at, from) });
        runs.push({ text: text.slice(from, to), href: span.href });
        at = to;
      }
      if (at < end) runs.push({ text: text.slice(at, end) });
      lines.push({ text: line, runs, splitsWord });
    }
    for (const { 0: word, index } of text.matchAll(/\S+/g)) {
      const candidate = line ? line + ' ' + word : word;
      if (textWidth(candidate, size) <= width) {
        if (!line) start = index;
        line = candidate;
        continue;
      }
      if (line) pushLine();
      line = '';
      start = index;
      for (const char of word) {
        if (line && textWidth(line + char, size) > width) { pushLine(true); start += line.length; line = ''; }
        line += char;
      }
    }
    if (line) pushLine();
    return lines;
  }

  const lineHeight = size => size * 1.22;

  function diagram(width) {
    const parts = [];
    return {
      w: width, parts,
      shape(type, x, y, w, h) { parts.push({ type, x, y, w, h }); },
      line(x1, y1, x2, y2, arrow = false, strokeWidth) {
        parts.push({ type: 'line', x1, y1, x2, y2, arrow, strokeWidth });
      },
      text(x, y, w, lines, size, align = 'center') {
        if (lines.length) parts.push({ type: 'text', x, y, w, h: lines.length * lineHeight(size),
          lines: lines.map(line => line.text), lineRuns: lines.map(line => line.runs), size, align });
      }
    };
  }

  function flowSubsteps(result, details, x, stageBottom, width, size, minimumHeight) {
    if (!details.length) return { bottom: stageBottom, tooNarrow: false };

    const gap = Math.min(size * .85, width / 6);
    const columns = Math.min(details.length, Math.max(2, Math.floor((width + gap) / (size * 5 + gap))));
    // Successive substep rows share a connector in the side gutter. It
    // passes the earlier boxes on its way to each row's horizontal branch.
    const inset = details.length > columns ? gap : 0;
    const connectorX = x + (inset ? inset / 3 : width / 2);
    const boxWidth = (width - inset - (columns - 1) * gap) / columns;
    const pad = Math.min(size * .6, boxWidth * .12);
    const pitch = boxWidth + gap;
    let bottom = stageBottom, branchY;
    for (let start = 0; start < details.length; start += columns) {
      const labels = details.slice(start, start + columns).map(text => wrap(text, boxWidth - 2 * pad, size));
      const height = labels.reduce((tallest, lines) => Math.max(tallest, lines.length * lineHeight(size) + pad), minimumHeight);
      const left = x + inset + (columns - labels.length) * pitch / 2;
      const firstCenter = left + boxWidth / 2, lastCenter = firstCenter + (labels.length - 1) * pitch;
      branchY = bottom + size * .62;
      const top = branchY + size * .68;
      const branchStart = Math.min(firstCenter, connectorX), branchEnd = Math.max(lastCenter, connectorX);
      if (branchEnd - branchStart > .001) result.line(branchStart, branchY, branchEnd, branchY);
      for (const [index, lines] of labels.entries()) {
        const boxX = left + index * pitch, center = firstCenter + index * pitch;
        result.line(center, branchY, center, top);
        result.shape('rect', boxX, top, boxWidth, height);
        result.text(boxX + pad, top + (height - lines.length * lineHeight(size)) / 2, boxWidth - 2 * pad, lines, size);
      }
      bottom = top + height;
    }
    result.line(connectorX, stageBottom, connectorX, branchY);
    return { bottom, tooNarrow: boxWidth < size * 4.5 };
  }

  function flowLayout(map, width, size) {
    const stages = map.stages.length ? map.stages : [{ text: '', details: [] }];
    const options = map.options || {};
    const result = diagram(width);
    const preferredGap = size * 2.1;
    const automatic = Math.max(1, Math.min(4, Math.floor((width - preferredGap * .22) / (size * 7 + preferredGap))));
    const limit = Number(options['stages-per-row']) || automatic;
    const rows = [];
    for (const stage of stages) {
      const row = rows.at(-1);
      if (!row || row.length >= limit || stage.breakBefore) rows.push([stage]);
      else row.push(stage);
    }
    const columns = rows.reduce((longest, row) => Math.max(longest, row.length), 1);
    const gap = Math.min(preferredGap, width / (columns * 3)), gutter = gap * .61;
    const inset = rows.length > 1 ? gutter : 1;
    const w = (width - 2 * inset - (columns - 1) * gap) / columns;
    const pad = Math.min(size * .6, w * .12);
    const detailSize = Math.max(12, size * .82);
    const minStageHeight = heightInPixels(options['stage-height']) || size * 2.9;
    const minDetailHeight = heightInPixels(options['substep-height']) || detailSize * 2;
    const rowGap = size * 1.35;
    let y = 1, previous, tooNarrow = w < size * 4.5;
    for (const [rowIndex, stagesInRow] of rows.entries()) {
      const backwards = rowIndex % 2 === 1;
      const row = stagesInRow.map(({ text, details }, index) => ({
        x: inset + (backwards ? columns - 1 - index : index) * (w + gap),
        lines: wrap(text, w - 2 * pad, size),
        details
      }));
      const h = row.reduce((height, stage) => Math.max(height, stage.lines.length * lineHeight(size) + 2 * pad), minStageHeight);
      const mid = y + h / 2;
      if (previous) {
        const edge = row[0].x + (backwards ? w : 0), offset = (backwards ? 1 : -1) * gutter * .75;
        const exitRail = previous.edge + offset, entryRail = edge + offset;
        result.line(previous.edge, previous.mid, exitRail, previous.mid);
        // A short row can end inside the grid. Move across the space between
        // rows, below every substep, before turning into the next stage.
        if (Math.abs(exitRail - entryRail) < .001) result.line(exitRail, previous.mid, exitRail, mid);
        else {
          const between = (previous.bottom + y) / 2;
          result.line(exitRail, previous.mid, exitRail, between);
          result.line(exitRail, between, entryRail, between);
          result.line(entryRail, between, entryRail, mid);
        }
        result.line(entryRail, mid, edge, mid, true);
      }
      let rowBottom = y + h;
      for (const [index, stage] of row.entries()) {
        const { x, lines, details } = stage;
        result.shape('rect', x, y, w, h);
        result.text(x + pad, y + (h - lines.length * lineHeight(size)) / 2, w - 2 * pad, lines, size);
        if (index > 0) {
          const x1 = backwards ? x + w + gap : x - gap, x2 = backwards ? x + w : x;
          result.line(x1, mid, x2, mid, true);
        }
        const substeps = flowSubsteps(result, details, x, y + h, w, detailSize, minDetailHeight);
        tooNarrow ||= substeps.tooNarrow;
        rowBottom = Math.max(rowBottom, substeps.bottom);
      }
      previous = { edge: row.at(-1).x + (backwards ? 0 : w), mid, bottom: rowBottom };
      y = rowBottom + rowGap;
    }
    return { w: width, h: y - rowGap + 1, parts: result.parts, tooNarrow };
  }

  function treeDetails(result, nodes, x, top, width, size, spacing) {
    if (!nodes.length) return { bottom: top, tooNarrow: false };
    const inset = Math.min(size * .58, width * .045);
    const indent = Math.min(size * 1.1, width * .2);
    const left = x + inset, labelWidth = width - 2 * inset;
    const clearance = size * .23;
    let bottom = top, tooNarrow = labelWidth < size * 3.5;
    for (const node of nodes) {
      const lines = wrap(node.text, labelWidth, size);
      const textHeight = lines.length * lineHeight(size);
      bottom += Math.max(spacing, textHeight + clearance + size * .25);
      result.text(left, bottom - textHeight - clearance, labelWidth, lines, size, 'left');
      result.line(left, bottom, left + labelWidth, bottom, false, 1);
      const nested = treeDetails(result, node.children, x + indent, bottom, width - indent, size, spacing);
      bottom = nested.bottom;
      tooNarrow ||= nested.tooNarrow;
    }
    return { bottom, tooNarrow };
  }

  function treeLayout(map, width, size) {
    const result = diagram(width), center = width / 2;
    // Use the worksheet's proportions as the starting point. Font fitting
    // also reduces the vertical gaps when a shorter page or slide needs room.
    const scale = Math.min(width / 615, size / 14);
    const topicSize = size * 1.15, topicWidth = Math.min(width - 2, Math.max(width * .55, size * 5));
    const topicLeft = center - topicWidth / 2, topic = wrap(map.topic, topicWidth, topicSize);
    const topicLine = Math.max(19 * scale, topic.length * lineHeight(topicSize) + size * .35);
    result.text(topicLeft, topicLine - topic.length * lineHeight(topicSize) - size * .18, topicWidth, topic, topicSize);
    result.line(topicLeft, topicLine, topicLeft + topicWidth, topicLine);
    if (!map.categories.length) return { w: width, h: topicLine + 1, parts: result.parts };

    const columns = Math.min(map.categories.length, 4, Math.max(1, Math.floor(width / (size * 8))));
    const wraps = map.categories.length > columns, railX = 1;
    const edgeMargin = Math.max(1, width * .012);
    const margin = wraps ? Math.max(edgeMargin, Math.min(size, width * .12)) : edgeMargin;
    const gap = Math.min(width * .072, width / (columns * 4));
    const columnWidth = (width - 2 * margin - (columns - 1) * gap) / columns;
    const pad = Math.min(size * .32, columnWidth * .08), detailSize = Math.max(12, size * .85);
    const firstBranch = topicLine + 47 * scale;
    const writingSpacing = Math.max(46.5 * scale, detailSize * 1.7);
    let bottom = topicLine, branchY, tooNarrow = columnWidth < size * 4.5;
    for (let start = 0; start < map.categories.length; start += columns) {
      const row = map.categories.slice(start, start + columns);
      const pitch = columnWidth + gap, left = margin + (columns - row.length) * pitch / 2;
      const labels = row.map(category => wrap(category.text, columnWidth - 2 * pad, size));
      branchY = start ? bottom + Math.max(size, 30 * scale) : firstBranch;
      const branchEnd = branchY + 55 * scale;
      const height = Math.max(38 * scale, ...labels.map(lines => lines.length * lineHeight(size) + size * .43));
      const underline = branchEnd + height;
      const firstCenter = left + columnWidth / 2, lastCenter = firstCenter + (row.length - 1) * pitch;
      const from = wraps ? railX : Math.min(firstCenter, center);
      const to = start ? lastCenter : Math.max(lastCenter, center);
      if (to - from > .001) result.line(from, branchY, to, branchY);
      bottom = underline;
      for (const [index, category] of row.entries()) {
        const x = left + index * pitch, categoryCenter = firstCenter + index * pitch, lines = labels[index];
        result.line(categoryCenter, branchY, categoryCenter, branchEnd);
        result.text(x + pad, underline - lines.length * lineHeight(size) - size * .13, columnWidth - 2 * pad, lines, size);
        result.line(x, underline, x + columnWidth, underline);
        const details = treeDetails(result, category.children, x, underline, columnWidth, detailSize, writingSpacing);
        tooNarrow ||= details.tooNarrow;
        bottom = Math.max(bottom, details.bottom);
      }
    }
    result.line(center, topicLine, center, firstBranch);
    if (wraps) result.line(railX, firstBranch, railX, branchY);
    return { w: width, h: bottom + 26 * scale, parts: result.parts, tooNarrow };
  }

  function circleLayout(map, width, maxHeight, size, smallest, target) {
    const options = map.options || {}, framed = map.frame !== null, pad = framed ? size * .75 : 1;
    const frameWidth = framed ? heightInPixels(options['frame-width']) || width - 2 : 0;
    const fixedFrameHeight = framed ? heightInPixels(options['frame-height']) : 0;
    const fixedOuter = heightInPixels(options['outer-diameter']), fixedInner = heightInPixels(options['inner-diameter']);
    const frame = framed ? wrap(map.frame, Math.max(1, frameWidth - 2 * pad), size) : [];
    const insetTop = pad + (framed ? 1 + Math.max(1, frame.length) * lineHeight(size) + pad * .5 : 0);
    const maxCircleWidth = Math.max(1, (framed ? frameWidth : width) - 2 * pad);
    const availableHeight = Math.min(maxHeight, fixedFrameHeight ? fixedFrameHeight + 1 : Infinity) - insetTop - pad;
    const autoDiameter = Math.min(target, Math.max(size * 9, availableHeight));
    const diameter = fixedOuter || Math.min(maxCircleWidth, Math.max(autoDiameter, fixedInner ? fixedInner + size * 4 : 0));
    const inner = fixedInner && fixedInner < diameter ? fixedInner : diameter * .36;
    const frameHeight = framed ? fixedFrameHeight || insetTop + diameter + pad - 1 : 0;
    const top = insetTop + (fixedFrameHeight ? Math.max(0, (availableHeight - diameter) / 2) : 0);
    const canvasWidth = Math.max(width, diameter + 2, framed ? frameWidth + 2 : 0);
    const result = diagram(canvasWidth);
    const x = (canvasWidth - diameter) / 2, center = diameter / 2;
    const mapBottom = Math.max(top + diameter + 1, framed ? frameHeight + 2 : 0);
    let dimensionWarning = circleSizeError(options);
    if (!dimensionWarning && fixedInner >= diameter) dimensionWarning = 'Increase the outer diameter or give the map more room for its inner circle.';
    if (!dimensionWarning && framed && (diameter + 2 * pad > frameWidth + .01 || insetTop + diameter + pad > frameHeight + 1.01)) {
      dimensionWarning = 'Increase the frame size to fit the outer circle and frame text.';
    }
    if (!dimensionWarning && canvasWidth > width + .01) dimensionWarning = 'The Circle Map is wider than the available space.';
    if (framed) {
      const left = (canvasWidth - frameWidth) / 2;
      result.shape('rect', left, 1, frameWidth, frameHeight);
      result.text(left + pad, 1 + pad, Math.max(1, frameWidth - 2 * pad), frame, size);
    }
    result.shape('ellipse', x, top, diameter, diameter);
    result.shape('ellipse', x + center - inner / 2, top + center - inner / 2, inner, inner);
    // Clip each placement area against the inner circle's bounding box.
    const innerEdge = (diameter - inner) / 2;
    const bandHeight = Math.max(0, Math.min(.184 * diameter, innerEdge - .133 * diameter));
    const sideWidth = Math.max(0, Math.min(.26 * diameter, innerEdge - .059 * diameter));
    const boxes = [
      [.20 * diameter, .108 * diameter, .60 * diameter, bandHeight],
      [.047 * diameter, .32 * diameter, sideWidth, .36 * diameter],
      [.953 * diameter - sideWidth, .32 * diameter, sideWidth, .36 * diameter],
      [.20 * diameter, .892 * diameter - bandHeight, .60 * diameter, bandHeight]
    ].map(([bx, by, w, h]) => ({ x: x + bx, y: top + by, w, h, entries: [], used: 0 }));
    const topicWidth = inner * (.30 / .36);
    let topicSize = size, topic = wrap(map.topic, topicWidth, topicSize);
    while (topicSize > smallest && topic.some(line => line.splitsWord)) {
      topicSize -= 2;
      topic = wrap(map.topic, topicWidth, topicSize);
    }
    const topicHeight = topic.length * lineHeight(topicSize);
    const extra = [];
    if (topicHeight > inner * (.19 / .36)) extra.push(map.topic);
    else result.text(x + (diameter - topicWidth) / 2, top + center - topicHeight / 2, topicWidth, topic, topicSize);
    let region = 0;
    const gap = size * .4;
    for (const idea of map.ideas.filter(Boolean)) {
      let placement;
      for (let offset = 0; offset < boxes.length; offset++) {
        const index = (region + offset) % boxes.length, box = boxes[index];
        if (box.w < size || box.h < lineHeight(size)) continue;
        const lines = wrap(idea, box.w, size);
        const height = lines.length * lineHeight(size);
        const space = box.used ? gap : 0;
        if (box.used + space + height > box.h) continue;
        const candidate = { index, box, lines, height, space };
        if (lines.some(line => line.splitsWord)) { placement ??= candidate; continue; }
        placement = candidate;
        break;
      }
      if (!placement) { extra.push(idea); continue; }
      const { index, box, lines, height, space } = placement;
      box.used += space + height;
      box.entries.push({ lines, height });
      region = (index + 1) % boxes.length;
    }
    for (const box of boxes) {
      let y = box.y + (box.h - box.used) / 2;
      for (const { lines, height } of box.entries) {
        result.text(box.x, y, box.w, lines, size);
        y += height + gap;
      }
    }
    let h = mapBottom;
    for (const label of extra) {
      const lines = wrap(label, canvasWidth - 2 * pad, size);
      result.text(pad, h + gap, canvasWidth - 2 * pad, lines, size);
      h += gap + lines.length * lineHeight(size);
    }
    return { w: canvasWidth, h, parts: result.parts, crowded: !!extra.length, dimensionWarning };
  }

  function layout(map, width, { maxHeight = Infinity, isSlide = false } = {}) {
    const largest = isSlide ? 24 : 16, smallest = isSlide ? 18 : 12;
    let geometry;
    for (let size = largest; size >= smallest; size -= 2) {
      if (map.kind === 'circle') geometry = circleLayout(map, width, maxHeight, size, smallest, isSlide ? 510 : 414);
      else if (map.kind === 'tree') geometry = treeLayout(map, width, size);
      else geometry = flowLayout(map, width, size);
      if (geometry.h <= maxHeight && !geometry.crowded && !geometry.tooNarrow && !geometry.dimensionWarning) break;
    }
    return geometry;
  }

  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const coord = value => Number(value.toFixed(3));

  function markup(geometry, kind, { links = true } = {}) {
    const { w, h, parts } = geometry;
    const shapes = parts.map(part => {
      const { type, x, y, w, h } = part;
      if (type === 'ellipse') return `<ellipse cx="${coord(x + w / 2)}" cy="${coord(y + h / 2)}" rx="${coord(w / 2)}" ry="${coord(h / 2)}"/>`;
      if (type === 'rect') return `<rect x="${coord(x)}" y="${coord(y)}" width="${coord(w)}" height="${coord(h)}"/>`;
      if (type === 'text') {
        const leftAligned = part.align === 'left', labelX = coord(leftAligned ? x : x + w / 2);
        const lines = part.lineRuns.map((runs, n) => {
          const label = runs.map(run => {
            const text = escape(run.text);
            if (!run.href) return text;
            return links ? `<a class="thinking-map-link" href="${escape(run.href)}"><tspan>${text}</tspan></a>`
              : `<tspan class="thinking-map-link">${text}</tspan>`;
          }).join('');
          return `<tspan x="${labelX}" y="${coord(y + (n + .5) * lineHeight(part.size))}">${label}</tspan>`;
        }).join('');
        return `<text xml:space="preserve" fill="currentColor" stroke="none" font-size="${part.size}" dominant-baseline="central" text-anchor="${leftAligned ? 'start' : 'middle'}">${lines}</text>`;
      }
      const { x1, y1, x2, y2, arrow, strokeWidth } = part;
      const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1);
      const length = Math.min(8, Math.abs(x2 - x1) + Math.abs(y2 - y1)), half = length / 2;
      const tip = arrow ? `<polygon fill="currentColor" stroke="none" points="${coord(x2)},${coord(y2)} ${coord(x2 - length * dx + half * dy)},${coord(y2 - length * dy - half * dx)} ${coord(x2 - length * dx - half * dy)},${coord(y2 - length * dy + half * dx)}"/>` : '';
      const stroke = strokeWidth ? ` stroke-width="${strokeWidth}"` : '';
      return `<line x1="${coord(x1)}" y1="${coord(y1)}" x2="${coord(x2)}" y2="${coord(y2)}"${stroke}/>` + tip;
    }).join('');
    return `<svg class="thinking-map-drawing" viewBox="0 0 ${coord(w)} ${coord(h)}" width="${coord(w)}" height="${coord(h)}" role="group" aria-label="${names[kind]}" fill="none" stroke="currentColor" stroke-width="1.5">${shapes}</svg>`;
  }

  return { opening, names, warning, widthWarnings, blank, optionError, circleSizeError, read, serialize, layout, markup };
});
