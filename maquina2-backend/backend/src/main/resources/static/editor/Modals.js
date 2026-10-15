/**
 * Modais acoplados ao editor (estilizados com Tailwind):
 *  · upload/galeria de imagem e vídeo  (MediaModal)
 *  · configuração de CTA / WhatsApp / chatbot / YouTube / cor (FieldsModal)
 *  · edição da tabela de preços         (PricingModal)
 */
import { useCallback, useEffect, useState } from '../vendor/react.js';
import { html } from './h.js';

const api = path => (typeof window.getApiUrl === 'function' ? window.getApiUrl(path) : path);

export function ModalShell({ title, subtitle, onClose, children, width }) {
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return html`
    <div class="studio-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
      onMouseDown=${event => { if (event.target === event.currentTarget) onClose(); }}>
      <div class="studio-modal max-h-[86vh] w-full overflow-y-auto rounded-2xl bg-white shadow-pop ring-1 ring-black/10"
        role="dialog" aria-modal="true" aria-label=${title} style=${width ? { maxWidth: width } : null}>
        <header class="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h3 class="text-sm font-bold text-ink">${title}</h3>
            ${subtitle && html`<p class="mt-0.5 text-xs text-ink-soft">${subtitle}</p>`}
          </div>
          <button type="button" class="studio-modal-close text-xl leading-none text-ink-soft transition hover:text-ink"
            onClick=${onClose} aria-label="Fechar">×</button>
        </header>
        <div class="px-5 py-4">${children}</div>
      </div>
    </div>`;
}

export function Field({ label, hint, children }) {
  return html`
    <label class="studio-field block text-[11px] font-bold uppercase tracking-wide text-ink-soft">
      <span>${label}</span>
      <div class="mt-1">${children}</div>
      ${hint && html`<em class="mt-1 block text-[11px] font-medium normal-case text-ink-soft">${hint}</em>`}
    </label>`;
}

const INPUT =
  'w-full rounded-lg border border-line bg-black/5 px-3 py-2 text-sm font-normal normal-case text-ink ' +
  'outline-none transition placeholder:text-ink-soft focus:border-alex/60 focus:bg-white';

/** Modal declarativo de CTA / WhatsApp / chatbot / cor / link de vídeo. */
export function FieldsModal({ title, subtitle, block, fields, onSubmit, onClose }) {
  const [draft, setDraft] = useState(() => {
    const initial = {};
    fields.forEach(field => { initial[field.name] = block[field.name] ?? field.defaultValue ?? ''; });
    return initial;
  });

  return html`
    <${ModalShell} title=${title} subtitle=${subtitle} onClose=${onClose}>
      <form class="space-y-3" onSubmit=${event => { event.preventDefault(); onSubmit(draft); }}>
        ${fields.map(field => html`
          <${Field} key=${field.name} label=${field.label} hint=${field.hint}>
            ${field.type === 'textarea'
              ? html`<textarea class=${INPUT} rows=${field.rows || 3} name=${field.name}
                   value=${draft[field.name] || ''} placeholder=${field.placeholder || ''}
                   onInput=${event => setDraft({ ...draft, [field.name]: event.target.value })}></textarea>`
              : html`<input class=${INPUT} type=${field.type || 'text'} name=${field.name}
                   value=${draft[field.name] || ''} placeholder=${field.placeholder || ''}
                   onInput=${event => setDraft({ ...draft, [field.name]: event.target.value })} />`}
          <//Field>`)}
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" class="studio-mini-btn rounded-full border border-line bg-black/5 px-4 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/50 hover:text-ink"
            onClick=${onClose}>Cancelar</button>
          <button type="submit" class="studio-apply-btn rounded-full bg-alex px-4 py-2 text-xs font-bold text-white transition hover:bg-alex-dark">Aplicar</button>
        </div>
      </form>
    <//ModalShell>`;
}


