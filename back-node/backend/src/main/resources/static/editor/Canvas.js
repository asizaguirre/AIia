/**
 * Editor Visual Central (Canvas).
 *
 * Renderiza os blocos dentro de um "documento" centralizado — folha branca,
 * cantos arredondados e sombra — sobre um fundo claro. Clique seleciona,
 * duplo clique edita, arrastar reordena e o teclado cuida do resto:
 *   Esc      → sai da edição / limpa seleção
 *   Enter/F2 → entra em edição
 *   Delete   → apaga o bloco     Backspace → duplica
 *   Ctrl+↑/↓ → move o bloco
 */
import { useEffect, useState } from '../vendor/react.js';
import { html } from './h.js';
import { BlockView } from './BlockView.js';

const SHEET_WIDTH = {
  desktop: 'max-w-[880px]',
  tablet: 'max-w-[760px]',
  mobile: 'max-w-[430px]',
};

export function Canvas({ store, editingId, setEditingId, onConfig, onFloatAction }) {
  const [dragId, setDragId] = useState(null);
  const [dropId, setDropId] = useState(null);

  const activate = (id, options = {}) => {
    store.setSelectedId(id);
    setEditingId(options.edit ? id : null);
  };

  useEffect(() => {
    const onKeyDown = event => {
      const target = event.target;
      const typing = target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      const selected = store.selectedId;

      if (event.key === 'Escape' && !typing) { store.setSelectedId(null); setEditingId(null); return; }
      if (typing || !selected) return;

      if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); setEditingId(selected); return; }
      if (event.key === 'Delete') { event.preventDefault(); onFloatAction('delete', selected); return; }
      if (event.key === 'Backspace') { event.preventDefault(); onFloatAction('duplicate', selected); return; }
      if (event.key === 'ArrowUp' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault(); onFloatAction('up', selected); return;
      }
      if (event.key === 'ArrowDown' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault(); onFloatAction('down', selected); return;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [store, onFloatAction, setEditingId]);

  const handleDrop = targetId => {
    if (dragId) store.reorderBlocks(dragId, targetId);
    setDragId(null);
    setDropId(null);
  };

  const width = SHEET_WIDTH[store.device] || SHEET_WIDTH.desktop;

  return html`
    <div
      class="studio-canvas min-h-full bg-canvas px-3 py-6 sm:px-8 sm:py-10"
      onMouseDown=${event => { if (event.target === event.currentTarget) { store.setSelectedId(null); setEditingId(null); } }}>
      <div class=${`studio-document mx-auto ${width} min-h-[700px] rounded-2xl bg-white px-6 py-10 shadow-page ring-1 ring-black/5 transition-all duration-300 sm:px-12`}>

        ${store.blocks.length === 0 && html`
          <div class="studio-empty flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-6 py-14 text-center">
            <span class="text-2xl" aria-hidden="true">📄</span>
            <strong class="text-sm font-bold text-ink">Página pronta para edição</strong>
            <span class="max-w-md text-xs text-ink-soft">
              Selecione um modelo no menu <b>Template</b> no topo, ou use os botões <b>+ Texto</b>, <b>+ Imagem</b>, <b>+ Tabela</b>, <b>+ Botão CTA</b>, <b>+ WhatsApp</b> para construir sua página de vendas.
            </span>
          </div>`}

        ${store.blocks.map((block, index) => html`
          <div
            key=${block.id}
            class=${`studio-block-slot relative ${dropId === block.id ? 'is-drop-target before:absolute before:inset-x-0 before:-top-1 before:h-[3px] before:rounded before:bg-alex before:content-[""] before:shadow-[0_0_12px_rgba(0,113,227,0.7)]' : ''}`}
            onDragOver=${event => { event.preventDefault(); setDropId(block.id); }}
            onDragLeave=${() => setDropId(current => (current === block.id ? null : current))}
            onDrop=${event => { event.preventDefault(); handleDrop(block.id); }}>
            <${BlockView}
              block=${block}
              store=${store}
              index=${index}
              total=${store.blocks.length}
              selected=${store.selectedId === block.id}
              editing=${editingId === block.id}
              onActivate=${activate}
              onConfig=${onConfig}
              onFloatAction=${onFloatAction}
              onDragStart=${(event, id) => { setDragId(id); event.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd=${() => { setDragId(null); setDropId(null); }} />
          </div>`)}

        <div
          class="studio-canvas-tail mt-6 cursor-pointer rounded-xl border border-dashed border-black/15 px-4 py-3 text-center text-xs font-semibold text-ink-soft transition hover:border-alex/60 hover:bg-alex-soft hover:text-alex"
          onMouseDown=${event => event.stopPropagation()}
          onClick=${() => onFloatAction('append')}>
          ＋ clique para adicionar um bloco no fim da página
        </div>
      </div>
    </div>`;
}
