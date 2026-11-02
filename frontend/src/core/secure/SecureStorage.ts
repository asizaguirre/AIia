//! Unified Secure Storage Abstraction
//! Works across Tauri (desktop), Capacitor (mobile), and Web

export interface SessionTokens {
  access_token: string;
  refresh_token?: string;
  expires_at: number;
  tenant_id: string;
}

export interface DeliveryCredentials {
  client_id: string;
  client_secret_encrypted: string;
  merchant_id: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
}

export interface OfflineMutation {
  id: string;
  mutation_type: string;
  payload: unknown;
  timestamp: number;
  retry_count: number;
  tenant_id: string;
}

type SecureStorageBackend = 'tauri' | 'capacitor' | 'web';

export interface StorageAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
  getAllKeys(): Promise<string[]>;
}

/**
 * Detect the current platform and return the appropriate backend
 */
function detectBackend(): SecureStorageBackend {
  // Check for Tauri
  if (typeof window !== 'undefined' && (window as any).__TAURI__) {
    return 'tauri';
  }
  // Check for Capacitor
  if (typeof window !== 'undefined' && (window as any).Capacitor) {
    return 'capacitor';
  }
  return 'web';
}

/**
 * Tauri backend using native commands
 */
class TauriAdapter implements StorageAdapter {
  private invoke: (command: string, args?: any) => Promise<any>;

  constructor() {
    this.invoke = (window as any).__TAURI__.invoke;
  }

  async get(key: string): Promise<string | null> {
    try {
      const result = await this.invoke('get_secure_item', { key });
      return result ?? null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: string): Promise<void> {
    await this.invoke('set_secure_item', { key, value });
  }

  async delete(key: string): Promise<boolean> {
    try {
      return await this.invoke('delete_secure_item', { key });
    } catch {
      return false;
    }
  }

  async clear(): Promise<void> {
    await this.invoke('clear_secure_storage');
  }

  async getAllKeys(): Promise<string[]> {
    // Tauri plugin store doesn't expose keys directly
    // This would need a custom command
    return [];
  }
}

/**
 * Capacitor backend using Secure Storage Plugin
 */
class CapacitorAdapter implements StorageAdapter {
  private SecureStorage: any;

  constructor() {
    const Capacitor = (window as any).Capacitor;
    if (Capacitor?.Plugins?.SecureStorage) {
      this.SecureStorage = Capacitor.Plugins.SecureStorage;
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.SecureStorage) return null;
    try {
      const result = await this.SecureStorage.get({ key });
      return result.value ?? null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: string): Promise<void> {
    if (!this.SecureStorage) throw new Error('SecureStorage plugin not available');
    await this.SecureStorage.set({ key, value });
  }

  async delete(key: string): Promise<boolean> {
    if (!this.SecureStorage) return false;
    try {
      await this.SecureStorage.remove({ key });
      return true;
    } catch {
      return false;
    }
  }

  async clear(): Promise<void> {
    if (!this.SecureStorage) return;
    await this.SecureStorage.clear();
  }

  async getAllKeys(): Promise<string[]> {
    if (!this.SecureStorage) return [];
    try {
      const result = await this.SecureStorage.keys();
      return result.keys || [];
    } catch {
      return [];
    }
  }
}

/**
 * Web backend using IndexedDB + WebCrypto (AES-GCM)
 */
class WebAdapter implements StorageAdapter {
  private dbName = 'alex-grid-secure-storage';
  private dbVersion = 1;
  private db: IDBDatabase | null = null;
  private key: CryptoKey | null = null;
  private readonly salt = new Uint8Array([
    0x61, 0x6c, 0x65, 0x78, 0x2d, 0x67, 0x72, 0x69,
    0x64, 0x2d, 0x73, 0x65, 0x63, 0x72, 0x65, 0x74
  ]);

  private async init(): Promise<void> {
    if (this.db) return;

    // Derive encryption key from origin-bound secret
    const originKey = await this.deriveOriginKey();
    this.key = originKey;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('secure_data')) {
          db.createObjectStore('secure_data', { keyPath: 'key' });
        }
      };
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  private async deriveOriginKey(): Promise<CryptoKey> {
    // Use a combination of origin and a fixed salt to derive a key
    // In production, consider using a user-provided password
    const material = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(window.location.origin + 'alex-grid-master'),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: this.salt,
        iterations: 100000,
      },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  private async encrypt(data: string): Promise<{ iv: string; ciphertext: string }> {
    if (!this.key) throw new Error('Encryption key not initialized');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(data);
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      this.key,
      encoded as BufferSource
    );
    return {
      iv: this.toBase64(iv),
      ciphertext: this.toBase64(new Uint8Array(ciphertext)),
    };
  }

