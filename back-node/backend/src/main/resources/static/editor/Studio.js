/**
 * Raiz do editor visual: toolbar no topo, canvas de blocos no centro, modais
 * acoplados e a ponte com os campos/fluxos que já existiam (slug, título, IA,
 * upload, salvar e publicar).
 */
import { useCallback, useMemo, useState } from '../vendor/react.js';
import { html } from './h.js';
import { Canvas } from './Canvas.js';
import { EditorHeader } from './Header.js';
import { Toolbar } from './Toolbar.js';
import { FieldsModal, MediaModal, PricingModal } from './Modals.js';
import { cssFromStyle, htmlToInline } from './markdown.js';
import { runInlineCommand, selectionInside } from './commands.js';

const CONFIG_FIELDS = {
  cta: {
    title: 'Botão de ação (CTA)',
    fields: [
      { name: 'label', label: 'Texto do botão', placeholder: 'Agendar avaliação' },
      { name: 'url', label: 'Destino do botão', placeholder: 'https://…', type: 'url' },
    ],
  },
  whatsapp: {
    title: 'Botão de WhatsApp',
    fields: [
      { name: 'phone', label: 'Número com DDI e DDD', placeholder: '5511999999999' },
      { name: 'label', label: 'Texto do botão', placeholder: 'Falar no WhatsApp' },
      { name: 'message', label: 'Mensagem pré-preenchida', type: 'textarea', rows: 2 },
    ],
  },
  chatbot: {
    title: 'Chatbot da página',
    fields: [
      { name: 'name', label: 'Nome do assistente', placeholder: 'Concierge THE HOUSE' },
      { name: 'instructions', label: 'Instruções de resposta', type: 'textarea', rows: 4 },
    ],
  },
  youtube: { title: 'Vídeo do YouTube', fields: [{ name: 'url', label: 'Link do vídeo', placeholder: 'https://www.youtube.com/watch?v=…', type: 'url' }] },
  highlight: { title: 'Seção destacada', fields: [{ name: 'color', label: 'Cor de destaque', type: 'color' }] },
  image: { title: 'Imagem', fields: [{ name: 'alt', label: 'Legenda / texto alternativo', placeholder: 'Fachada à noite' }] },
  video: { title: 'Vídeo', fields: [{ name: 'caption', label: 'Título do vídeo', placeholder: 'Apresentação em Vídeo' }] },
  heading: {
    title: 'Nível do título',
    fields: [{ name: 'level', label: 'Nível (1 = maior)', placeholder: '1' }],
  },
};

function extractYoutubeId(value) {
  const match = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(value || '');
  return match ? match[1] : (value || '').trim();
}

