/**
 * Cabeçalho do Editor Visual Unificado:
 * - Botão Voltar para a lista de páginas
 * - Endpoint da URL (/public/<slug>)
 * - Título da Página
 * - ÚNICA COMBO com todos os templates de negócio organizados por nicho
 * - Status de sincronização
 * - Copiar Link Público
 * - Botão Salvar e Publicar
 */
import { useState } from '../vendor/react.js';
import { html } from './h.js';

export const TEMPLATE_CATEGORIES = [
  {
    group: '🍽️ Gastronomia, Restaurantes & Delivery',
    items: [
      { value: 'gastro_menu', label: '📜 Cardápio Completo (Pratos, Fotos & Preços)' },
      { value: 'gastro_burgers', label: '🍔 Hamburgueria Artesanal & Combos' },
      { value: 'gastro_pizzaria', label: '🍕 Pizzaria Forno a Lenha & Massas' },
      { value: 'gastro_cafe', label: '☕ Cafeteria Especial & Confeitaria Fina' },
      { value: 'gastro_degustacao', label: '🍷 Menu Degustação do Chef & Reservas' },
    ],
  },
  {
    group: '🏠 Imóveis, Hospedagem & Hotéis',
    items: [
      { value: 'house_mansao', label: '🏰 THE HOUSE — Mansão Contemporânea de Alto Luxo' },
      { value: 'hotel_quarto_luxo', label: '🛏️ Suíte Master / Quarto de Hotel' },
      { value: 'pousada_chale', label: '🏡 Chalé & Pousada com Vista e Café' },
      { value: 'imovel_apartamento', label: '🏢 Apartamento Alto Padrão' },
    ],
  },
  {
    group: '🛍️ Varejo, E-commerce & Produtos',
    items: [
      { value: 'sales_catalogo', label: '🛍️ Catálogo Geral de Produtos com Galeria' },
      { value: 'sales_eletronicos', label: '📱 Eletrônicos & Smartphones' },
      { value: 'sales_moda', label: '👗 Moda & Vestuário Exclusivo' },
    ],
  },
  {
    group: '🩺 Saúde, Clínicas & Estética',
    items: [
      { value: 'health_clinica', label: '🩺 Clínica Médica Integrada' },
      { value: 'health_odonto', label: '🦷 Clínica Odontológica & Estética' },
      { value: 'health_estetica', label: '💆‍♀️ Centro de Estética Avançada' },
    ],
  },
  {
    group: '⚖️ Jurídico & Advocacia',
    items: [
      { value: 'law_empresarial', label: '⚖️ Advocacia Empresarial & Contratos' },
      { value: 'law_trabalhista', label: '🏛️ Assessoria Jurídica Trabalhista' },
    ],
  },
  {
    group: '🚀 Tecnologia, SaaS & Serviços',
    items: [
      { value: 'saas_plataforma', label: '🚀 Plataforma SaaS de IA & Automação' },
      { value: 'saas_consultoria', label: '💼 Consultoria em Transformação Digital' },
    ],
  },
  {
    group: '🏋️ Fitness, Academias & Treinamento',
    items: [
      { value: 'fitness_academia', label: '🏋️ Centro de Treinamento, Musculação & Planos' },
      { value: 'fitness_personal', label: '🏃‍♂️ Personal Trainer & Consultoria' },
    ],
  },
  {
    group: '🎓 Educação, Cursos & Mentorias',
    items: [
      { value: 'edu_mentoria', label: '🎓 Mentoria Executiva de Alta Performance' },
      { value: 'edu_curso_online', label: '💻 Curso Online com Certificado' },
    ],
  },
  {
    group: '🚗 Automotivo & Veículos',
    items: [
      { value: 'auto_veiculos', label: '🚗 Catálogo de Veículos Novos & Seminovos' },
      { value: 'auto_detailing', label: '✨ Estética Automotiva & Vitrificação' },
    ],
  },
  {
    group: '📊 Relatórios & Auditorias',
    items: [
      { value: 'report_auditoria', label: '📊 Relatório Executivo de Auditoria' },
      { value: 'report_entrega', label: '📑 Entrega Formal de Projeto de IA' },
    ],
  },
];

