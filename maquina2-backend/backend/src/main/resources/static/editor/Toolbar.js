/**
 * Barra de ferramentas do editor.
 *
 * Grupo 1 (Inserir):  + Texto · + Imagem · + Tabela · + Botão CTA · + WhatsApp · + Chatbot
 * Grupo 2 (Estilo):   Fonte · Tamanho (px) · Cor do texto · Cor de fundo · B · I · alinhamento
 * Grupo 3 (Ações):    desfazer/refazer, viewport, gavetas e fonte Markdown.
 *
 * Cada botão dispara `onFormat`/`onInsert` sobre o bloco ativo no Canvas; a
 * decisão entre "seleção de texto" e "bloco inteiro" acontece no Studio.
 */
import { ALIGN_TOKENS, FONT_TOKENS } from './markdown.js';
import { html } from './h.js';

export const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 72, 96];

export const INSERT_ITEMS = [
  { type: 'paragraph', label: 'Texto', icon: '¶', hint: 'Parágrafo editável' },
  { type: 'image', label: 'Imagem', icon: '🖼', hint: 'Enviar ou escolher da galeria', needsMedia: 'image' },
  { type: 'pricing', label: 'Tabela', icon: '▦', hint: 'Tabela de preços editável', needsConfig: true },
  { type: 'cta', label: 'Botão CTA', icon: '🔘', hint: 'Chamada para ação', needsConfig: true },
  { type: 'whatsapp', label: 'WhatsApp', icon: '💬', hint: 'Botão de conversa', needsConfig: true },
  { type: 'chatbot', label: 'Chatbot', icon: '◌', hint: 'Widget de perguntas', needsConfig: true },
];

const FONT_LABELS = {
  system: 'Sistema',
  display: 'Display',
  jakarta: 'Jakarta',
  mono: 'Monoespaçada',
  serif: 'Serifada',
  grotesk: 'Grotesk',
};

const VIEWPORTS = [
  { device: 'desktop', icon: '💻', title: 'Largura desktop' },
  { device: 'tablet', icon: '▭', title: 'Largura tablet' },
  { device: 'mobile', icon: '📱', title: 'Largura celular' },
];

const ALIGN_ICONS = {
  left: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h13"/></svg>`,
  center: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M7 12h10M6 18h12"/></svg>`,
  right: html`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M10 12h10M7 18h13"/></svg>`,
};

const BASE_BTN =
  'studio-tool-btn inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-[13px] font-semibold ' +
  'text-ink-mid transition hover:bg-black/5 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-alex/50 disabled:opacity-40 disabled:hover:bg-transparent';

const ACTIVE_BTN = 'bg-alex-soft text-alex ring-1 ring-inset ring-alex/30';


