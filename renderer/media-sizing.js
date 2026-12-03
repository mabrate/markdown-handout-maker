(function exposeMediaSizing(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HandoutMediaSizing = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function makeMediaSizing() {
  'use strict';

  const imagePattern = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)(?:\{([^}]*)\})?/g;
  const qrPattern = /\[qr:([^\]]*)\](?:\{([^}]*)\})?/gi;
  const imageRanges = markdown => [...markdown.matchAll(imagePattern)].map(match => ({
    path: match[2], start: match.index, end: match.index + match[0].length
  }));

  function lengthInches(value, parentWidth = 0) {
    const match = String(value || '').match(/^((?:\d+(?:\.\d+)?|\.\d+))(in|cm|mm|px|%)$/i);
    if (!match) return null;
    const number = Number(match[1]), units = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4, px: 1 / 96, '%': parentWidth / 100 };
    return number > 0 && Number.isFinite(number) ? number * units[match[2].toLowerCase()] : null;
  }

  function withUpdatedWidth(attributes, width) {
    const retained = String(attributes || '').split(/\s+/).filter(Boolean).filter(attribute => !/^width=/i.test(attribute));
    retained.push(`width=${width}`);
    return retained.join(' ');
  }

  function updateImageWidth(markdown, targetIndex, width) {
    const frontMatter = markdown.match(/^---\s*\n[\s\S]*?\n---\s*(?:\n|$)/);
    const prefix = frontMatter ? frontMatter[0] : '';
    const content = markdown.slice(prefix.length);
    let imageIndex = 0;
    const updated = content.replace(imagePattern, (match, alt, imagePath, title, attributes = '') => {
      if (imageIndex++ !== targetIndex) return match;
      return `![${alt}](${imagePath}${title ? ` "${title}"` : ''}){${withUpdatedWidth(attributes, width)}}`;
    });
    return prefix + updated;
  }

  function updateQrWidth(markdown, targetIndex, width) {
    let qrIndex = 0;
    return markdown.replace(qrPattern, (match, value, attributes = '') => {
      if (qrIndex++ !== targetIndex) return match;
      return `[qr:${value}]{${withUpdatedWidth(attributes, width)}}`;
    });
  }

  return { imageRanges, lengthInches, updateImageWidth, updateQrWidth };
});
