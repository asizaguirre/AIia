/**
 * Cabeçalho do editor: identidade da página + ações de publicação.
 *
 * - Slug  -> alimenta o input legado #editorPageSlug (fluxo de salvar continua igual)
 * - Título -> alimenta #editorPageTitle
 * - Templates -> reutiliza o #templateSelect legado: escolher uma opção dispara
 *   o "change" dele, então todo o fluxo de template/IA do app.js continua valendo.
 */
import { useState } from '../vendor/react.js';
import { html } from './h.js';

function readTemplates() {
  const legacy = document.getElementById('templateSelect');
  if (!legacy) return [];
  return Array.from(legacy.options)
    .filter(option => option.value)
    .map(option => ({ value: option.value, label: option.textContent.trim() }));
}

function copyText(value) {
  const fallback = () => {
    const scratch = document.createElement('textarea');
    scratch.value = value;
    scratch.setAttribute('readonly', '');
    scratch.style.position = 'fixed';
    scratch.style.opacity = '0';
    document.body.appendChild(scratch);
    scratch.select();
    try { document.execCommand('copy'); } catch (error) { /* navegador bloqueou */ }
    document.body.removeChild(scratch);
  };
  const clipboard = window.navigator && window.navigator.clipboard;
  if (clipboard && clipboard.writeText) {
    clipboard.writeText(value).then(fallback, fallback);
  } else {
    fallback();
  }
}

export function EditorHeader({ store, bridge }) {
  const [template, setTemplate] = useState('');
  const templates = readTemplates();
  const slug = (bridge.meta.slug || '').trim();

  const applyTemplate = value => {
    setTemplate(value);
    const legacy = document.getElementById('templateSelect');
    if (!legacy || !value) return;
    legacy.value = value;
    legacy.dispatchEvent(new window.Event('change', { bubbles: true }));
    bridge.notify('Template aplicado — revise o conteúdo e clique em Publicar.');
  };

  const copyLink = () => {
    if (!slug) { bridge.notify('Defina o endpoint (slug) antes de copiar o link.'); return; }
    const url = `${window.location.origin}/public/${slug}`;
    copyText(url);
    if (typeof window.showToast === 'function') window.showToast(`📋 Link copiado: ${url}`);
    else bridge.notify(`Link copiado: ${url}`);
  };

  return html`
    <header class="studio-header sticky top-0 z-40 flex flex-wrap items-center gap-2 border-b border-line bg-white/90 px-4 py-3 backdrop-blur-xl">
      <div class="studio-field-slug flex items-center gap-1 rounded-xl border border-line bg-black/5 px-3 py-2 transition focus-within:border-alex/60 focus-within:bg-white">
        <span class="font-mono text-[11px] select-none text-ink-soft">/public/</span>
        <input
          class="studio-slug w-40 bg-transparent font-mono text-[13px] text-ink outline-none placeholder:text-ink-soft"
          value=${bridge.meta.slug}
          placeholder="thehouse"
          aria-label="Endpoint da página"
          onInput=${event => bridge.setMeta({ slug: event.target.value })} />
      </div>

      <input
        class="studio-title min-w-[220px] flex-1 rounded-xl border border-line bg-black/5 px-3 py-2 text-sm font-semibold text-ink outline-none transition placeholder:font-normal placeholder:text-ink-soft focus:border-alex/60 focus:bg-white"
        value=${bridge.meta.title}
        placeholder="Título da Página"
        aria-label="Título da página"
        onInput=${event => bridge.setMeta({ title: event.target.value })} />

      <select
        class="studio-templates max-w-[260px] cursor-pointer rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-ink-mid outline-none transition hover:border-alex/50 focus:border-alex/60"
        value=${template}
        aria-label="Template da página"
        onChange=${event => applyTemplate(event.target.value)}>
        <option value="">Template em branco</option>
        ${templates.map(item => html`<option key=${item.value} value=${item.value}>${item.label}</option>`)}
      </select>

      <div class="studio-header-actions ml-auto flex items-center gap-2">
        <span class=${`studio-dirty rounded-full px-2 py-1 text-[11px] font-semibold ${store.dirty ? 'bg-amber-100 text-amber-700' : 'text-ink-soft'}`}>
          ${store.dirty ? 'alterações não salvas' : 'sincronizado'}
        </span>

        <button
          type="button"
          class="studio-copy-link rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-ink-mid transition hover:border-alex/60 hover:text-alex"
          title="Copiar o link público da página"
          onClick=${copyLink}>
          📋 Copiar Link
        </button>

        <button
          type="button"
          class="studio-save-btn rounded-full bg-alex px-5 py-2 text-xs font-bold text-white shadow-[0_10px_25px_-10px_rgba(0,113,227,0.9)] transition hover:bg-alex-dark disabled:opacity-60"
          disabled=${bridge.saving}
          onClick=${() => bridge.save()}>
          ${bridge.saving ? 'Publicando…' : '🚀 Publicar'}
        </button>
      </div>
    </header>`;
}
