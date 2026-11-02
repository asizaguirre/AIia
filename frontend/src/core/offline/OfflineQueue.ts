//! Offline Queue Service - Outbox Pattern Implementation
//! Handles background sync, conflict resolution, and retry logic

import { getSecureStorage, OfflineMutation } from '../secure/SecureStorage';

// Extend ImportMetaEnv for VITE_API_URL
declare global {
  interface ImportMetaEnv {
    readonly VITE_API_URL: string;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }

  // Extend ServiceWorkerRegistration for background sync
  interface ServiceWorkerRegistration {
    sync: {
      register(tag: string): Promise<void>;
    };
  }
}

export type MutationType =
  | 'create_order'
  | 'update_order'
  | 'delete_order'
  | 'create_catalog_item'
  | 'update_catalog_item'
  | 'delete_catalog_item'
  | 'update_delivery_status'
  | 'sync_catalog'
  | 'authorize_delivery_platform';

export interface QueuedMutation extends OfflineMutation {
  type: MutationType;
  payload: unknown;
  metadata?: {
    endpoint?: string;
    method?: string;
    headers?: Record<string, string>;
  };
}

export interface SyncResult {
  success: number;
  failed: number;
  conflicts: number;
  errors: Array<{ mutationId: string; error: string }>;
}

export interface ConflictResolution {
  strategy: 'server_wins' | 'client_wins' | 'merge' | 'manual';
  resolvedPayload?: unknown;
}

const MAX_RETRIES = 5;
const RETRY_DELAY_BASE = 1000; // 1 second
const MAX_RETRY_DELAY = 60000; // 60 seconds
const SYNC_BATCH_SIZE = 10;

type SyncListener = (status: SyncStatus) => void;

export type SyncStatus =
  | 'idle'
  | 'syncing'
  | 'online'
  | 'offline'
  | 'conflict'
  | 'error';

class OfflineQueueService {
  private storage = getSecureStorage();
  private listeners: Set<SyncListener> = new Set();
  private syncInProgress = false;
  private isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private syncInterval: ReturnType<typeof setInterval> | null = null;
  private backgroundSyncSupported = false;

