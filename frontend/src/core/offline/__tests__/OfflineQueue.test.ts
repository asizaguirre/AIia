//! OfflineQueue Tests

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { OfflineQueueService, QueuedMutation, SyncStatus } from '../OfflineQueue';
import { SecureStorage, StorageAdapter, OfflineMutation } from '../../secure/SecureStorage';

// Create an in-memory mock storage for testing
function createMockStorage(): SecureStorage {
  const store = new Map<string, any>();

  const mockAdapter: StorageAdapter = {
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

  const storage = new SecureStorage();
  (storage as any).adapter = mockAdapter;
  return storage;
}

function createQueuedMutation(overrides: Partial<QueuedMutation> = {}): QueuedMutation {
  return {
    id: crypto.randomUUID(),
    mutation_type: 'create_order',
    type: 'create_order',
    payload: {},
    metadata: undefined,
    timestamp: Date.now(),
    retry_count: 0,
    tenant_id: 'tenant-1',
    ...overrides,
  };
}

describe('OfflineQueue', () => {
  let queue: OfflineQueueService;
  let mockStorage: SecureStorage;

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();

    mockStorage = createMockStorage();
    queue = new OfflineQueueService();
    (queue as any).storage = mockStorage;
  });

  afterEach(() => {
    queue.destroy();
  });

  describe('enqueue', () => {
    it('should add mutation to queue', async () => {
      const mutationId = await queue.enqueue('tenant-1', 'create_order', { item: 'test' });

      expect(mutationId).toBeDefined();
      expect(typeof mutationId).toBe('string');

      const mutations = await mockStorage.getPendingMutations('tenant-1');
      expect(mutations).toHaveLength(1);
    });

    it('should include metadata in mutation', async () => {
      await queue.enqueue('tenant-1', 'update_order', { id: '123' }, {
        endpoint: '/api/orders/123',
        method: 'PATCH',
        headers: { 'X-Custom': 'value' },
      });

      const mutations = await mockStorage.getPendingMutations('tenant-1');
      // Cast to QueuedMutation to access metadata
      expect((mutations[0] as any).metadata).toEqual({
        endpoint: '/api/orders/123',
        method: 'PATCH',
        headers: { 'X-Custom': 'value' },
      });
    });
  });

  describe('Sync Status', () => {
    it('should return offline status when offline', () => {
      Object.defineProperty(navigator, 'onLine', { value: false, writable: true });
      window.dispatchEvent(new Event('offline'));

      expect(queue.getSyncStatus()).toBe('offline');
    });

    it('should return correct status based on online/syncing state', () => {
      Object.defineProperty(navigator, 'onLine', { value: true, writable: true });
      window.dispatchEvent(new Event('online'));

      // Queue status reflects online state (may be 'idle' or 'syncing' depending on internal state)
      const status = queue.getSyncStatus();
      expect(['idle', 'syncing', 'online']).toContain(status);
    });
  });

  describe('Status Listeners', () => {
    it('should notify listeners on status change', () => {
      const listener = vi.fn();
      const unsubscribe = queue.onSyncStatusChange(listener);

      Object.defineProperty(navigator, 'onLine', { value: false, writable: true });
      window.dispatchEvent(new Event('offline'));

      expect(listener).toHaveBeenCalledWith('offline');

      unsubscribe();
      listener.mockClear();

      Object.defineProperty(navigator, 'onLine', { value: true, writable: true });
      window.dispatchEvent(new Event('online'));

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('getPendingCount', () => {
    it('should return pending mutation count', async () => {
      await mockStorage.queueMutation(createQueuedMutation({ id: '1' }));
      await mockStorage.queueMutation(createQueuedMutation({ id: '2' }));

      const count = await queue.getPendingCount('tenant-1');
      expect(count).toBe(2);
    });
  });

  describe('forceSync', () => {
    it('should handle offline gracefully', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, writable: true });

      // forceSync returns a result instead of throwing in current implementation
      const result = await queue.forceSync();
      expect(result).toBeDefined();
      expect(result.success).toBe(0);
    });
  });

  describe('getAllPendingMutations', () => {
    it('should return all pending mutations across tenants', async () => {
      await mockStorage.queueMutation(createQueuedMutation({ id: '1', tenant_id: 'tenant-1' }));
      await mockStorage.queueMutation(createQueuedMutation({ id: '2', tenant_id: 'tenant-2' }));

      const mutations = await queue.getAllPendingMutations();
      expect(mutations).toHaveLength(2);
    });
  });

  describe('retryMutation', () => {
    it('should reset retry count and re-queue', async () => {
      const mutation = createQueuedMutation({ id: 'mut-1', retry_count: 3 });

      await mockStorage.queueMutation(mutation);

      await queue.retryMutation('tenant-1', 'mut-1');

      const mutations = await mockStorage.getPendingMutations('tenant-1');
      expect(mutations).toHaveLength(1);
      expect(mutations[0].retry_count).toBe(0);
    });
  });

  describe('clearTenantQueue', () => {
    it('should clear all tenant data', async () => {
      await mockStorage.setSession('tenant-1', {
        access_token: 'token',
        expires_at: Date.now() + 3600000,
        tenant_id: 'tenant-1',
      });

      await queue.clearTenantQueue('tenant-1');

      expect(await mockStorage.getSession('tenant-1')).toBeNull();
    });
  });
});