  private async decrypt(iv: string, ciphertext: string): Promise<string> {
    if (!this.key) throw new Error('Decryption key not initialized');
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: this.fromBase64(iv) as BufferSource },
      this.key,
      this.fromBase64(ciphertext) as BufferSource
    );
    return new TextDecoder().decode(new Uint8Array(decrypted));
  }

  async get(key: string): Promise<string | null> {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction('secure_data', 'readonly');
      const store = transaction.objectStore('secure_data');
      const request = store.get(key);
      request.onsuccess = async () => {
        const record = request.result;
        if (!record) {
          resolve(null);
          return;
        }
        try {
          const value = await this.decrypt(record.iv, record.ciphertext);
          resolve(value);
        } catch {
          resolve(null);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  async set(key: string, value: string): Promise<void> {
    await this.init();
    const { iv, ciphertext } = await this.encrypt(value);
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction('secure_data', 'readwrite');
      const store = transaction.objectStore('secure_data');
      const request = store.put({ key, iv, ciphertext, updatedAt: Date.now() });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async delete(key: string): Promise<boolean> {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction('secure_data', 'readwrite');
      const store = transaction.objectStore('secure_data');
      const request = store.delete(key);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  }

  async clear(): Promise<void> {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction('secure_data', 'readwrite');
      const store = transaction.objectStore('secure_data');
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getAllKeys(): Promise<string[]> {
    await this.init();
    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction('secure_data', 'readonly');
      const store = transaction.objectStore('secure_data');
      const request = store.getAllKeys();
      request.onsuccess = () => resolve(request.result as string[]);
      request.onerror = () => reject(request.error);
    });
  }

  private toBase64(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  private fromBase64(str: string): Uint8Array {
    const binary = atob(str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
}

/**
 * Main SecureStorage class - unified API for all platforms
 */
export class SecureStorage {
  private adapter: StorageAdapter;
  private backend: SecureStorageBackend;

  constructor() {
    this.backend = detectBackend();
    switch (this.backend) {
      case 'tauri':
        this.adapter = new TauriAdapter();
        break;
      case 'capacitor':
        this.adapter = new CapacitorAdapter();
        break;
      case 'web':
      default:
        this.adapter = new WebAdapter();
        break;
    }
  }

  getBackend(): SecureStorageBackend {
    return this.backend;
  }

  // Generic key-value operations
  async get(key: string): Promise<string | null> {
    return this.adapter.get(key);
  }

  async set(key: string, value: string): Promise<void> {
    return this.adapter.set(key, value);
  }

  async delete(key: string): Promise<boolean> {
    return this.adapter.delete(key);
  }

  async clear(): Promise<void> {
    return this.adapter.clear();
  }

  // JSON operations
  async getJson<T>(key: string): Promise<T | null> {
    const value = await this.get(key);
    if (!value) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }

  async setJson<T>(key: string, value: T): Promise<void> {
    await this.set(key, JSON.stringify(value));
  }

  // Session management
  async setSession(tenantId: string, tokens: SessionTokens): Promise<void> {
    const key = `session_${tenantId}`;
    await this.setJson(key, tokens);
  }

  async getSession(tenantId: string): Promise<SessionTokens | null> {
    const key = `session_${tenantId}`;
    return this.getJson<SessionTokens>(key);
  }

  async clearSession(tenantId: string): Promise<void> {
    await this.delete(`session_${tenantId}`);
  }

  // Delivery credentials
  async setDeliveryCredentials(
    tenantId: string,
    platform: string,
    credentials: DeliveryCredentials
  ): Promise<void> {
    const key = `delivery_${tenantId}_${platform.toUpperCase()}`;
    await this.setJson(key, credentials);
  }

  async getDeliveryCredentials(
    tenantId: string,
    platform: string
  ): Promise<DeliveryCredentials | null> {
    const key = `delivery_${tenantId}_${platform.toUpperCase()}`;
    return this.getJson<DeliveryCredentials>(key);
  }

  // PIN management
  async setPinHash(tenantId: string, pinHash: string): Promise<void> {
    await this.set(`pin_${tenantId}`, pinHash);
  }

  async getPinHash(tenantId: string): Promise<string | null> {
    return this.get(`pin_${tenantId}`);
  }

  // Offline mutation queue
  async queueMutation(mutation: OfflineMutation): Promise<void> {
    const key = `offline_queue_${mutation.tenant_id}`;
    const queue = await this.getJson<OfflineMutation[]>(key) || [];
    queue.push(mutation);
    await this.setJson(key, queue);
  }

  async getPendingMutations(tenantId: string): Promise<OfflineMutation[]> {
    const key = `offline_queue_${tenantId}`;
    return (await this.getJson<OfflineMutation[]>(key)) ?? [];
  }

  async removeMutations(tenantId: string, ids: string[]): Promise<void> {
    const key = `offline_queue_${tenantId}`;
    const queue = (await this.getJson<OfflineMutation[]>(key)) ?? [];
    const filtered = queue.filter(m => !ids.includes(m.id));
    await this.setJson(key, filtered);
  }

  async incrementMutationRetry(tenantId: string, mutationId: string): Promise<void> {
    const key = `offline_queue_${tenantId}`;
    const queue = await this.getJson<OfflineMutation[]>(key) || [];
    for (const mutation of queue) {
      if (mutation.id === mutationId) {
        mutation.retry_count += 1;
        break;
      }
    }
    await this.setJson(key, queue);
  }

  // Clear all tenant data (logout)
  async getAllKeys(): Promise<string[]> {
    return this.adapter.getAllKeys();
  }

  async clearTenantData(tenantId: string): Promise<void> {
    const keysToDelete = [
      `session_${tenantId}`,
      `pin_${tenantId}`,
      `offline_queue_${tenantId}`,
    ];

    // Also delete delivery credentials for all platforms
    const allKeys = await this.getAllKeys();
    const deliveryKeys = allKeys.filter(k => k.startsWith(`delivery_${tenantId}_`));
    keysToDelete.push(...deliveryKeys);

    for (const key of keysToDelete) {
      await this.delete(key);
    }
  }

  // Check if we're running in Tauri with native secure storage
  isNative(): boolean {
    return this.backend === 'tauri' || this.backend === 'capacitor';
  }
}

// Singleton instance
let instance: SecureStorage | null = null;

export function getSecureStorage(): SecureStorage {
  if (!instance) {
    instance = new SecureStorage();
  }
  return instance;
}