  constructor() {
    // Check for background sync support safely
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const sw = (navigator as any).serviceWorker;
      if (sw && 'sync' in (sw.constructor?.prototype || {})) {
        this.backgroundSyncSupported = true;
      }
    }
    this.setupEventListeners();
    this.startPeriodicSync();
  }

  private setupEventListeners(): void {
    // Online/offline detection
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleOnline());
      window.addEventListener('offline', () => this.handleOffline());
    }

    // Background Sync API
    if (this.backgroundSyncSupported && typeof navigator !== 'undefined' && navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'background-sync') {
          this.processQueue();
        }
      });
    }

    // Page visibility change - sync when tab becomes visible
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.isOnline) {
        this.processQueue();
      }
    });
  }

  private handleOnline(): void {
    this.isOnline = true;
    this.notifyListeners('online');
    this.processQueue();
  }

  private handleOffline(): void {
    this.isOnline = false;
    this.notifyListeners('offline');
  }

  private notifyListeners(status: SyncStatus): void {
    this.listeners.forEach(listener => listener(status));
  }

  onSyncStatusChange(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSyncStatus(): SyncStatus {
    if (!this.isOnline) return 'offline';
    if (this.syncInProgress) return 'syncing';
    return 'idle';
  }

  /**
   * Add a mutation to the offline queue
   */
  async enqueue(
    tenantId: string,
    type: MutationType,
    payload: unknown,
    metadata?: QueuedMutation['metadata']
  ): Promise<string> {
    const mutation: QueuedMutation = {
      id: crypto.randomUUID(),
      mutation_type: type,
      type,
      payload,
      metadata,
      timestamp: Date.now(),
      retry_count: 0,
      tenant_id: tenantId,
    };

    await this.storage.queueMutation(mutation);
    this.notifyListeners('syncing');

    // Try immediate sync if online
    if (this.isOnline) {
      this.processQueue();
    } else if (this.backgroundSyncSupported) {
      this.registerBackgroundSync();
    }

    return mutation.id;
  }

  /**
   * Process the offline queue - main sync logic
   */
  async processQueue(): Promise<SyncResult> {
    if (this.syncInProgress || !this.isOnline) {
      return { success: 0, failed: 0, conflicts: 0, errors: [] };
    }

    this.syncInProgress = true;
    this.notifyListeners('syncing');

    const result: SyncResult = {
      success: 0,
      failed: 0,
      conflicts: 0,
      errors: [],
    };

    try {
      // Get all tenants with pending mutations
      const allKeys = await this.storage.getAllKeys?.() || [];
      const tenantIds = new Set<string>();

      for (const key of allKeys) {
        if (key.startsWith('offline_queue_')) {
          tenantIds.add(key.replace('offline_queue_', ''));
        }
      }

      // Process each tenant's queue
      for (const tenantId of tenantIds) {
        const tenantResult = await this.processTenantQueue(tenantId);
        result.success += tenantResult.success;
        result.failed += tenantResult.failed;
        result.conflicts += tenantResult.conflicts;
        result.errors.push(...tenantResult.errors);
      }

      // Register for background sync if there are still pending mutations
      const hasPending = await this.hasPendingMutations();
      if (hasPending && this.backgroundSyncSupported) {
        this.registerBackgroundSync();
      }

    } catch (error) {
      result.errors.push({
        mutationId: 'unknown',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      result.failed++;
    } finally {
      this.syncInProgress = false;
      this.notifyListeners(this.isOnline ? 'idle' : 'offline');
    }

    return result;
  }

  private async processTenantQueue(tenantId: string): Promise<SyncResult> {
    const result: SyncResult = {
      success: 0,
      failed: 0,
      conflicts: 0,
      errors: [],
    };

    const mutations = (await this.storage.getPendingMutations(tenantId)) as QueuedMutation[];
    if (mutations.length === 0) return result;

    // Sort by timestamp (oldest first) and retry count (lower first)
    mutations.sort((a, b) => {
      if (a.retry_count !== b.retry_count) {
        return a.retry_count - b.retry_count;
      }
      return a.timestamp - b.timestamp;
    });

    // Process in batches
    for (let i = 0; i < mutations.length; i += SYNC_BATCH_SIZE) {
      const batch = mutations.slice(i, i + SYNC_BATCH_SIZE);
      const batchResult = await this.processBatch(tenantId, batch);
      result.success += batchResult.success;
      result.failed += batchResult.failed;
      result.conflicts += batchResult.conflicts;
      result.errors.push(...batchResult.errors);
    }

    return result;
  }

  private async processBatch(
    tenantId: string,
    mutations: QueuedMutation[]
  ): Promise<SyncResult> {
    const result: SyncResult = {
      success: 0,
      failed: 0,
      conflicts: 0,
      errors: [],
    };

    const processedIds: string[] = [];
    const failedMutations: QueuedMutation[] = [];

    for (const mutation of mutations) {
      try {
        const response = await this.executeMutation(tenantId, mutation);

        if (response.status === 409) {
          // Conflict detected
          const resolution = await this.resolveConflict(mutation, response);
          if (resolution.strategy === 'server_wins') {
            // Discard local change
            processedIds.push(mutation.id);
            result.conflicts++;
          } else if (resolution.strategy === 'client_wins' || resolution.strategy === 'merge') {
            // Retry with resolved payload
            mutation.payload = resolution.resolvedPayload ?? mutation.payload;
            const retryResponse = await this.executeMutation(tenantId, mutation);
            if (retryResponse.ok) {
              processedIds.push(mutation.id);
              result.success++;
            } else {
              failedMutations.push(mutation);
              result.errors.push({
                mutationId: mutation.id,
                error: `Conflict resolution failed: ${retryResponse.statusText}`,
              });
              result.failed++;
            }
          } else {
            // Manual resolution needed
            this.notifyListeners('conflict');
            failedMutations.push(mutation);
            result.errors.push({
              mutationId: mutation.id,
              error: 'Manual conflict resolution required',
            });
            result.failed++;
          }
        } else if (response.ok) {
          processedIds.push(mutation.id);
          result.success++;
        } else if (response.status === 401 || response.status === 403) {
          // Auth error - don't retry, needs re-authentication
          failedMutations.push(mutation);
          result.errors.push({
            mutationId: mutation.id,
            error: `Authentication failed: ${response.statusText}`,
          });
          result.failed++;
        } else if (response.status >= 500) {
          // Server error - retry later
          await this.storage.incrementMutationRetry(tenantId, mutation.id);
          failedMutations.push(mutation);
          result.errors.push({
            mutationId: mutation.id,
            error: `Server error: ${response.status}`,
          });
          result.failed++;
        } else {
          // Client error (4xx) - don't retry
          processedIds.push(mutation.id); // Remove from queue to avoid infinite retry
          result.errors.push({
            mutationId: mutation.id,
            error: `Client error: ${response.status} - ${response.statusText}`,
          });
          result.failed++;
        }
      } catch (error) {
        // Network error - retry later
        await this.storage.incrementMutationRetry(tenantId, mutation.id);
        failedMutations.push(mutation);
        result.errors.push({
          mutationId: mutation.id,
          error: error instanceof Error ? error.message : 'Network error',
        });
        result.failed++;
      }
    }

    // Remove successfully processed mutations
    if (processedIds.length > 0) {
      await this.storage.removeMutations(tenantId, processedIds);
    }

    // Clean up mutations that exceeded max retries
    const toRemove = failedMutations.filter(m => m.retry_count >= MAX_RETRIES);
    if (toRemove.length > 0) {
      await this.storage.removeMutations(tenantId, toRemove.map(m => m.id));
      for (const m of toRemove) {
        result.errors.push({
          mutationId: m.id,
          error: 'Max retries exceeded, removed from queue',
        });
      }
    }

    return result;
  }

  private async executeMutation(
    tenantId: string,
    mutation: QueuedMutation
  ): Promise<Response> {
    const { type, payload, metadata } = mutation;

    // Get auth token for tenant
    const session = await this.storage.getSession(tenantId);
    if (!session) {
      throw new Error('No active session for tenant');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${session.access_token}`,
      'X-Tenant-ID': tenantId,
      ...metadata?.headers,
    };

    const endpoint = metadata?.endpoint || this.getEndpointForType(type);
    const method = metadata?.method || this.getMethodForType(type);

    return fetch(endpoint, {
      method,
      headers,
      body: JSON.stringify(payload),
      credentials: 'include',
    });
  }

  private getEndpointForType(type: MutationType): string {
    const baseUrl = import.meta.env.VITE_API_URL || '/api';
    const endpoints: Record<MutationType, string> = {
      create_order: `${baseUrl}/tenant/orders`,
      update_order: `${baseUrl}/tenant/orders`,
      delete_order: `${baseUrl}/tenant/orders`,
      create_catalog_item: `${baseUrl}/tenant/catalog/items`,
      update_catalog_item: `${baseUrl}/tenant/catalog/items`,
      delete_catalog_item: `${baseUrl}/tenant/catalog/items`,
      update_delivery_status: `${baseUrl}/tenant/delivery/orders/status`,
      sync_catalog: `${baseUrl}/tenant/delivery/catalog/sync`,
      authorize_delivery_platform: `${baseUrl}/tenant/delivery/integrations/authorize`,
    };
    return endpoints[type];
  }

  private getMethodForType(type: MutationType): string {
    const methods: Record<MutationType, string> = {
      create_order: 'POST',
      update_order: 'PATCH',
      delete_order: 'DELETE',
      create_catalog_item: 'POST',
      update_catalog_item: 'PATCH',
      delete_catalog_item: 'DELETE',
      update_delivery_status: 'PATCH',
      sync_catalog: 'POST',
      authorize_delivery_platform: 'POST',
    };
    return methods[type];
  }

  private async resolveConflict(
    mutation: QueuedMutation,
    response: Response
  ): Promise<ConflictResolution> {
    // Try to get server state
    try {
      const serverData = await response.json();
      // Default strategy: server wins for safety
      // In a real app, you might show a UI for manual resolution
      return { strategy: 'server_wins' };
    } catch {
      return { strategy: 'server_wins' };
    }
  }

  private async hasPendingMutations(): Promise<boolean> {
    const allKeys = await this.storage.getAllKeys?.() || [];
    for (const key of allKeys) {
      if (key.startsWith('offline_queue_')) {
        const mutations = await this.storage.getPendingMutations(
          key.replace('offline_queue_', '')
        );
        if (mutations.length > 0) return true;
      }
    }
    return false;
  }

  private registerBackgroundSync(): void {
    if (!this.backgroundSyncSupported) return;

    navigator.serviceWorker.ready.then(registration => {
      registration.sync.register('alex-grid-offline-sync').catch((err: unknown) => {
        console.warn('Background sync registration failed:', err);
      });
    });
  }

  private startPeriodicSync(): void {
    // Sync every 30 seconds when online
    this.syncInterval = setInterval(() => {
      if (this.isOnline && !this.syncInProgress) {
        this.processQueue();
      }
    }, 30000);
  }

  /**
   * Force sync now
   */
  async forceSync(): Promise<SyncResult> {
    if (!this.isOnline) {
      throw new Error('Cannot sync while offline');
    }
    return this.processQueue();
  }

  /**
   * Get all pending mutations across all tenants
   */
  async getAllPendingMutations(): Promise<QueuedMutation[]> {
    const allKeys = await this.storage.getAllKeys() || [];
    const allMutations: QueuedMutation[] = [];

    for (const key of allKeys) {
      if (key.startsWith('offline_queue_')) {
        const tenantId = key.replace('offline_queue_', '');
        const mutations = await this.storage.getPendingMutations(tenantId);
        allMutations.push(...mutations as QueuedMutation[]);
      }
    }

    return allMutations.sort((a, b) => a.timestamp - b.timestamp);
  }

  /**
   * Get pending mutation count for a tenant
   */
  async getPendingCount(tenantId: string): Promise<number> {
    const mutations = await this.storage.getPendingMutations(tenantId);
    return mutations.length;
  }

  /**
   * Clear all queues for a tenant
   */
  async clearTenantQueue(tenantId: string): Promise<void> {
    await this.storage.clearTenantData(tenantId);
  }

  /**
   * Retry a specific failed mutation
   */
  async retryMutation(tenantId: string, mutationId: string): Promise<void> {
    const mutations = await this.storage.getPendingMutations(tenantId);
    const mutation = mutations.find(m => m.id === mutationId);
    if (mutation) {
      mutation.retry_count = 0;
      await this.storage.removeMutations(tenantId, [mutationId]);
      await this.storage.queueMutation(mutation);
      this.processQueue();
    }
  }

  /**
   * Cleanup - call on app shutdown
   */
  destroy(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
    this.listeners.clear();
  }
}

// Singleton instance
let instance: OfflineQueueService | null = null;

export { OfflineQueueService };

export function getOfflineQueue(): OfflineQueueService {
  if (!instance) {
    instance = new OfflineQueueService();
  }
  return instance;
}

// React hook for using offline queue
export function useOfflineQueue() {
  const queue = getOfflineQueue();
  const [status, setStatus] = (() => {
    let state: SyncStatus = queue.getSyncStatus();
    const setState = (s: SyncStatus) => state = s;
    return [state, setState] as const;
  })();

  // This is a simplified hook - in real usage, use useState/useEffect
  return {
    queue,
    status: queue.getSyncStatus(),
    enqueue: queue.enqueue.bind(queue),
    forceSync: queue.forceSync.bind(queue),
    getPendingCount: queue.getPendingCount.bind(queue),
    onStatusChange: queue.onSyncStatusChange.bind(queue),
  };
}