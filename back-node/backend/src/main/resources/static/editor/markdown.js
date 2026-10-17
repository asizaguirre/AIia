/**
 * Contrato de conteúdo da página — única fonte da verdade entre Editor e Backend.
 *
 * O formato persistido continua sendo o Markdown enriquecido já usado por
 * `PublicPageController.formatContent()` (Java). Nada de HTML arbitrário: o
 * backend escapa o conteúdo antes de renderizar, então qualquer estilo precisa
 * existir como token deste contrato, senão desaparece na página publicada.
 *
 * Tokens novos (implementados também no Java, com whitelist):
 *   [block align=center color=#fff bg=#111 size=24 font=display]...[/block]
 *   [span color=#fff bg=#111 size=24 font=mono]texto[/span]
 */

export const FONT_TOKENS = ['system', 'display', 'jakarta', 'mono', 'serif', 'grotesk'];
export const ALIGN_TOKENS = ['left', 'center', 'right', 'justify'];
export const WEIGHT_TOKENS = ['300', '400', '500', '600', '700', '800'];

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

/* ─── Atributos de estilo ([span]/[block]) ───────────────────────────────── */

export function parseStyleAttributes(raw) {
  const style = {};
  if (!raw) return style;
  const pattern = /(color|bg|size|font|align|weight)\s*=\s*([^\s\]]+)/g;
  let match;
  while ((match = pattern.exec(String(raw)))) {
    const key = match[1];
    const value = match[2];
    if (key === 'color' || key === 'bg') {
      if (HEX.test(value)) style[key] = value;
    } else if (key === 'size') {
      const px = parseInt(value, 10);
      if (px >= 10 && px <= 144) style.size = px;
    } else if (key === 'font') {
      if (FONT_TOKENS.includes(value)) style.font = value;
    } else if (key === 'align') {
      if (ALIGN_TOKENS.includes(value)) style.align = value;
    } else if (key === 'weight') {
      if (WEIGHT_TOKENS.includes(value)) style.weight = value;
    }
  }
  return style;
}

export function serializeStyleAttributes(style) {
  if (!style) return '';
  const parts = [];
  if (HEX.test(style.color || '')) parts.push(`color=${style.color}`);
  if (HEX.test(style.bg || '')) parts.push(`bg=${style.bg}`);
  if (style.size >= 10 && style.size <= 144) parts.push(`size=${parseInt(style.size, 10)}`);
  if (FONT_TOKENS.includes(style.font)) parts.push(`font=${style.font}`);
  if (ALIGN_TOKENS.includes(style.align)) parts.push(`align=${style.align}`);
  if (WEIGHT_TOKENS.includes(String(style.weight))) parts.push(`weight=${style.weight}`);
  return parts.join(' ');
}

export function isStyleEmpty(style) {
  return !serializeStyleAttributes(style);
}

export function cssFromStyle(style) {
  if (!style) return '';
  const declarations = [];
  if (HEX.test(style.color || '')) declarations.push(`color:${style.color}`);
  if (HEX.test(style.bg || '')) declarations.push(`background-color:${style.bg}`);
  if (style.size >= 10 && style.size <= 144) declarations.push(`font-size:${style.size}px`);
  if (style.font === 'mono') declarations.push('font-family:var(--font-mono,monospace)');
  if (style.font === 'serif') declarations.push('font-family:Georgia,Cambria,serif');
  if (style.font === 'display') declarations.push("font-family:-apple-system,'SF Pro Display',sans-serif");
  if (style.font === 'jakarta') declarations.push("font-family:'Plus Jakarta Sans',sans-serif");
  if (style.font === 'grotesk') declarations.push("font-family:'Helvetica Neue',Arial,sans-serif");
  if (ALIGN_TOKENS.includes(style.align)) declarations.push(`text-align:${style.align}`);
  if (WEIGHT_TOKENS.includes(String(style.weight))) declarations.push(`font-weight:${style.weight}`);
  return declarations.join(';');
}

/* ─── Inline: texto <-> nós ──────────────────────────────────────────────── */

const SPAN_TOKEN = /\[span([^\]]*)\]([\s\S]*?)\[\/span\]/g;

/** Converte o Markdown inline do contrato em nós descritivos. */
export function parseInline(text) {
  const source = String(text == null ? '' : text);
  const nodes = [];
  let cursor = 0;
  let match;
  SPAN_TOKEN.lastIndex = 0;
  while ((match = SPAN_TOKEN.exec(source))) {
    if (match.index > cursor) nodes.push(...parseBasicInline(source.slice(cursor, match.index)));
    nodes.push({ type: 'style', style: parseStyleAttributes(match[1]), children: parseBasicInline(match[2]) });
    cursor = match.index + match[0].length;
  }
  if (cursor < source.length) nodes.push(...parseBasicInline(source.slice(cursor)));
  return nodes;
}

