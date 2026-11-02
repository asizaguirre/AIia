//! SecureStorage Tests

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SecureStorage, SessionTokens, DeliveryCredentials, OfflineMutation, StorageAdapter } from '../SecureStorage';

// Create an in-memory mock adapter for testing
function createMockAdapter(): StorageAdapter {
  const store = new Map<string, string>();

  return {
    async get(key: string) {
      return store.get(key) ?? null;
    },
    async set(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      return store.delete(key);
    },
    async clear() {
      store.clear();
    },
    async getAllKeys() {
      return Array.from(store.keys());
    },
  };
}

describe('SecureStorage', () => {
  let storage: SecureStorage;
  let mockAdapter: StorageAdapter;

  beforeEach(() => {
    mockAdapter = createMockAdapter();
    // Create SecureStorage with mock adapter by directly constructing
    storage = new SecureStorage();
    // Replace the adapter with our mock
    (storage as any).adapter = mockAdapter;
  });

  describe('Basic Operations', () => {
    it('should store and retrieve a string value', async () => {
      await storage.set('test-key', 'test-value');
      const value = await storage.get('test-key');
      expect(value).toBe('test-value');
    });

    it('should return null for non-existent key', async () => {
      const value = await storage.get('non-existent');
      expect(value).toBeNull();
    });

    it('should delete a value', async () => {
      await storage.set('to-delete', 'value');
      const deleted = await storage.delete('to-delete');
      expect(deleted).toBe(true);

      const value = await storage.get('to-delete');
      expect(value).toBeNull();
    });

    it('should return false when deleting non-existent key', async () => {
      const deleted = await storage.delete('non-existent');
      expect(deleted).toBe(false);
    });

    it('should clear all storage', async () => {
      await storage.set('key1', 'value1');
      await storage.set('key2', 'value2');
      await storage.clear();

      expect(await storage.get('key1')).toBeNull();
      expect(await storage.get('key2')).toBeNull();
    });
  });

  describe('JSON Operations', () => {
    it('should store and retrieve JSON object', async () => {
      const obj = { name: 'test', value: 123, nested: { a: 1 } };
      await storage.setJson('json-key', obj);

      const retrieved = await storage.getJson('json-key');
      expect(retrieved).toEqual(obj);
    });

    it('should return null for non-existent JSON key', async () => {
      const retrieved = await storage.getJson('non-existent');
      expect(retrieved).toBeNull();
    });
  });

  describe('Session Management', () => {
    it('should store and retrieve session tokens', async () => {
      const tokens: SessionTokens = {
        access_token: 'access-123',
        refresh_token: 'refresh-456',
        expires_at: Date.now() + 3600000,
        tenant_id: 'tenant-1',
      };

      await storage.setSession('tenant-1', tokens);
      const retrieved = await storage.getSession('tenant-1');

      expect(retrieved).toEqual(tokens);
    });

    it('should clear session', async () => {
      const tokens: SessionTokens = {
        access_token: 'access-123',
        expires_at: Date.now() + 3600000,
        tenant_id: 'tenant-1',
      };

      await storage.setSession('tenant-1', tokens);
      await storage.clearSession('tenant-1');

      const retrieved = await storage.getSession('tenant-1');
      expect(retrieved).toBeNull();
    });
  });

  describe('Delivery Credentials', () => {
    it('should store and retrieve delivery credentials', async () => {
      const creds: DeliveryCredentials = {
        client_id: 'client-123',
        client_secret_encrypted: 'encrypted-secret',
        merchant_id: 'merchant-456',
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_at: Date.now() + 3600000,
      };

      await storage.setDeliveryCredentials('tenant-1', 'ifood', creds);
      const retrieved = await storage.getDeliveryCredentials('tenant-1', 'ifood');

      expect(retrieved).toEqual(creds);
    });

    it('should use uppercase platform key', async () => {
      const creds: DeliveryCredentials = {
        client_id: 'client-123',
        client_secret_encrypted: 'encrypted-secret',
        merchant_id: 'merchant-456',
      };

      await storage.setDeliveryCredentials('tenant-1', 'uber_eats', creds);
      const retrieved = await storage.getDeliveryCredentials('tenant-1', 'UBER_EATS');
      expect(retrieved).toEqual(creds);
    });
  });

  describe('PIN Management', () => {
    it('should store and retrieve PIN hash', async () => {
      await storage.setPinHash('tenant-1', 'hashed-pin-123');
      const hash = await storage.getPinHash('tenant-1');
      expect(hash).toBe('hashed-pin-123');
    });
  });

  describe('Offline Mutation Queue', () => {
    it('should queue and retrieve mutations', async () => {
      const mutation: OfflineMutation = {
        id: 'mut-1',
        mutation_type: 'create_order',
        payload: { item: 'test' },
        timestamp: Date.now(),
        retry_count: 0,
        tenant_id: 'tenant-1',
      };

      await storage.queueMutation(mutation);
      const mutations = await storage.getPendingMutations('tenant-1');

      expect(mutations).toHaveLength(1);
      expect(mutations[0]).toMatchObject(mutation);
    });

    it('should remove processed mutations', async () => {
      const mutation1: OfflineMutation = {
        id: 'mut-1',
        mutation_type: 'create_order',
        payload: { item: 'test1' },
        timestamp: Date.now(),
        retry_count: 0,
        tenant_id: 'tenant-1',
      };
      const mutation2: OfflineMutation = {
        id: 'mut-2',
        mutation_type: 'create_order',
        payload: { item: 'test2' },
        timestamp: Date.now(),
        retry_count: 0,
        tenant_id: 'tenant-1',
      };

      await storage.queueMutation(mutation1);
      await storage.queueMutation(mutation2);
      await storage.removeMutations('tenant-1', ['mut-1']);

      const mutations = await storage.getPendingMutations('tenant-1');
      expect(mutations).toHaveLength(1);
      expect(mutations[0].id).toBe('mut-2');
    });

    it('should increment retry count', async () => {
      const mutation: OfflineMutation = {
        id: 'mut-1',
        mutation_type: 'create_order',
        payload: { item: 'test' },
        timestamp: Date.now(),
        retry_count: 0,
        tenant_id: 'tenant-1',
      };

      await storage.queueMutation(mutation);
      await storage.incrementMutationRetry('tenant-1', 'mut-1');

      const mutations = await storage.getPendingMutations('tenant-1');
      expect(mutations[0].retry_count).toBe(1);
    });
  });

  describe('Tenant Data Clear', () => {
    it('should clear all tenant data on logout', async () => {
      // Set up various tenant data
      await storage.setSession('tenant-1', {
        access_token: 'token',
        expires_at: Date.now() + 3600000,
        tenant_id: 'tenant-1',
      });
      await storage.setPinHash('tenant-1', 'hash');
      await storage.setDeliveryCredentials('tenant-1', 'ifood', {
        client_id: 'client',
        client_secret_encrypted: 'secret',
        merchant_id: 'merchant',
      });

      await storage.clearTenantData('tenant-1');

      expect(await storage.getSession('tenant-1')).toBeNull();
      expect(await storage.getPinHash('tenant-1')).toBeNull();
      expect(await storage.getDeliveryCredentials('tenant-1', 'ifood')).toBeNull();
    });
  });

  describe('Backend Detection', () => {
    it('should report correct backend', () => {
      // When using mock adapter, backend detection depends on environment
      expect(['web', 'tauri', 'capacitor']).toContain(storage.getBackend());
    });

    it('should report isNative correctly', () => {
      expect(typeof storage.isNative()).toBe('boolean');
    });
  });
});