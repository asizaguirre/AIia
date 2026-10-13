/** Shim ESM sobre vendor/react-dom.production.min.js (UMD). Ver vendor/react.js. */
const ReactDOM = window.ReactDOM;
if (!ReactDOM) {
  throw new Error('ReactDOM UMD não carregado. Inclua vendor/react-dom.production.min.js antes dos módulos de /editor.');
}

export const { createPortal, createRoot, flushSync, render, unmountComponentAtNode } = ReactDOM;
export default ReactDOM;
