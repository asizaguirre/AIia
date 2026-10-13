/**
 * Mini barra flutuante que aparece acima do bloco selecionado:
 * arrastar para reordenar, configurar (quando o bloco tem opções),
 * mover para cima/baixo, duplicar e apagar.
 */
import { html } from './h.js';
import { BLOCK_LABELS } from './blocks.js';

const ACTIONS = [
  { action: 'up', icon: '↑', title: 'Mover para cima' },
  { action: 'down', icon: '↓', title: 'Mover para baixo' },
  { action: 'duplicate', icon: '⧉', title: 'Duplicar bloco' },
  { action: 'delete', icon: '✕', title: 'Apagar bloco', danger: true },
];

const CONFIG_LABELS = {
  image: 'Enviar / trocar imagem',
  video: 'Enviar / trocar vídeo',
  youtube: 'Colar link do YouTube',
  cta: 'Configurar botão CTA',
  whatsapp: 'Configurar WhatsApp',
  chatbot: 'Configurar chatbot',
  pricing: 'Editar tabela de preços',
  highlight: 'Cor da seção',
};

export function FloatingMenu({ block, index, total, onAction, onConfig, onDragStart, onDragEnd }) {
  const configLabel = CONFIG_LABELS[block.type];
  const baseBtn =
    'studio-float-btn inline-flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-[12px] ' +
    'font-semibold text-ink-mid transition hover:bg-alex-soft hover:text-alex disabled:pointer-events-none disabled:opacity-30';

  return html`
    <div
      class="studio-float-menu absolute -top-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-black/10 bg-white/95 px-2 py-1 shadow-menu backdrop-blur"
      data-floating-menu=${block.id}
      draggable="true"
      onDragStart=${event => onDragStart && onDragStart(event, block.id)}
      onDragEnd=${event => onDragEnd && onDragEnd(event)}>
      <span class="studio-float-drag cursor-grab px-1 text-[11px] text-ink-soft" title="Arrastar para reordenar">⠿</span>

      <span class="studio-float-label hidden rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-bold text-ink-soft sm:inline">
        ${BLOCK_LABELS[block.type] || block.type} · ${index + 1}/${total}</span>

      ${configLabel && html`
        <button
          type="button"
          class="studio-float-config h-6 rounded-full bg-black/5 px-2 text-[11px] font-semibold text-ink-mid transition hover:bg-alex-soft hover:text-alex"
          title=${configLabel}
          onMouseDown=${event => event.preventDefault()}
          onClick=${() => onConfig(block)}>⚙</button>`}

      ${ACTIONS.map(item => html`
        <button
          key=${item.action}
          type="button"
          class=${`${baseBtn} ${item.danger ? 'hover:bg-red-50 hover:text-red-600' : ''}`}
          title=${item.title}
          aria-label=${item.title}
          disabled=${(item.action === 'up' && index === 0) || (item.action === 'down' && index === total - 1)}
          onMouseDown=${event => event.preventDefault()}
          onClick=${() => onAction(item.action, block.id)}>${item.icon}</button>`)}
    </div>`;
}
