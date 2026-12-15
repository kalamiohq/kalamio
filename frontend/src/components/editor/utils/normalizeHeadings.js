export const normalizeHeadings = (node) => {
  if (Array.isArray(node)) {
    return node.map(normalizeHeadings);
  }

  if (!node || typeof node !== 'object') {
    return node;
  }

  const result = { ...node };

  if (node.type === 'heading') {
    result.attrs = {
      ...node.attrs,
      level: Math.min(Math.max(node.attrs?.level || 2, 2), 4),
    };
  }

  if (Array.isArray(node.content)) {
    result.content = node.content.map(normalizeHeadings);
  }

  return result;
};