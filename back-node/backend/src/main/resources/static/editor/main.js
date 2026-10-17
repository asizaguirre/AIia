/**
 * Ponte entre o editor visual (React) e o app.js legado.
 *
 * O textarea #editorPageContent continua sendo a fonte de verdade enviada no
 * submit. O editor visual apenas:
 *   markdown -> blocos -> tela   e   tela -> markdown -> textarea (+ evento input)
 * Assim prévia, IA, upload, salvar e publicar seguem funcionando sem mudanças.
 */
import React, { useEffect, useRef, useState } from '../vendor/react.js';
import { createRoot } from '../vendor/react-dom.js';
import { html } from './h.js';
import { useEditorState } from './store.js';
import { Studio } from './Studio.js';

const MODE_BUTTONS = {
  form: 'btnModeForm',
  study: 'btnModeStudy',
  copilot: 'btnModeCopilot',
};

function element(id) {
  return document.getElementById(id);
}

function EditorApp({ onReady }) {
  const textarea = useRef(element('editorPageContent'));
  const lastWritten = useRef(null);
  const [tick, setTick] = useState(0);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const writeMarkdown = markdown => {
    const field = textarea.current;
    lastWritten.current = markdown;
    if (!field || field.value === markdown) return;
    field.value = markdown;
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  };

  const store = useEditorState({ onContentChange: writeMarkdown });

  /** Conteúdo veio de fora (template, IA, abertura de página, upload): relê os blocos. */
  const syncFromSource = () => {
    const field = textarea.current;
    if (!field) return;
    if (field.value === lastWritten.current || field.value === store.toMarkdown()) return;
    lastWritten.current = field.value;
    store.loadMarkdown(field.value);
    setTick(value => value + 1);
  };

  useEffect(() => {
    const field = textarea.current;
    if (!field) return undefined;
    lastWritten.current = field.value || '';
    store.loadMarkdown(field.value || '');
    const onExternalInput = () => {
      if (field.value === lastWritten.current) return;
      syncFromSource();
    };
    field.addEventListener('input', onExternalInput);

    const status = element('editorStatus');
    let observer = null;
    const ObserverCtor = window.MutationObserver || window.WebKitMutationObserver;
    if (status && ObserverCtor) {
      observer = new ObserverCtor(() => setSaving(false));
      observer.observe(status, { childList: true, characterData: true, subtree: true });
    }
    return () => {
      field.removeEventListener('input', onExternalInput);
      if (observer) observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!onReady) return undefined;
    onReady({ store, syncFromSource, setSourceOpen, refresh: () => setTick(value => value + 1) });
    return undefined;
  });

  const setMeta = patch => {
    Object.entries(patch).forEach(([key, value]) => {
      const field = key === 'slug' ? element('editorPageSlug') : element('editorPageTitle');
      if (!field) return;
      field.value = value;
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    setTick(value => value + 1);
  };

  const save = () => {
    const form = element('pageEditorForm');
    if (!form) return;
    setSaving(true);
    window.setTimeout(() => setSaving(false), 6000);
    if (typeof form.requestSubmit === 'function') form.requestSubmit();
    else form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  };

  const openDrawer = panel => {
    const button = element(MODE_BUTTONS[panel] || 'btnModeForm');
    if (button) button.click();
  };

  const toggleSource = () => {
    const next = !sourceOpen;
    setSourceOpen(next);
    document.body.classList.toggle('editor-source-open', next);
    const field = textarea.current;
    if (field && next) field.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const bridge = {
    tick,
    saving,
    sourceOpen,
    meta: {
      slug: (element('editorPageSlug') && element('editorPageSlug').value) || '',
      title: (element('editorPageTitle') && element('editorPageTitle').value) || '',
    },
    setMeta,
    save,
    openDrawer,
    toggleSource,
    notify: message => {
      const status = element('editorStatus');
      if (status) status.textContent = message;
    },
  };

  return html`<${Studio} store=${store} bridge=${bridge} />`;
}

export function mount() {
  const textarea = element('editorPageContent');
  const container = element('editorPreviewContainer') || element('editorPreview');
  const tab = element('pageEditorTab');
  if (!textarea || !container || !tab || element('visualEditorRoot')) return;

  const host = document.createElement('div');
  host.id = 'visualEditorRoot';
  host.className = 'visual-editor-host';
  container.insertBefore(host, container.firstChild);
  container.classList.add('has-visual-editor');

  const root = createRoot(host);
  root.render(React.createElement(EditorApp, {
    onReady: api => {
      window.VisualEditor = api;
    },
  }));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
  mount();
}
