//! Vitest Test Setup
//! Configures testing environment with React Testing Library, MSW, and a11y matchers

import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, afterAll, vi } from 'vitest';
import '@testing-library/jest-dom';

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock IntersectionObserver
global.IntersectionObserver = vi.fn().mockImplementation(() => ({
  observe: vi.fn(),
  unobserve: vi.fn(),
  disconnect: vi.fn(),
}));

// Mock crypto.randomUUID
if (!global.crypto.randomUUID) {
  const mockRandomUUID = (): `${string}-${string}-${string}-${string}-${string}` => {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    }) as `${string}-${string}-${string}-${string}-${string}`;
  };
  global.crypto.randomUUID = mockRandomUUID;
}

// Mock crypto.getRandomValues
if (!global.crypto.getRandomValues) {
  global.crypto.getRandomValues = <T extends ArrayBufferView>(arr: T): T => {
    const uint8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < uint8.length; i++) {
      uint8[i] = Math.floor(Math.random() * 256);
    }
    return arr;
  };
}

// Mock crypto.subtle for WebCrypto API
const mockCryptoKey = { type: 'secret', extractable: false, algorithm: { name: 'AES-GCM' }, usages: ['encrypt', 'decrypt'] } as unknown as CryptoKey;
const mockArrayBuffer = new ArrayBuffer(16);

Object.defineProperty(global.crypto, 'subtle', {
  writable: true,
  value: {
    digest: vi.fn().mockResolvedValue(new ArrayBuffer(32)),
    sign: vi.fn().mockResolvedValue(new ArrayBuffer(64)),
    verify: vi.fn().mockResolvedValue(true),
    encrypt: vi.fn().mockResolvedValue(mockArrayBuffer),
    decrypt: vi.fn().mockResolvedValue(mockArrayBuffer),
    generateKey: vi.fn().mockResolvedValue(mockCryptoKey),
    deriveKey: vi.fn().mockResolvedValue(mockCryptoKey),
    deriveBits: vi.fn().mockResolvedValue(new ArrayBuffer(32)),
    importKey: vi.fn().mockResolvedValue(mockCryptoKey),
    exportKey: vi.fn().mockResolvedValue(new ArrayBuffer(32)),
    wrapKey: vi.fn().mockResolvedValue(new ArrayBuffer(48)),
    unwrapKey: vi.fn().mockResolvedValue(mockCryptoKey),
  },
});

// Mock IndexedDB - simplified for testing with proper promise support
const createMockIDBRequest = (result: any = undefined) => {
  let onsuccess: ((event: Event) => void) | null = null;
  let onerror: ((event: Event) => void) | null = null;

  const promise = new Promise((resolve, reject) => {
    onsuccess = (event: Event) => resolve((event.target as any).result);
    onerror = (event: Event) => reject((event.target as any).error);
  });

  const request: any = {
    result,
    error: null,
    get onsuccess() { return onsuccess; },
    set onsuccess(fn: ((event: Event) => void) | null) { onsuccess = fn; },
    get onerror() { return onerror; },
    set onerror(fn: ((event: Event) => void) | null) { onerror = fn; },
    onupgradeneeded: null,
    readyState: 'done',
    // Add then/catch to make it thenable
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };

  // Auto-resolve on next tick
  setTimeout(() => {
    if (onsuccess) onsuccess({ target: request } as any);
  }, 0);

  return request;
};

const createMockIDBDatabase = () => {
  const store = new Map();
  return {
    objectStoreNames: {
      contains: vi.fn().mockReturnValue(true),
    },
    createObjectStore: vi.fn().mockReturnValue({
      put: vi.fn().mockImplementation((value, key) => {
        store.set(key, value);
        return createMockIDBRequest();
      }),
      get: vi.fn().mockImplementation((key) => createMockIDBRequest(store.get(key))),
      delete: vi.fn().mockImplementation((key) => {
        store.delete(key);
        return createMockIDBRequest();
      }),
      clear: vi.fn().mockImplementation(() => {
        store.clear();
        return createMockIDBRequest();
      }),
      getAllKeys: vi.fn().mockImplementation(() => createMockIDBRequest(Array.from(store.keys()))),
    }),
    transaction: vi.fn().mockReturnValue({
      objectStore: vi.fn().mockReturnValue({
        put: vi.fn().mockImplementation((value, key) => {
          store.set(key, value);
          return createMockIDBRequest();
        }),
        get: vi.fn().mockImplementation((key) => createMockIDBRequest(store.get(key))),
        delete: vi.fn().mockImplementation((key) => {
          store.delete(key);
          return createMockIDBRequest();
        }),
        clear: vi.fn().mockImplementation(() => {
          store.clear();
          return createMockIDBRequest();
        }),
        getAllKeys: vi.fn().mockImplementation(() => createMockIDBRequest(Array.from(store.keys()))),
      }),
      oncomplete: null,
      onerror: null,
      onabort: null,
    }),
    close: vi.fn(),
  };
};