export function Studio({ store, bridge }) {
  const [editingId, setEditingId] = useState(null);
  const [modal, setModal] = useState(null);
  const activeBlock = useMemo(() => store.getBlock(store.selectedId), [store, store.selectedId]);

  const escapeId = (window.CSS && window.CSS.escape)
    ? window.CSS.escape
    : value => String(value).replace(/["\\]/g, '\\$&');
  const editableOf = id => document.querySelector(`[data-editable-root="${escapeId(id)}"]`);

  /** DOM editado -> blocos. É o único caminho de escrita do texto. */
  const syncFromDom = useCallback((id, element) => {
    const next = htmlToInline(element);
    const block = store.getBlock(id);
    if (!block) return;
    if (block.type === 'list') {
      store.updateBlock(id, { items: next.split('\n').filter(item => item.trim()) });
    } else {
      store.updateBlock(id, { text: next });
    }
  }, [store]);

  /**
   * Decide entre comando inline (há seleção de texto) e comando no bloco.
   * Sem seleção, o mesmo botão mexe em block.style — que vira [block …].
   */
  const applyFormat = useCallback((kind, value) => {
    const id = store.selectedId;
    if (!id) { bridge.notify('Selecione um bloco na tela para aplicar a formatação.'); return; }
    const block = store.getBlock(id);
    if (!block) return;
    const editable = editableOf(id);
    const hasSelection = editable && selectionInside(editable) && !selectionInside(editable).isEmpty;

    if (kind === 'clear') {
      if (hasSelection) {
        runInlineCommand(editable, 'removeFormat');
        syncFromDom(id, editable);
        return;
      }
      store.updateBlock(id, { style: {} });
      return;
    }

    if (kind === 'align') {
      store.updateBlock(id, current => ({ style: { ...current.style, align: current.style.align === value ? null : value } }));
      return;
    }

    if (kind === 'bold' || kind === 'italic') {
      if (!editable || !hasSelection) {
        if (kind === 'italic') {
          bridge.notify('Selecione o texto para aplicar itálico (Ctrl+I).');
          return;
        }
        store.updateBlock(id, current => ({
          style: { ...current.style, weight: current.style.weight === '700' ? null : '700' },
        }));
        if (!editable) bridge.notify('Este bloco não aceita texto — use a configuração dele.');
        return;
      }
      setEditingId(id);
      runInlineCommand(editable, kind);
      syncFromDom(id, editable);
      return;
    }

    if (kind === 'color' || kind === 'bg') {
      if (hasSelection) {
        runInlineCommand(editable, kind === 'color' ? 'foreColor' : 'hiliteColor', value);
        syncFromDom(id, editable);
        return;
      }
      store.updateBlock(id, current => ({ style: { ...current.style, [kind]: value } }));
      return;
    }

    if (kind === 'size' || kind === 'font') {
      if (hasSelection) {
        const style = kind === 'size' ? { size: value } : { font: value };
        const range = selectionInside(editable).range;
        const span = document.createElement('span');
        span.setAttribute('style', cssFromStyle(style));
        span.setAttribute('data-style', kind === 'size' ? `size=${value}` : `font=${value}`);
        try {
          range.surroundContents(span);
        } catch (error) {
          span.appendChild(range.extractContents());
          range.insertNode(span);
        }
        syncFromDom(id, editable);
        return;
      }
      store.updateBlock(id, current => ({ style: { ...current.style, [kind]: value } }));
      return;
    }
  }, [store, syncFromDom, bridge]);

  const openConfig = useCallback(block => {
    if (block.type === 'image') { setModal({ kind: 'media', block, mediaKind: 'image' }); return; }
    if (block.type === 'video') { setModal({ kind: 'media', block, mediaKind: 'video' }); return; }
    if (block.type === 'pricing') { setModal({ kind: 'pricing', block }); return; }
    const config = CONFIG_FIELDS[block.type];
    if (!config) { bridge.notify('Este bloco é editado direto na tela.'); return; }
    setModal({ kind: 'fields', block, config });
  }, [bridge]);

  const applyConfig = useCallback(values => {
    if (!modal) return;
    const block = modal.block;
    if (modal.kind === 'pricing') {
      store.updateBlock(block.id, { headers: values.headers, rows: values.rows });
    } else if (block.type === 'youtube') {
      store.updateBlock(block.id, { url: extractYoutubeId(values.url) });
    } else if (block.type === 'heading') {
      const level = Math.min(3, Math.max(1, parseInt(values.level, 10) || 1));
      store.updateBlock(block.id, { level });
    } else if (modal.kind === 'media') {
      const patch = { url: values.url };
      if (block.type === 'image' && !block.alt && values.label) patch.alt = values.label;
      if (block.type === 'video' && values.label && (!block.caption || block.caption === 'Vídeo')) patch.caption = values.label;
      store.updateBlock(block.id, patch);
    } else {
      store.updateBlock(block.id, values);
    }
    store.setSelectedId(block.id);
    setModal(null);
  }, [modal, store]);

  /** Botões da mini barra flutuante + rodapé do canvas. */
  const handleFloatAction = useCallback((action, id) => {
    if (action === 'append') { const created = store.insertBlock('paragraph', {}, store.blocks.length ? store.blocks[store.blocks.length - 1].id : null); setEditingId(created.id); return; }
    if (!id) return;
    if (action === 'up') store.moveBlock(id, 'up');
    else if (action === 'down') store.moveBlock(id, 'down');
    else if (action === 'duplicate') store.duplicateBlock(id);
    else if (action === 'delete') { store.removeBlock(id); setEditingId(null); }
  }, [store]);

  const handleInsert = useCallback(item => {
    const props = item.type === 'image' || item.type === 'video' || item.type === 'youtube' ? { url: '' } : {};
    const created = store.insertBlock(item.type, props);
    setEditingId(item.type === 'paragraph' || item.type === 'heading' || item.type === 'subheading' ? created.id : null);
    if (item.needsConfig || item.needsMedia) openConfig(created);
  }, [store, openConfig]);

  return html`
    <div class="studio-root flex min-h-full flex-col bg-canvas font-sans text-ink">
      <${EditorHeader} store=${store} bridge=${bridge} />

      <${Toolbar}
        store=${store}
        activeBlock=${activeBlock}
        sourceOpen=${bridge.sourceOpen}
        onFormat=${applyFormat}
        onInsert=${handleInsert}
        onOpenDrawer=${panel => bridge.openDrawer(panel)}
        onToggleSource=${() => bridge.toggleSource()}
      />

      <main class="studio-stage flex-1">
        <${Canvas}
          store=${store}
          editingId=${editingId}
          setEditingId=${setEditingId}
          onConfig=${openConfig}
          onFloatAction=${handleFloatAction}
        />
      </main>

      ${modal && modal.kind === 'media' && html`
        <${MediaModal} block=${modal.block} kind=${modal.mediaKind}
          onPick=${applyConfig} onClose=${() => setModal(null)} />`}

      ${modal && modal.kind === 'pricing' && html`
        <${PricingModal} block=${modal.block}
          onSubmit=${applyConfig} onClose=${() => setModal(null)} />`}

      ${modal && modal.kind === 'fields' && html`
        <${FieldsModal} title=${modal.config.title} block=${modal.block} fields=${modal.config.fields}
          onSubmit=${applyConfig} onClose=${() => setModal(null)} />`}
    </div>`;
}