function copyText(value) {
  const fallback = () => {
    const scratch = document.createElement('textarea');
    scratch.value = value;
    scratch.setAttribute('readonly', '');
    scratch.style.position = 'fixed';
    scratch.style.opacity = '0';
    document.body.appendChild(scratch);
    scratch.select();
    try { document.execCommand('copy'); } catch (error) { /* ignorar */ }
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
  const slug = (bridge.meta.slug || '').trim();

  const goBack = () => {
    const btn = document.getElementById('closePageEditorBtn');
    if (btn) {
      btn.click();
    } else if (typeof window.activateWorkspaceTab === 'function') {
      window.activateWorkspaceTab('publishTab');
    }
  };

  const applyTemplate = value => {
    setTemplate(value);
    if (!value) {
      bridge.setMeta({ slug: '', title: '' });
      store.loadMarkdown('');
      const field = document.getElementById('editorPageContent');
      if (field) {
        field.value = '';
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      }
      bridge.notify('Página em branco pronta.');
      return;
    }

    const tpl = (window.PAGE_TEMPLATES && window.PAGE_TEMPLATES[value]) || null;
    if (tpl) {
      bridge.setMeta({ slug: tpl.slug || '', title: tpl.title || '' });
      if (tpl.content) {
        store.loadMarkdown(tpl.content);
        const field = document.getElementById('editorPageContent');
        if (field) {
          field.value = tpl.content;
          field.dispatchEvent(new window.Event('input', { bubbles: true }));
        }
      }
      bridge.notify(`✨ Modelo "${tpl.title || value}" carregado! Edite diretamente na tela.`);
      if (typeof window.showToast === 'function') {
        window.showToast(`✨ Template aplicado: ${tpl.title || value}`);
      }
    } else {
      const legacy = document.getElementById('templateSelect');
      if (legacy) {
        legacy.value = value;
        legacy.dispatchEvent(new window.Event('change', { bubbles: true }));
      }
    }
  };

  const copyLink = () => {
    if (!slug) { bridge.notify('Defina o endpoint (slug) antes de copiar o link.'); return; }
    const url = `${window.location.origin}/public/${slug}`;
    copyText(url);
    if (typeof window.showToast === 'function') window.showToast(`📋 Link copiado: ${url}`);
    else bridge.notify(`Link copiado: ${url}`);
  };

  return html`
    <header class="studio-header sticky top-0 z-40 flex flex-wrap items-center gap-2 border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur-xl shadow-xs">
      <!-- Botão Voltar -->
      <button
        type="button"
        class="studio-back-btn flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/60 hover:text-alex hover:bg-black/5"
        title="Voltar para a lista de páginas públicas"
        onClick=${goBack}>
        <span aria-hidden="true">←</span>
        <span>Voltar</span>
      </button>

      <!-- Campo Slug da URL -->
      <div class="studio-field-slug flex items-center gap-1 rounded-xl border border-line bg-black/5 px-3 py-1.5 transition focus-within:border-alex/60 focus-within:bg-white">
        <span class="font-mono text-[11px] select-none text-ink-soft">/public/</span>
        <input
          class="studio-slug w-36 bg-transparent font-mono text-[12px] text-ink outline-none placeholder:text-ink-soft"
          value=${bridge.meta.slug}
          placeholder="thehouse"
          aria-label="Endpoint da página"
          onInput=${event => bridge.setMeta({ slug: event.target.value })} />
      </div>

      <!-- Título da Página -->
      <input
        class="studio-title min-w-[200px] flex-1 rounded-xl border border-line bg-black/5 px-3 py-1.5 text-xs font-semibold text-ink outline-none transition placeholder:font-normal placeholder:text-ink-soft focus:border-alex/60 focus:bg-white"
        value=${bridge.meta.title}
        placeholder="Título da Página Pública"
        aria-label="Título da página"
        onInput=${event => bridge.setMeta({ title: event.target.value })} />

      <!-- ÚNICA COMBO com todos os templates possíveis -->
      <div class="flex items-center gap-1.5">
        <span class="text-[11px] font-bold text-alex hidden sm:inline">Template:</span>
        <select
          class="studio-templates max-w-[280px] cursor-pointer rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink-mid outline-none transition hover:border-alex/50 focus:border-alex/60 shadow-xs"
          value=${template}
          aria-label="Template de Negócio"
          onChange=${event => applyTemplate(event.target.value)}>
          <option value="">📄 Página em branco (Sem template)</option>
          ${TEMPLATE_CATEGORIES.map(category => html`
            <optgroup key=${category.group} label=${category.group}>
              ${category.items.map(item => html`
                <option key=${item.value} value=${item.value}>${item.label}</option>
              `)}
            </optgroup>
          `)}
        </select>
      </div>

      <!-- Ações de publicação -->
      <div class="studio-header-actions ml-auto flex items-center gap-2">
        <span class=${`studio-dirty rounded-full px-2 py-0.5 text-[10px] font-semibold ${store.dirty ? 'bg-amber-100 text-amber-700' : 'text-ink-soft'}`}>
          ${store.dirty ? 'alterações pendentes' : 'sincronizado'}
        </span>

        <button
          type="button"
          class="studio-copy-link rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink-mid transition hover:border-alex/60 hover:text-alex shadow-xs"
          title="Copiar o link público da página"
          onClick=${copyLink}>
          📋 Copiar Link
        </button>

        <button
          type="button"
          class="studio-save-btn rounded-full bg-alex px-4 py-1.5 text-xs font-bold text-white shadow-[0_10px_25px_-10px_rgba(0,113,227,0.9)] transition hover:bg-alex-dark disabled:opacity-60"
          disabled=${bridge.saving}
          onClick=${() => bridge.save()}>
          ${bridge.saving ? 'Publicando…' : '🚀 Publicar Página'}
        </button>
      </div>
    </header>`;
}
