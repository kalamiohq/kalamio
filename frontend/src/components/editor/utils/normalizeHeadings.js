export const normalizeHeadings = (node) => {
  if (Array.isArray(node)) {
    return node.map(normalizeHeadings);
  }

  if (!node || typeof node !== 'object') {
    return node;
  }

  const result = { ...node };

  if (node.type === 'heading') {
    const originalLevel = node.attrs?.level || 2;
    const level = Math.min(Math.max(originalLevel, 2), 4);
    result.attrs = { ...node.attrs, level };
    if (originalLevel === 1) {
      result.attrs.legacyHeading = true;
    } else if (level !== 2) {
      delete result.attrs.legacyHeading;
    }
  }

  if (Array.isArray(node.content)) {
    result.content = node.content.map(normalizeHeadings);
  }

  return result;
};

// Parse clipboard fragments in a template so bare table rows and cells survive.
// When no headings need changing, return the original HTML untouched.
export const normalizeHeadingHTML = (html, { legacyOnly = false } = {}) => {
  const template = document.createElement('template');
  template.innerHTML = html;
  const headings = template.content.querySelectorAll(legacyOnly ? 'h1' : 'h1, h5, h6');
  if (!headings.length) return html;

  headings.forEach((heading) => {
    const isLegacy = heading.tagName === 'H1';
    const replacement = document.createElement(isLegacy ? 'h2' : 'h4');
    for (const attr of heading.attributes) {
      replacement.setAttribute(attr.name, attr.value);
    }
    if (isLegacy) replacement.setAttribute('data-legacy-heading', 'true');
    replacement.append(...heading.childNodes);
    heading.replaceWith(replacement);
  });
  return template.innerHTML;
};
