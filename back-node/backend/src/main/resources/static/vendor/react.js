/**
 * Shim ESM sobre o build UMD vendorizado (vendor/react.production.min.js).
 * O UMD é carregado por <script> clássico antes deste módulo, então window.React
 * já existe. Mantém o projeto sem passo de build: o jar continua servindo JS puro.
 */
const React = window.React;
if (!React) {
  throw new Error('React UMD não carregado. Inclua vendor/react.production.min.js antes dos módulos de /editor.');
}

export const {
  Children,
  cloneElement,
  Component,
  createContext,
  createElement,
  createRef,
  Fragment,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useDebugValue,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  version,
} = React;

export default React;