/** Negrito, itálico e link — os tokens inline que já existiam no contrato. */
export function parseBasicInline(text) {
  const nodes = [];
  const pattern = /(\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) nodes.push({ type: 'text', text: text.slice(cursor, match.index) });
    if (match[2] !== undefined) nodes.push({ type: 'bold', children: [{ type: 'text', text: match[2] }] });
    else if (match[3] !== undefined) nodes.push({ type: 'italic', children: [{ type: 'text', text: match[3] }] });
    else nodes.push({ type: 'link', href: match[5], children: [{ type: 'text', text: match[4] }] });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) nodes.push({ type: 'text', text: text.slice(cursor) });
  return nodes;
}

export function serializeInlineNodes(nodes) {
  return (nodes || []).map(node => {
    if (node.type === 'bold') return `**${serializeInlineNodes(node.children)}**`;
    if (node.type === 'italic') return `*${serializeInlineNodes(node.children)}*`;
    if (node.type === 'link') return `[${serializeInlineNodes(node.children)}](${node.href})`;
    if (node.type === 'style') {
      const attrs = serializeStyleAttributes(node.style);
      return attrs ? `[span ${attrs}]${serializeInlineNodes(node.children)}[/span]` : serializeInlineNodes(node.children);
    }
    return node.text == null ? '' : node.text;
  }).join('');
}

/** Inline HTML (com spans estilo) para dentro do contenteditable. */
export function inlineToHtml(text) {
  const render = nodes => nodes.map(node => {
    if (node.type === 'bold') return `<strong>${render(node.children)}</strong>`;
    if (node.type === 'italic') return `<em>${render(node.children)}</em>`;
    if (node.type === 'link') return `<a href="${escapeHtml(node.href)}" target="_blank" rel="noopener">${render(node.children)}</a>`;
    if (node.type === 'style') {
      const css = cssFromStyle(node.style);
      return css
        ? `<span style="${css}" data-style="${escapeHtml(serializeStyleAttributes(node.style))}">${render(node.children)}</span>`
        : render(node.children);
    }
    return escapeHtml(node.text).replace(/\n/g, '<br>');
  }).join('');
  return render(parseInline(text));
}


function styleAttributesFromElement(element) {
  const style = {};
  const declared = element.getAttribute('data-style');
  if (declared) Object.assign(style, parseStyleAttributes(declared));
  const toHex = value => {
    const match = /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(value || '');
    if (!match) return value && String(value).startsWith('#') ? String(value) : null;
    const hex = n => Number(n).toString(16).padStart(2, '0');
    return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
  };
  const resolvedColor = toHex(element.style.color);
  if (resolvedColor) style.color = resolvedColor;
  const resolvedBg = toHex(element.style.backgroundColor);
  if (resolvedBg && resolvedBg.toLowerCase() !== '#ffffff') style.bg = resolvedBg;
  const fontSize = parseInt(element.style.fontSize, 10);
  if (fontSize >= 10 && fontSize <= 144) style.size = fontSize;
  const family = element.style.fontFamily
    ? element.style.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase()
    : '';
  if (/mono/.test(family)) style.font = 'mono';
  else if (/georgia|cambria|times/.test(family)) style.font = 'serif';
  else if (/jakarta/.test(family)) style.font = 'jakarta';
  return serializeStyleAttributes(style);
}

/**
 * DOM editado -> tokens do contrato. Sem esta função o round-trip não existe:
 * o execCommand devolve <span style="...">/<b>, e nada disso sobreviveria ao
 * escapeHtml() do renderizador Java se virasse HTML cru.
 */
export function htmlToInline(container) {
  const walk = node => {
    let out = '';
    node.childNodes.forEach(child => {
      if (child.nodeType === 3) { out += child.nodeValue; return; }
      if (child.nodeType !== 1) return;
      const tag = child.tagName.toLowerCase();
      if (tag === 'br') { out += '\n'; return; }
      const inner = walk(child);
      if (tag === 'strong' || tag === 'b') { out += inner.trim() ? `**${inner}**` : ''; return; }
      if (tag === 'em' || tag === 'i') { out += inner.trim() ? `*${inner}*` : ''; return; }
      if (tag === 'a') {
        const href = child.getAttribute('href') || '#';
        out += inner.trim() ? `[${inner}](${href})` : '';
        return;
      }
      if (tag === 'span' || tag === 'font') {
        const attrs = styleAttributesFromElement(child);
        out += attrs && inner.trim() ? `[span ${attrs}]${inner}[/span]` : inner;
        return;
      }
      if (tag === 'div' || tag === 'p') { out += (out && !out.endsWith('\n') ? '\n' : '') + inner; return; }
      out += inner;
    });
    return out;
  };
  return walk(container).replace(/\u00a0/g, ' ');
}

