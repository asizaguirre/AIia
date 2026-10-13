/**
 * State management do editor: array de blocos, bloco ativo, histórico (undo/redo)
 * e sincronia com o textarea legado (#editorPageContent), que continua sendo o
 * campo enviado no submit — assim templates, IA e upload continuam funcionando.
 */
import { useCallback, useMemo, useRef, useState } from '../vendor/react.js';
import { createBlock, parseMarkdownToBlocks, serializeBlocks } from './blocks.js';

const HISTORY_LIMIT = 60;

export function useEditorState({ onContentChange } = {}) {
  const [blocks, setBlocksState] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [device, setDevice] = useState('desktop');
  const [dirty, setDirty] = useState(false);
  const past = useRef([]);
  const future = useRef([]);
  const listeners = useRef(new Set());

  const commit = useCallback((updater, { silent = false } = {}) => {
    setBlocksState(previous => {
      const next = typeof updater === 'function' ? updater(previous) : updater;
      const nextSerialized = serializeBlocks(next);
      if (nextSerialized === serializeBlocks(previous)) return previous;
      if (!silent) {
        past.current = [...past.current.slice(-HISTORY_LIMIT), serializeBlocks(previous)];
        future.current = [];
      }
      if (onContentChange) onContentChange(nextSerialized);
      setDirty(true);
      listeners.current.forEach(fn => fn());
      return next;
    });
  }, [onContentChange]);

  const loadMarkdown = useCallback(markdown => {
    const parsed = parseMarkdownToBlocks(markdown || '');
    past.current = [];
    future.current = [];
    setBlocksState(parsed);
    setDirty(false);
    setSelectedId(null);
    return parsed;
  }, []);

  const rewind = direction => {
    const stack = direction === 'undo' ? past : future;
    if (!stack.current.length) return false;
    const payload = direction === 'undo'
      ? stack.current[stack.current.length - 1]
      : stack.current[0];
    setBlocksState(current => {
      if (direction === 'undo') {
        past.current = past.current.slice(0, -1);
        future.current = [serializeBlocks(current), ...future.current].slice(0, HISTORY_LIMIT);
      } else {
        future.current = stack.current.slice(1);
        past.current = [...past.current, serializeBlocks(current)];
      }
      if (onContentChange) onContentChange(payload);
      const parsed = parseMarkdownToBlocks(payload);
      listeners.current.forEach(fn => fn());
      return parsed;
    });
    setDirty(true);
    return true;
  };

  const api = useMemo(() => ({
    blocks,
    selectedId,
    device,
    dirty,
    setSelectedId,
    setDevice,
    setBlocks: commit,
    loadMarkdown,
    undo: () => rewind('undo'),
    redo: () => rewind('redo'),
    canUndo: () => past.current.length > 0,
    canRedo: () => future.current.length > 0,
    subscribe: listener => {
      listeners.current.add(listener);
      return () => listeners.current.delete(listener);
    },
    markSaved: () => setDirty(false),
    indexOf: id => blocks.findIndex(block => block.id === id),
    getBlock: id => blocks.find(block => block.id === id) || null,

    updateBlock: (id, patch) => commit(current => current.map(block => (
      block.id === id ? { ...block, ...(typeof patch === 'function' ? patch(block) : patch) } : block
    ))),

    insertBlock: (type, props, afterId) => {
      const block = createBlock(type, props);
      commit(current => {
        const anchor = afterId || selectedId;
        const position = anchor ? current.findIndex(item => item.id === anchor) : -1;
        const next = [...current];
        next.splice(position < 0 ? next.length : position + 1, 0, block);
        return next;
      });
      setSelectedId(block.id);
      return block;
    },

    replaceWithBlocks: (id, newBlocks) => {
      commit(current => {
        const position = current.findIndex(block => block.id === id);
        if (position < 0) return [...current, ...newBlocks];
        const next = [...current];
        next.splice(position, 1, ...newBlocks);
        return next;
      });
      if (newBlocks.length) setSelectedId(newBlocks[newBlocks.length - 1].id);
    },

    duplicateBlock: id => {
      const source = blocks.find(block => block.id === id);
      if (!source) return;
      const clone = JSON.parse(JSON.stringify(source));
      clone.id = `b${Math.random().toString(36).slice(2, 10)}`;
      if (clone.blocks) clone.blocks.forEach(inner => { inner.id = `b${Math.random().toString(36).slice(2, 10)}`; });
      commit(current => {
        const position = current.findIndex(block => block.id === id);
        const next = [...current];
        next.splice(position + 1, 0, clone);
        return next;
      });
      setSelectedId(clone.id);
    },

    removeBlock: id => {
      commit(current => current.filter(block => block.id !== id));
      setSelectedId(null);
    },

    moveBlock: (id, direction) => {
      commit(current => {
        const position = current.findIndex(block => block.id === id);
        const target = direction === 'up' ? position - 1 : position + 1;
        if (position < 0 || target < 0 || target >= current.length) return current;
        const next = [...current];
        const [moved] = next.splice(position, 1);
        next.splice(target, 0, moved);
        return next;
      });
    },

    reorderBlocks: (dragId, dropId) => {
      if (!dragId || !dropId || dragId === dropId) return;
      commit(current => {
        const from = current.findIndex(block => block.id === dragId);
        const to = current.findIndex(block => block.id === dropId);
        if (from < 0 || to < 0) return current;
        const next = [...current];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    },

    toMarkdown: () => serializeBlocks(blocks),
  }), [blocks, selectedId, device, dirty, commit, loadMarkdown, rewind]);

  return api;
}

