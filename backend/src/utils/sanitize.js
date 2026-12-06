// Input sanitisation. This is the second line of defence against XSS - React
// already escapes everything it renders - but we don't want raw HTML/script
// sitting in the database where some other consumer (CSV export, email, a
// future admin tool) might render it unescaped.
//
// We deliberately only strip things that look like real HTML tags. A generic
// "escape every <" approach mangles normal test-case text like "qty < 5".

const DANGEROUS_BLOCKS = /<(script|style|iframe|object|embed|noscript)\b[\s\S]*?<\/\1\s*>/gi;
const HTML_COMMENTS = /<!--[\s\S]*?-->/g;
const HTML_TAGS = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeString(value) {
  let current = value.replace(CONTROL_CHARS, '');
  let previous;
  // loop so that nested tricks like "<scr<script>ipt>" don't survive one pass
  do {
    previous = current;
    current = current
      .replace(DANGEROUS_BLOCKS, '')
      .replace(HTML_COMMENTS, '')
      .replace(HTML_TAGS, '');
  } while (current !== previous);
  return current;
}

export function sanitizeDeep(input) {
  if (typeof input === 'string') return sanitizeString(input);
  if (Array.isArray(input)) return input.map(sanitizeDeep);
  if (input && typeof input === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(input)) {
      // block prototype pollution payloads like {"__proto__": {...}}
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key] = sanitizeDeep(val);
    }
    return out;
  }
  return input;
}
