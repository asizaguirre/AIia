/**
 * Blocos visuais renderizados dentro do documento do Canvas.
 *
 * Padrão "dois cliques": com o bloco apenas selecionado o contenteditable fica
 * desligado (o clique seleciona/reordena). Duplo clique ou Enter edita.
 * Os textos usam placeholders interativos — ex.: "# Título Principal da sua Página".
 */
import { useEffect, useRef } from '../vendor/react.js';
import { html } from './h.js';
import { cssFromStyle, htmlToInline, inlineToHtml } from './markdown.js';
import { serializeBlocks } from './blocks.js';
import { FloatingMenu } from './FloatingMenu.js';
import { writeHtml } from './commands.js';

export const TEXTUAL_BLOCKS = ['heading', 'paragraph', 'quote', 'list'];

export function isTextual(block) {
  return TEXTUAL_BLOCKS.includes(block.type);
}

/** Área de texto contenteditable ligada a um bloco (field: 'text' | 'items' | 'alt'). */
export function EditableText({ block, store, editing, placeholder, className, tag = 'div', field }) {
  const ref = useRef(null);
  const targetField = field || (block.type === 'list' ? 'items' : 'text');
  const markdown = targetField === 'items'
    ? (block.items || []).join('\n')
    : (block[targetField] || '');

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    element.setAttribute('contenteditable', editing ? 'true' : 'false');
    if (editing) element.setAttribute('spellcheck', 'true');
    else element.removeAttribute('spellcheck');
    if (document.activeElement !== element) writeHtml(element, inlineToHtml(markdown));
    return undefined;
  }, [editing, markdown]);

  const flush = () => {
    const element = ref.current;
    if (!element) return;
    const next = htmlToInline(element).replace(/\n{3,}/g, '\n\n');
    if (next === markdown) return;
    element.__editorHtml = null;
    if (targetField === 'items') {
      store.updateBlock(block.id, { items: next.split('\n').filter(item => item.trim()) });
    } else {
      store.updateBlock(block.id, { [targetField]: next });
    }
  };

  return html`
    <${tag}
      ref=${ref}
      class=${`studio-editable min-h-[1.2em] cursor-text rounded ${className || ''}`}
      data-editable-root=${block.id}
      data-placeholder=${placeholder || ''}
      onInput=${flush}
      onBlur=${flush}
      onKeyDown=${event => {
        if (event.key === 'Escape') { event.currentTarget.blur(); return; }
        if (event.key === 'Enter' && !event.shiftKey && block.type !== 'paragraph') {
          event.preventDefault();
          flush();
          store.insertBlock('paragraph', {}, block.id);
        }
      }}
      onPaste=${event => {
        event.preventDefault();
        const text = (event.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, text);
      }}
    />`;
}

function EmptyMedia({ label, hint, onPick }) {
  return html`
    <div class="studio-empty-media flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-line bg-black/[0.02] px-4 py-8 text-center">
      <span class="text-xl text-ink-soft" aria-hidden="true">▦</span>
      <strong class="text-sm text-ink">${label}</strong>
      <span class="text-xs text-ink-soft">${hint}</span>
      <button
        type="button"
        class="mt-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex hover:text-alex"
        onClick=${onPick}>Escolher da biblioteca</button>
    </div>`;
}