export function Toolbar({
  store, activeBlock, sourceOpen,
  onFormat, onInsert, onOpenDrawer, onToggleSource,
}) {
  const style = (activeBlock && activeBlock.style) || {};
  const tool = extra => `${BASE_BTN} ${extra || ''}`;
  const isActive = flag => (flag ? ` ${ACTIVE_BTN}` : '');
  const colorValue = (raw, fallback) => (/^#[0-9a-f]{6}$/i.test(raw || '') ? raw : fallback);

  return html`
    <div class="studio-toolbar sticky top-[57px] z-30 flex flex-wrap items-center gap-1.5 border-b border-line bg-white/85 px-3 py-2 backdrop-blur-xl">
      <!-- Grupo 1 · Inserir -->
      <div class="studio-toolbar-group flex items-center gap-1" role="group" aria-label="Inserir bloco">
        ${INSERT_ITEMS.map(item => html`
          <button
            key=${item.type}
            type="button"
            class="studio-insert-item inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-[12px] font-semibold text-ink-mid transition hover:border-alex/60 hover:bg-alex-soft hover:text-alex focus:outline-none focus-visible:ring-2 focus-visible:ring-alex/50"
            title=${`Inserir ${item.label} — ${item.hint}`}
            onClick=${() => onInsert(item)}>
            <span aria-hidden="true">${item.icon}</span>+ ${item.label}
          </button>`)}
      </div>

      <span class="studio-toolbar-sep mx-1 h-6 w-px bg-line" aria-hidden="true"></span>

      <!-- Grupo 2 · Estilo -->
      <div class="studio-toolbar-group flex items-center gap-1" role="group" aria-label="Estilo do texto">
        <select
          class="studio-font-select h-8 cursor-pointer rounded-lg border border-line bg-white px-2 text-[12px] font-semibold text-ink-mid outline-none transition hover:border-alex/50"
          title="Tipografia do bloco (ou da seleção)"
          value=${style.font || ''}
          onChange=${event => onFormat('font', event.target.value || null)}>
          <option value="">Fonte: padrão</option>
          ${FONT_TOKENS.map(token => html`<option key=${token} value=${token}>${FONT_LABELS[token]}</option>`)}
        </select>

        <label class="studio-size-field flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2 text-[12px] text-ink-soft"
          title="Tamanho do texto em pixels">
          <input
            type="number" list="studio-font-sizes"
            class="w-11 bg-transparent text-center font-semibold text-ink outline-none"
            min="8" max="160" step="1" placeholder="px"
            value=${style.size || ''}
            onInput=${event => onFormat('size', event.target.value === '' ? null : Number(event.target.value))} />
          <span>px</span>
        </label>
        <datalist id="studio-font-sizes">
          ${FONT_SIZES.map(size => html`<option key=${size} value=${size} />`)}
        </datalist>

        <label class="studio-color-text flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-2 text-[12px] font-semibold text-ink-mid transition hover:border-alex/50"
          title="Cor do texto">
          <span aria-hidden="true">A</span>
          <input type="color" class="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
            value=${colorValue(style.color, '#1d1d1f')}
            onInput=${event => onFormat('color', event.target.value)} />
        </label>

        <label class="studio-color-bg flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-2 text-[12px] font-semibold text-ink-mid transition hover:border-alex/50"
          title="Cor de fundo do texto">
          <span aria-hidden="true">▨</span>
          <input type="color" class="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
            value=${colorValue(style.bg, '#ffffff')}
            onInput=${event => onFormat('bg', event.target.value)} />
        </label>

        <button type="button" class=${tool(isActive(style.weight === '700'))}
          title="Negrito (Ctrl+B)"
          onMouseDown=${event => event.preventDefault()}
          onClick=${() => onFormat('bold')}>B</button>

        <button type="button" class=${tool('italic')}
          title="Itálico (Ctrl+I)"
          onMouseDown=${event => event.preventDefault()}
          onClick=${() => onFormat('italic')}>I</button>

        ${ALIGN_TOKENS.filter(token => token !== 'justify').map(token => html`
          <button key=${token} type="button" class=${tool(isActive(style.align === token))}
            title=${`Alinhar ${token}`}
            onMouseDown=${event => event.preventDefault()}
            onClick=${() => onFormat('align', token)}>${ALIGN_ICONS[token]}</button>`)}

        <button type="button" class=${tool()} title="Limpar formatação do bloco"
          onClick=${() => onFormat('clear')}>⌫</button>
      </div>

      <span class="studio-toolbar-sep mx-1 h-6 w-px bg-line" aria-hidden="true"></span>

      <!-- Grupo 3 · Histórico e viewport -->
      <div class="studio-toolbar-group flex items-center gap-1" role="group" aria-label="Histórico e visualização">
        <button type="button" class=${tool()} title="Desfazer (Ctrl+Z)" disabled=${!store.canUndo()}
          onClick=${() => store.undo()}>↶</button>
        <button type="button" class=${tool()} title="Refazer" disabled=${!store.canRedo()}
          onClick=${() => store.redo()}>↷</button>

        ${VIEWPORTS.map(item => html`
          <button key=${item.device} type="button" class=${tool(isActive(store.device === item.device))}
            title=${item.title} onClick=${() => store.setDevice(item.device)}>${item.icon}</button>`)}
      </div>

      <div class="studio-toolbar-spacer flex-1" aria-hidden="true"></div>

      <div class="studio-toolbar-group flex items-center gap-1">
        <button type="button" class=${tool()} title="Formulário e mídia da página"
          onClick=${() => onOpenDrawer('form')}>⚙ Página</button>
        <button type="button" class=${tool()} title="Estudo de negócio com IA"
          onClick=${() => onOpenDrawer('study')}>🧠 Estudo</button>
        <button type="button" class=${tool()} title="Co-Pilot de conteúdo"
          onClick=${() => onOpenDrawer('copilot')}>🤖 IA</button>
        <button type="button" class=${tool(isActive(sourceOpen))} title="Ver e editar o Markdown original"
          onClick=${onToggleSource}>‹› Markdown</button>
      </div>
    </div>`;
}

