/**
 * Markdown enriquecido <-> array de blocos.
 * Cada bloco é uma unidade editável do canvas (foco, reordenar, duplicar, apagar).
 */
import {
  parseStyleAttributes,
  serializeStyleAttributes,
  parseInline,
  serializeInlineNodes,
} from './markdown.js';

let idSeed = 0;
export function nextBlockId() {
  idSeed += 1;
  return `b${Date.now().toString(36)}${idSeed.toString(36)}`;
}

const PATTERNS = {
  heading: /^(#{1,3})\s+([\s\S]*)$/,
  divider: /^(-{3,}|\*{3,})$/,
  image: /^!\[(.*?)\]\((.*?)\)$/,
  video: /^\[video(?::(.*))?\]\((.*?)\)$/,
  youtube: /^\[youtube\]\((.*?)\)$/,
  whatsapp: /^\[whatsapp:([^\]]+)\]\((.*)\)$/,
  cta: /^\[button:(.*?)\]\((.*?)\)$/,
  chatbot: /^\[chatbot:([^\]]*)\]\((.*)\)$/,
  quote: /^>\s?(.*)$/,
  listItem: /^\s*[-*]\s+(.*)$/,
};

function isBlockStarter(line) {
  const t = line.trim();
  if (!t) return true;
  if (PATTERNS.heading.test(t)) return true;
  if (PATTERNS.divider.test(t)) return true;
  if (PATTERNS.image.test(t)) return true;
  if (PATTERNS.video.test(t)) return true;
  if (PATTERNS.youtube.test(t)) return true;
  if (PATTERNS.whatsapp.test(t)) return true;
  if (PATTERNS.cta.test(t)) return true;
  if (PATTERNS.chatbot.test(t)) return true;
  if (PATTERNS.quote.test(t)) return true;
  if (PATTERNS.listItem.test(t)) return true;
  if (/^\[pricing\]/i.test(t)) return true;
  if (/^\[color:/i.test(t)) return true;
  if (/^\[block[^\]]*\]$/i.test(t)) return true;
  return false;
}

function makeBlock(type, props = {}) {
  return { id: nextBlockId(), type, style: {}, ...props };
}

export function createBlock(type, props = {}) {
  switch (type) {
    case 'heading': return makeBlock('heading', { level: 1, text: 'Novo título', ...props });
    case 'subheading': return makeBlock('heading', { level: 2, text: 'Nova seção', ...props });
    case 'paragraph': return makeBlock('paragraph', { text: 'Escreva aqui o conteúdo desta seção.', ...props });
    case 'divider': return makeBlock('divider', props);
    case 'quote': return makeBlock('quote', { text: 'Depoimento ou destaque de autoridade.', ...props });
    case 'list': return makeBlock('list', { items: ['Primeiro item', 'Segundo item'], ...props });
    case 'image': return makeBlock('image', { alt: 'Foto em destaque', url: props.url || '', ...props });
    case 'video': return makeBlock('video', { caption: 'Apresentação em Vídeo', url: props.url || '', ...props });
    case 'youtube': return makeBlock('youtube', { url: props.url || '', ...props });
    case 'whatsapp': return makeBlock('whatsapp', {
      phone: '5511999999999',
      message: 'Olá, gostaria de mais informações',
      label: 'Falar no WhatsApp',
      ...props,
    });
    case 'cta': return makeBlock('cta', { label: 'Saiba mais', url: 'https://', ...props });
    case 'chatbot': return makeBlock('chatbot', {
      name: 'Assistente da página',
      instructions: 'Responda usando o conteúdo desta página.',
      ...props,
    });
    case 'pricing': return makeBlock('pricing', {
      headers: ['Produto', 'Descrição', 'Preço'],
      rows: [['Plano Básico', 'Ideal para começar', 'R$ 49'], ['Plano Pro', 'Mais vendido', 'R$ 99']],
      ...props,
    });
    case 'highlight': return makeBlock('highlight', {
      color: props.color || '#0071e3',
      blocks: parseMarkdownToBlocks(props.inner || 'Seção destacada'),
      ...props,
    });
    default: return makeBlock('paragraph', props);
  }
}