const mockIndexedDB = {
  open: vi.fn().mockImplementation(() => createMockIDBRequest(createMockIDBDatabase())),
  deleteDatabase: vi.fn().mockImplementation(() => createMockIDBRequest()),
  cmp: vi.fn(),
};

Object.defineProperty(window, 'indexedDB', {
  writable: true,
  value: mockIndexedDB,
});

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
  length: 0,
  key: vi.fn(),
};

Object.defineProperty(window, 'localStorage', {
  writable: true,
  value: localStorageMock,
});

// Mock sessionStorage
Object.defineProperty(window, 'sessionStorage', {
  writable: true,
  value: { ...localStorageMock },
});

// Mock navigator.onLine
Object.defineProperty(navigator, 'onLine', {
  writable: true,
  value: true,
});

// Mock navigator.serviceWorker
Object.defineProperty(navigator, 'serviceWorker', {
  writable: true,
  value: {
    register: vi.fn().mockResolvedValue({}),
    ready: Promise.resolve({
      sync: {
        register: vi.fn().mockResolvedValue({}),
      },
    }),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  },
});

// Mock navigator.clipboard
Object.defineProperty(navigator, 'clipboard', {
  writable: true,
  value: {
    readText: vi.fn().mockResolvedValue(''),
    writeText: vi.fn().mockResolvedValue(undefined),
  },
});

// Mock fetch globally
global.fetch = vi.fn();

// Clean up after each test
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorageMock.getItem.mockReset();
  localStorageMock.setItem.mockReset();
  localStorageMock.removeItem.mockReset();
  localStorageMock.clear.mockReset();
  mockIndexedDB.open.mockReset();
  (global.fetch as any).mockReset?.();
});

// Suppress specific console errors in tests
const originalError = console.error;
beforeAll(() => {
  console.error = (...args: any[]) => {
    // Suppress React act() warnings in tests
    if (args[0]?.includes?.('act(...)')) return;
    // Suppress "Warning: An update to %s inside a test was not wrapped in act"
    if (args[0]?.includes?.('not wrapped in act')) return;
    originalError.apply(console, args);
  };
});

afterAll(() => {
  console.error = originalError;
});

// Custom matchers for accessibility
import { expect } from 'vitest';
import * as matchers from '@testing-library/jest-dom/matchers';

expect.extend(matchers);

// Extend with custom a11y matchers
expect.extend({
  toBeAccessible(received: HTMLElement) {
    const { auditAccessibility } = require('../core/a11y/a11y');
    const issues = auditAccessibility(received);
    const errors = issues.filter((i: { severity: string }) => i.severity === 'error');

    if (errors.length > 0) {
      return {
        pass: false,
        message: () => `Accessibility errors found:\n${errors.map((e: { message: string }) => `- ${e.message}`).join('\n')}`,
      };
    }

    return {
      pass: true,
      message: () => 'No accessibility errors found',
    };
  },

  toHaveAccessibleName(received: HTMLElement) {
    const { hasAccessibleName } = require('../core/a11y/a11y');
    const hasName = hasAccessibleName(received);

    return {
      pass: hasName,
      message: () => hasName
        ? 'Expected element not to have accessible name'
        : 'Expected element to have accessible name',
    };
  },

  toHaveContrast(received: { foreground: string; background: string }, level = 'AA', size = 'normal') {
    const { meetsContrast } = require('../core/a11y/a11y');
    const passes = meetsContrast(received.foreground, received.background, level as any, size as any);

    return {
      pass: passes,
      message: () => passes
        ? `Expected contrast ratio to not meet ${level} ${size} requirements`
        : `Expected contrast ratio to meet ${level} ${size} requirements`,
    };
  },
});

// Type declarations for custom matchers
declare module 'vitest' {
  interface Assertion<T = any> {
    toBeAccessible(): T;
    toHaveAccessibleName(): T;
    toHaveContrast(level?: 'AA' | 'AAA', size?: 'normal' | 'large'): T;
  }
  interface AsymmetricMatchersContaining {
    toBeAccessible(): void;
    toHaveAccessibleName(): void;
    toHaveContrast(level?: 'AA' | 'AAA', size?: 'normal' | 'large'): void;
  }
}