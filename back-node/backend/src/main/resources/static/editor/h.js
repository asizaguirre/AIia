/**
 * htm.bind(createElement) — dá para escrever JSX-like com template literals:
 *   html`<div class="bloco">${texto}</div>`
 * Sem Babel, sem bundler. `class`/`for` são aceitos e viram className/htmlFor.
 */
import React from '../vendor/react.js';

const htm = window.htm;
if (!htm) {
  throw new Error('htm não carregado. Inclua vendor/htm.js antes dos módulos de /editor.');
}

export const html = htm.bind(React.createElement);
export const { Fragment } = React;