/** Um bloco do canvas: anel de seleção, badge, menu flutuante e o corpo visual. */
export function BlockView({
  block, store, selected, editing, index = 0, total = 1,
  onActivate, onConfig, onFloatAction, onDragStart, onDragEnd, nested,
}) {
  const shellRef = useRef(null);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return undefined;
    shell.style.cssText = cssFromStyle(block.style || {});
    if (selected && !editing) {
      const editable = shell.querySelector('[data-editable-root]');
      if (editable && document.activeElement === editable) editable.blur();
    }
    return undefined;
  }, [block.style, selected, editing]);

  const placeholder = {
    1: '# Título Principal da sua Página',
    2: '## Nova seção do seu conteúdo',
    3: '### Subtítulo da seção',
  };

  const body = () => {
    switch (block.type) {
      case 'heading':
        return html`<${EditableText} block=${block} store=${store} editing=${editing}
          tag=${block.level === 1 ? 'h1' : block.level === 3 ? 'h3' : 'h2'}
          className=${block.level === 1
            ? 'studio-h studio-h1 font-display text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-[34px]'
            : block.level === 3
              ? 'studio-h studio-h3 text-lg font-semibold text-ink'
              : 'studio-h studio-h2 font-display text-[22px] font-bold leading-snug text-ink sm:text-2xl'}
          placeholder=${placeholder[block.level || 1] || placeholder[3]} />`;

      case 'paragraph':
        return html`<${EditableText} block=${block} store=${store} editing=${editing}
          className="text-[15px] leading-relaxed text-ink-mid"
          placeholder="Escreva aqui o texto desta seção…" />`;

      case 'quote':
        return html`<blockquote class="studio-quote my-1 border-l-4 border-alex pl-4">
          <${EditableText} block=${block} store=${store} editing=${editing}
            className="text-lg italic text-ink-mid"
            placeholder="Depoimento ou destaque de autoridade" /></blockquote>`;

      case 'list':
        return html`<ul class="studio-list list-disc pl-6">
          <${EditableText} block=${block} store=${store} editing=${editing}
            className="text-[15px] leading-relaxed text-ink-mid"
            placeholder="Um item por linha" /></ul>`;

      case 'divider':
        return html`<hr class="studio-divider my-6 h-px border-0 bg-line" />`;

      case 'image':
        return block.url
          ? html`<figure class="studio-figure">
              <img class="w-full rounded-xl" src=${block.url} alt=${block.alt || ''} />
              <${EditableText} block=${block} store=${store} editing=${editing} field="alt"
                tag="figcaption" className="mt-1.5 text-xs text-ink-soft"
                placeholder="Legenda da imagem" /></figure>`
          : html`<${EmptyMedia} label="Sem imagem" hint="Envie uma foto ou escolha na sua biblioteca"
              onPick=${() => onConfig(block)} />`;

      case 'video':
        return block.url
          ? html`<div class="studio-video">
              <span class="mb-1 block text-[11px] font-bold uppercase tracking-wide text-ink-soft">
                ${block.caption || 'Vídeo'}</span>
              <video class="w-full rounded-xl bg-black" src=${block.url} controls preload="metadata"></video></div>`
          : html`<${EmptyMedia} label="Sem vídeo" hint="Envie um arquivo ou cole um link do YouTube"
              onPick=${() => onConfig(block)} />`;

      case 'youtube':
        return block.url
          ? html`<div class="studio-embed relative overflow-hidden rounded-xl pt-[56.25%]">
              <iframe class="absolute inset-0 h-full w-full border-0" src=${`https://www.youtube.com/embed/${block.url}`}
                title="Vídeo" loading="lazy"
                allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"></iframe></div>`
          : html`<${EmptyMedia} label="Link do YouTube" hint="Cole o link e a prévia aparece aqui"
              onPick=${() => onConfig(block)} />`;


      case 'cta':
        return html`<div class="studio-cta-row flex flex-wrap items-center gap-3">
          <span class="studio-cta rounded-full bg-alex px-5 py-2.5 text-sm font-bold text-white shadow-[0_10px_25px_-12px_rgba(0,113,227,0.9)]">
            ${block.label || 'Acessar'}</span>
          <code class="studio-url-hint font-mono text-[11px] break-all text-ink-soft">${block.url || '#'}</code></div>`;

      case 'whatsapp':
        return html`<div class="studio-whatsapp-row flex flex-wrap items-center gap-3">
          <span class="studio-whatsapp rounded-full bg-mint px-5 py-2.5 text-sm font-bold text-white shadow-[0_10px_25px_-12px_rgba(37,211,102,0.8)]">
            💬 ${block.label || 'Falar no WhatsApp'}</span>
          <code class="studio-url-hint font-mono text-[11px] break-all text-ink-soft">wa.me/${block.phone || ''}</code></div>`;

      case 'chatbot':
        return html`<div class="studio-chatbot rounded-xl border border-line bg-white p-4 shadow-sm">
          <div class="studio-chatbot-head flex items-center gap-2 text-sm font-bold text-ink">
            <span class="h-2 w-2 rounded-full bg-mint shadow-[0_0_10px_rgba(37,211,102,0.9)]"></span>
            ${block.name || 'Assistente'}</div>
          <p class="mt-1.5 text-xs leading-relaxed text-ink-mid">
            ${block.instructions || 'Responderá usando o conteúdo desta página.'}</p>
          <span class="mt-2 block text-[11px] text-ink-soft">Widget de perguntas e respostas no ar</span></div>`;

      case 'pricing':
        return html`<div class="studio-pricing overflow-x-auto rounded-xl border border-line">
          <table class="w-full text-sm">
            <thead><tr class="bg-black/[0.03]">
              ${(block.headers || []).map((cell, headerIndex) => html`
                <th key=${headerIndex}
                  class="border-b border-line px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-ink-soft">${cell}</th>`)}
            </tr></thead>
            <tbody>${(block.rows || []).map((row, rowIndex) => html`
              <tr key=${rowIndex} class="odd:bg-white even:bg-black/[0.02]">
                ${(row || []).map((cell, cellIndex) => html`
                  <td key=${cellIndex} class="border-b border-line px-3 py-2 text-ink-mid">${cell}</td>`)}
              </tr>`)}</tbody>
          </table></div>`;

      case 'highlight':
        return html`<div class="studio-highlight space-y-1 rounded-xl border-l-4 bg-white p-4 shadow-sm ring-1 ring-black/5"
          style=${{ borderLeftColor: block.color || '#0071e3' }}>
          ${(block.blocks || []).map(inner => html`<${BlockView} key=${inner.id} block=${inner} store=${store}
            nested=${true} editing=${editing} selected=${false}
            onActivate=${onActivate} onConfig=${onConfig} onFloatAction=${onFloatAction} />`)}</div>`;

      default:
        return html`<pre class="studio-raw whitespace-pre-wrap rounded-lg bg-black/5 p-2 font-mono text-[11px] text-ink-soft">${serializeBlocks([block])}</pre>`;
    }
  };

  const selectedClass = selected
    ? 'is-selected border-alex/40 bg-alex/[0.04] shadow-[0_0_0_1px_rgba(0,113,227,0.35)]'
    : 'border-transparent hover:border-black/10 hover:bg-black/[0.02]';
  const editingClass = editing ? 'is-editing ring-2 ring-alex/30' : '';

  return html`
    <div
      ref=${shellRef}
      class=${`studio-block studio-block-${block.type} group relative rounded-lg border px-2.5 py-2 transition-colors duration-150 ${selectedClass} ${editingClass}${nested ? ' is-nested border-dashed' : ''}`}
      data-block-id=${block.id}
      data-block-type=${block.type}
      draggable=${!nested && selected ? 'true' : 'false'}
      onDragStart=${event => onDragStart && onDragStart(event, block.id)}
      onDragEnd=${event => onDragEnd && onDragEnd(event)}
      onDragOver=${event => { if (!nested) event.preventDefault(); }}
      onDrop=${event => { if (!nested) { event.preventDefault(); onFloatAction('drop', block.id); } }}
      onMouseDown=${event => { if (!editing) event.stopPropagation(); }}
      onClick=${event => { event.stopPropagation(); onActivate(block.id); }}
      onDoubleClick=${event => { event.stopPropagation(); if (!editing) onActivate(block.id, { edit: true }); }}>
      ${!nested && selected && html`<${FloatingMenu} block=${block} index=${index} total=${total}
        onAction=${onFloatAction} onConfig=${onConfig} onDragStart=${onDragStart} onDragEnd=${onDragEnd} />`}
      <span class=${`studio-block-badge pointer-events-none absolute right-2 -top-2 rounded bg-white px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-ink-soft ring-1 ring-black/10 transition-opacity ${selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
        ${block.type}</span>
      ${body()}
    </div>`;
}