/** Markdown -> blocos. Reconhece [block ...] e todo o conteúdo legado. */
export function parseMarkdownToBlocks(markdown) {
  const lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let index = 0;

  const collectUntil = closer => {
    const body = [];
    while (index < lines.length && !closer.test(lines[index].trim())) body.push(lines[index++]);
    return body;
  };

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }

    const blockTag = /^\[block([^\]]*)\]$/i.exec(line);
    if (blockTag) {
      const style = parseStyleAttributes(blockTag[1]);
      index += 1;
      const inner = collectUntil(/^\[\/block\]$/i);
      index += 1;
      parseMarkdownToBlocks(inner.join('\n')).forEach(block => {
        blocks.push({ ...block, style: { ...style, ...block.style } });
      });
      continue;
    }

    if (/^\[pricing\]$/i.test(line)) {
      index += 1;
      const body = collectUntil(/^\[\/pricing\]$/i);
      index += 1;
      const rows = body.map(row => row.trim()).filter(Boolean).map(row => row.split('|').map(cell => cell.trim()));
      blocks.push(makeBlock('pricing', { headers: rows[0] || ['Coluna 1'], rows: rows.slice(1) }));
      continue;
    }

    const colorMatch = /^\[color:(#[0-9a-fA-F]{6})\]([\s\S]*)$/.exec(line);
    if (colorMatch) {
      const firstInner = colorMatch[2];
      index += 1;
      const body = collectUntil(/^\[\/color\]$/i);
      index += 1;
      const inner = [firstInner, ...body].join('\n').trim();
      blocks.push(makeBlock('highlight', { color: colorMatch[1], blocks: parseMarkdownToBlocks(inner) }));
      continue;
    }

    const heading = PATTERNS.heading.exec(line);
    if (heading) { index += 1; blocks.push(makeBlock('heading', { level: heading[1].length, text: heading[2] })); continue; }
    if (PATTERNS.divider.test(line)) { index += 1; blocks.push(makeBlock('divider', {})); continue; }

    const image = PATTERNS.image.exec(line);
    if (image) { index += 1; blocks.push(makeBlock('image', { alt: image[1], url: image[2] })); continue; }
    const video = PATTERNS.video.exec(line);
    if (video) { index += 1; blocks.push(makeBlock('video', { caption: video[1] || 'Vídeo', url: video[2] })); continue; }
    const youtube = PATTERNS.youtube.exec(line);
    if (youtube) { index += 1; blocks.push(makeBlock('youtube', { url: youtube[1] })); continue; }
    const whatsapp = PATTERNS.whatsapp.exec(line);
    if (whatsapp) {
      const raw = whatsapp[1];
      const queryIndex = raw.indexOf('?text=');
      index += 1;
      blocks.push(makeBlock('whatsapp', {
        phone: queryIndex >= 0 ? raw.slice(0, queryIndex) : raw,
        message: queryIndex >= 0 ? decodeURIComponent(raw.slice(queryIndex + 6)) : '',
        label: whatsapp[2],
      }));
      continue;
    }
    const cta = PATTERNS.cta.exec(line);
    if (cta) { index += 1; blocks.push(makeBlock('cta', { label: cta[1], url: cta[2] })); continue; }
    const chatbot = PATTERNS.chatbot.exec(line);
    if (chatbot) { index += 1; blocks.push(makeBlock('chatbot', { name: chatbot[1], instructions: chatbot[2] })); continue; }

    if (PATTERNS.quote.test(line)) {
      const collected = [];
      while (index < lines.length && PATTERNS.quote.test(lines[index].trim())) {
        collected.push(PATTERNS.quote.exec(lines[index].trim())[1]);
        index += 1;
      }
      blocks.push(makeBlock('quote', { text: collected.join('\n') }));
      continue;
    }

    if (PATTERNS.listItem.test(line)) {
      const items = [];
      while (index < lines.length && PATTERNS.listItem.test(lines[index].trim())) {
        items.push(PATTERNS.listItem.exec(lines[index].trim())[1]);
        index += 1;
      }
      blocks.push(makeBlock('list', { items }));
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && !isBlockStarter(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(makeBlock('paragraph', { text: paragraph.join('\n') }));
  }

  return blocks;
}


const wrapStyle = (block, inner) => {
  const attrs = serializeStyleAttributes(block.style);
  return attrs ? `[block ${attrs}]\n${inner}\n[/block]` : inner;
};

function serializeBlock(block) {
  switch (block.type) {
    case 'heading': return `${'#'.repeat(Math.min(3, Math.max(1, block.level || 1)))} ${block.text || ''}`;
    case 'paragraph': return block.text || '';
    case 'divider': return '---';
    case 'quote': return (block.text || '').split('\n').map(line => `> ${line}`).join('\n');
    case 'list': return (block.items || []).map(item => `- ${item}`).join('\n');
    case 'image': return `![${block.alt || ''}](${block.url || ''})`;
    case 'video': return `[video:${block.caption || 'Vídeo'}](${block.url || ''})`;
    case 'youtube': return `[youtube](${block.url || ''})`;
    case 'whatsapp': {
      const message = block.message ? `?text=${encodeURIComponent(block.message)}` : '';
      return `[whatsapp:${block.phone || ''}${message}](${block.label || 'Falar no WhatsApp'})`;
    }
    case 'cta': return `[button:${block.label || 'Acessar'}](${block.url || '#'})`;
    case 'chatbot': return `[chatbot:${(block.name || 'Assistente').replace(/[\]\n]/g, ' ')}](${(block.instructions || '').replace(/[)\n]/g, ' ')})`;
    case 'pricing': {
      const headers = (block.headers || []).join(' | ');
      const rows = (block.rows || []).map(row => row.join(' | ')).join('\n');
      return `[pricing]\n${headers}\n${rows}\n[/pricing]`;
    }
    case 'highlight': return `[color:${block.color || '#0071e3'}]\n${serializeBlocks(block.blocks || [])}\n[/color]`;
    default: return block.text || '';
  }
}

/** Blocos -> Markdown do contrato (é isto que vai para o backend). */
export function serializeBlocks(blocks) {
  return (blocks || [])
    .map(block => wrapStyle(block, serializeBlock(block)))
    .filter(Boolean)
    .join('\n\n');
}

export function inlineTextOf(block) {
  if (block.type === 'list') return (block.items || []).join('\n');
  if (block.type === 'pricing' || block.type === 'highlight') return '';
  return block.text || '';
}

export function applyInlineText(block, text) {
  const serialized = serializeInlineNodes(parseInline(text));
  if (block.type === 'list') {
    return { ...block, items: serialized.split('\n').filter(item => item.trim()) };
  }
  return { ...block, text: serialized };
}

export const BLOCK_LABELS = {
  heading: 'Título',
  paragraph: 'Texto',
  divider: 'Separador',
  quote: 'Citação',
  list: 'Lista',
  image: 'Imagem',
  video: 'Vídeo',
  youtube: 'YouTube',
  whatsapp: 'WhatsApp',
  cta: 'Botão CTA',
  chatbot: 'Chatbot',
  pricing: 'Tabela de preços',
  highlight: 'Seção destacada',
};