/** Galeria do usuário + upload + link direto. kind: 'image' | 'video' */
export function MediaModal({ block, kind, onPick, onClose }) {
  const [items, setItems] = useState([]);
  const [url, setUrl] = useState(block.url || '');
  const [status, setStatus] = useState('Carregando sua biblioteca…');
  const [uploading, setUploading] = useState(false);
  const label = kind === 'video' ? 'vídeo' : 'imagem';

  const load = useCallback(async () => {
    try {
      const response = await fetch(api('/api/pages/media'));
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      const filtered = (Array.isArray(data) ? data : []).filter(item => !kind || item.type === kind);
      setItems(filtered);
      setStatus(filtered.length ? `${filtered.length} arquivo(s) na sua biblioteca` : 'Sua biblioteca está vazia.');
    } catch (error) {
      setStatus('Não foi possível carregar a biblioteca (você ainda pode colar o link).');
    }
  }, [kind]);

  useEffect(() => { load(); }, [load]);

  const upload = async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setUploading(true);
    setStatus('Enviando…');
    try {
      const response = await fetch(api('/api/pages/media'), { method: 'POST', body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Falha no envio');
      setUrl(data.url);
      setStatus('Arquivo enviado!');
      await load();
    } catch (error) {
      setStatus(`Erro no envio: ${error.message}`);
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  return html`
    <${ModalShell} title="Biblioteca de mídia" subtitle=${`Envie um ${label} novo ou escolha um arquivo já enviado`}
      onClose=${onClose} width="640px">

      <div class="mb-3 flex flex-wrap items-center gap-3">
        <label class="cursor-pointer rounded-full bg-alex px-4 py-2 text-xs font-bold text-white transition hover:bg-alex-dark disabled:opacity-60">
          ${uploading ? 'Enviando…' : `⬆ Enviar ${label}`}
          <input type="file" accept=${kind === 'video' ? 'video/mp4,video/webm' : 'image/*'} disabled=${uploading}
            style=${{ display: 'none' }} onChange=${upload} />
        </label>
        <span class="studio-upload-status text-xs text-ink-soft">${status}</span>
      </div>

      <div class="studio-media-grid grid max-h-[240px] grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2 overflow-y-auto">
        ${items.map(item => html`
          <button key=${item.url} type="button"
            class=${`studio-media-tile relative aspect-square overflow-hidden rounded-lg ring-1 transition ${url === item.url ? 'ring-2 ring-alex' : 'ring-black/10 hover:ring-alex/50'}`}
            title=${item.fileName || item.url} onClick=${() => setUrl(item.url)}>
            ${item.type === 'video'
              ? html`<video class="h-full w-full object-cover" src=${`${item.url}#t=0.5`} preload="metadata"></video>`
              : html`<img class="h-full w-full object-cover" src=${item.url} alt=${item.fileName || ''} loading="lazy" />`}
            <span class="absolute bottom-0.5 right-1 text-[10px]">${item.type === 'video' ? '🎥' : '📷'}</span>
          </button>`)}
      </div>

      <${Field} label=${`Ou cole o link direto do ${label}`}>
        <input class="w-full rounded-lg border border-line bg-black/5 px-3 py-2 text-sm text-ink outline-none transition focus:border-alex/60 focus:bg-white"
          type="url" value=${url} placeholder=${kind === 'video' ? 'https://…/video.mp4' : 'https://…/foto.jpg'}
          onInput=${event => setUrl(event.target.value)} />
      <//Field>

      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="studio-mini-btn rounded-full border border-line bg-black/5 px-4 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/50 hover:text-ink"
          onClick=${onClose}>Cancelar</button>
        <button type="button" class="studio-apply-btn rounded-full bg-alex px-4 py-2 text-xs font-bold text-white transition hover:bg-alex-dark disabled:opacity-50"
          disabled=${!url}
          onClick=${() => {
            const picked = items.find(item => item.url === url);
            onPick({ url, label: picked ? picked.fileName : undefined });
          }}>Usar este arquivo</button>
      </div>
    <//ModalShell>`;
}

/** Editor da tabela de preços (cabeçalhos + linhas), com prévia em tempo real. */
export function PricingModal({ block, onSubmit, onClose }) {
  const [headers, setHeaders] = useState(() => (block.headers || ['Produto', 'Descrição', 'Preço']).slice());
  const [rows, setRows] = useState(() => (block.rows || [['', '', '']]).map(row => row.slice()));

  const setCell = (rowIndex, cellIndex, value) => setRows(previous => previous.map((row, index) => (
    index === rowIndex ? row.map((cell, i) => (i === cellIndex ? value : cell)) : row
  )));

  const inputClass =
    'studio-pricing-cell min-w-0 rounded-lg border border-line bg-black/5 px-2 py-1.5 text-sm text-ink ' +
    'outline-none transition focus:border-alex/60 focus:bg-white';

  return html`
    <${ModalShell} title="Tabela de preços" subtitle="A prévia pública usa exatamente este formato" onClose=${onClose} width="680px">
      <div class="studio-pricing-grid space-y-1.5">
        <div class="studio-pricing-row is-head grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))_34px] gap-1.5">
          ${headers.map((cell, index) => html`
            <input key=${index} class=${`${inputClass} font-semibold`} value=${cell} placeholder=${`Coluna ${index + 1}`}
              onInput=${event => setHeaders(previous => previous.map((item, i) => (i === index ? event.target.value : item)))} />`)}
          <button type="button" class="studio-icon-btn h-[34px] w-[34px] rounded-lg border border-line bg-black/5 text-xs text-ink-mid transition hover:border-alex/50 hover:text-alex"
            title="Adicionar coluna"
            onClick=${() => setHeaders(previous => [...previous, `Coluna ${previous.length + 1}`])}>＋</button>
        </div>

        ${rows.map((row, rowIndex) => html`
          <div key=${rowIndex} class="studio-pricing-row grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))_34px] gap-1.5">
            ${row.map((cell, cellIndex) => html`
              <input key=${cellIndex} class=${inputClass} value=${cell} placeholder="—"
                onInput=${event => setCell(rowIndex, cellIndex, event.target.value)} />`)}
            <button type="button"
              class="studio-icon-btn is-danger h-[34px] w-[34px] rounded-lg border border-line bg-black/5 text-xs text-ink-mid transition hover:border-red-500 hover:text-red-600"
              title="Remover linha"
              onClick=${() => setRows(previous => previous.filter((item, i) => i !== rowIndex))}>✕</button>
          </div>`)}
      </div>

      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" class="studio-mini-btn rounded-full border border-line bg-black/5 px-4 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/50 hover:text-ink"
          onClick=${() => setRows(previous => [...previous, headers.map(() => '')])}>＋ Nova linha</button>
        <button type="button" class="studio-mini-btn rounded-full border border-line bg-black/5 px-4 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/50 hover:text-ink"
          onClick=${onClose}>Cancelar</button>
        <button type="button" class="studio-apply-btn rounded-full bg-alex px-4 py-2 text-xs font-bold text-white transition hover:bg-alex-dark"
          onClick=${() => onSubmit({ headers, rows })}>Aplicar tabela</button>
      </div>
    <//ModalShell>`;
}

