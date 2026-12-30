// Markdown for the chat windows (PiChat): real GFM-ish Markdown through markdown-it with
// highlight.js code blocks, sanitized with DOMPurify before it reaches v-html.
//
// Differences from utils/markdown.ts (the lightweight hand-rolled renderer used by the
// older builder windows): raw HTML in the model's reply is ESCAPED, never executed;
// remote images are never fetched (alt text, linked when the URL is safe); only http(s),
// mailto and same-origin paths survive as links, and every link opens in a new tab.
import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/common";
import DOMPurify from "dompurify";

export const SAFE_LINK = /^(?:https?:\/\/|mailto:|\/(?!\/))/i;

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  typographer: false,
  xhtmlOut: false,
});

md.validateLink = (url) => SAFE_LINK.test(String(url || "").trim());

const baseLinkOpen =
  md.renderer.rules.link_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank");
  tokens[idx].attrSet("rel", "noopener noreferrer");
  return baseLinkOpen(tokens, idx, options, env, self);
};

// No <img>: a remote image is a tracking ping and a layout jump. Show its alt text,
// linked when the source is safe.
md.renderer.rules.image = (tokens, idx) => {
  const tok = tokens[idx];
  const alt = md.utils.escapeHtml(tok.content || "");
  const src = String(tok.attrGet("src") || "").trim();
  if (SAFE_LINK.test(src)) {
    return `<a href="${md.utils.escapeHtml(src)}" target="_blank" rel="noopener noreferrer">${alt || md.utils.escapeHtml(src)}</a>`;
  }
  return alt;
};

md.options.highlight = (code, lang) => {
  const language = String(lang || "").trim().toLowerCase();
  if (language && hljs.getLanguage(language)) {
    try {
      return `<pre class="hljs"><code>${hljs.highlight(code, { language, ignoreIllegals: true }).value}</code></pre>`;
    } catch {
      /* fall through to plain */
    }
  }
  return `<pre class="hljs"><code>${md.utils.escapeHtml(code)}</code></pre>`;
};

const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    "p", "br", "hr", "strong", "em", "del", "s", "blockquote", "pre", "code",
    "ul", "ol", "li", "a", "h1", "h2", "h3", "h4", "h5", "h6",
    "table", "thead", "tbody", "tr", "th", "td", "span",
  ],
  ALLOWED_ATTR: ["href", "title", "target", "rel", "class", "start", "align", "colspan", "rowspan"],
  ALLOWED_URI_REGEXP: SAFE_LINK,
  FORBID_TAGS: ["img", "script", "style", "iframe", "form", "input", "svg", "math"],
  FORBID_ATTR: ["style"],
  KEEP_CONTENT: true,
};

// DOMPurify strips `target` from sanitized anchors, so set it after sanitizing.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("href")) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

const cache = new Map();
const CACHE_MAX = 200;

/** Render Markdown to sanitized HTML. `cache: false` while streaming (the source is new each delta). */
export function renderChatMarkdown(src, { cache: useCache = true } = {}) {
  const text = String(src == null ? "" : src);
  if (!text) return "";
  if (useCache && cache.has(text)) return cache.get(text);
  let out;
  try {
    out = DOMPurify.sanitize(md.render(text), PURIFY_CONFIG);
  } catch {
    out = md.utils.escapeHtml(text);
  }
  if (useCache) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(text, out);
  }
  return out;
}

/** Highlight a shell command for a tool step (returns escaped HTML with hljs spans). */
export function highlightShell(command) {
  const src = String(command == null ? "" : command);
  if (!src) return "";
  try {
    return hljs.highlight(src, { language: "bash", ignoreIllegals: true }).value;
  } catch {
    return md.utils.escapeHtml(src);
  }
}

/** Strip the bridge's leading money emoji so a cost row can be laid out like omp's. */
export function cleanCostText(text) {
  return String(text == null ? "" : text).replace(/^\u{1F4B2}\s*/u, "");
}
