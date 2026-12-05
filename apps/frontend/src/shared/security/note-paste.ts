import DOMPurify from 'dompurify';

/** Preserve supported note formatting and task-list metadata, never active HTML. */
export function sanitizeNotePaste(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'b',
      'em',
      'i',
      's',
      'del',
      'strike',
      'u',
      'h1',
      'h2',
      'h3',
      'ul',
      'ol',
      'li',
      'pre',
      'code',
      'blockquote',
      'hr',
      'a',
      'span',
    ],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel', 'start', 'data-type', 'data-checked'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}
