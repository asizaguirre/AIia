/**
 * Comandos da toolbar de edição visual.
 *
 * Regra central: se houver seleção de texto dentro do bloco ativo, o comando é
 * inline (vira [span ...]); se não houver, o comando se aplica ao bloco inteiro
 * (style do bloco -> [block ...]). É o que atende "comandos no bloco OU no
 * elemento selecionado".
 *
 * execCommand é usado só como mecanismo de feedback imediato no DOM. O que é
 * persistido vem sempre de htmlToInline(), nunca do HTML produzido por ele.
 */
import { cssFromStyle, htmlToInline, serializeStyleAttributes } from './markdown.js';

export function editableFromTarget(target) {
  if (!target) return null;
  return target.closest('[data-editable-root]');
}

export function selectionInside(editable) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!editable.contains(range.commonAncestorContainer)) return null;
  return { selection, range, isEmpty: selection.isCollapsed };
}

function ensureStyleWithCSS() {
  try {
    document.execCommand('styleWithCSS', false, true);
  } catch (error) {
    /* Firefox aceita sem isto; nada a fazer. */
  }
}

/** Aplica um comando nativo ao texto selecionado dentro do editable. */
export function runInlineCommand(editable, command, value = null) {
  if (!editable) return false;
  const context = selectionInside(editable);
  if (!context || context.isEmpty) return false;
  editable.focus();
  ensureStyleWithCSS();
  try {
    if (command === 'hiliteColor' || command === 'backColor') {
      const ok = document.execCommand('hiliteColor', false, value);
      if (!ok) document.execCommand('backColor', false, value);
    } else {
      document.execCommand(command, false, value);
    }
  } catch (error) {
    return false;
  }
  return true;
}

/** Estado de formatação da seleção atual (para acender os botões da toolbar). */
export function queryCommandState(command) {
  try {
    return document.queryCommandState(command);
  } catch (error) {
    return false;
  }
}

export function currentSelectionStyle(editable) {
  const context = selectionInside(editable);
  if (!context) return null;
  const { range } = context;
  let node = range.startContainer;
  if (node.nodeType === 3) node = node.parentElement;
  if (!node || !editable.contains(node)) return null;
  const style = getComputedStyle(node);
  const attrs = serializeStyleAttributes({
    color: style.color || null,
    size: parseInt(style.fontSize, 10) || null,
    align: style.textAlign || null,
    weight: style.fontWeight || null,
  });
  return { raw: style, attrs };
}

/** Reescreve o HTML interno do editable a partir do markdown do bloco. */
export function writeHtml(editable, html) {
  if (!editable) return;
  if (editable.__editorHtml !== html) {
    editable.__editorHtml = html;
    if (editable.innerHTML !== html) editable.innerHTML = html;
  }
}

export function readMarkdownFromEditable(editable) {
  return htmlToInline(editable);
}

/**
 * Estilo de bloco aplicado direto no DOM durante a edição. O valor persistido
 * fica em block.style; isto só garante que o canvas reflita na hora.
 */
export function applyBlockStyleToDom(element, style) {
  if (!element) return;
  element.setAttribute('data-block-style', serializeStyleAttributes(style) || '');
  element.setAttribute('style', cssFromStyle(style) || '');
}

/** Move o cursor para o fim do editable (usado ao criar/apagar blocos). */
export function focusEditableAtEnd(editable) {
  if (!editable) return;
  editable.focus();
  const range = document.createRange();
  range.selectNodeContents(editable);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Insere texto no ponto atual (usado pelo upload de mídia e pelos modais). */
export function insertTextAtCaret(editable, text) {
  if (!editable) return;
  editable.focus();
  ensureStyleWithCSS();
  try {
    document.execCommand('insertText', false, text);
  } catch (error) {
    editable.insertAdjacentHTML('beforeend', text);
  }
}
