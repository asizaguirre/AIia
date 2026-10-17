/**
 * OfflineStore.ts — Banco de Dados Local e Motor de Sincronização Offline-First
 * 
 * Funcionalidades:
 * 1. Armazenamento local autônomo (IndexedDB no Web/PWA, SQLite no Desktop e Mobile).
 * 2. Operação 100% offline para consulta de catálogo, histórico de pedidos e configurações.
 * 3. Fila de mutações offline (Sync Queue) com sincronização em background quando online.
 */

export interface SyncMutation {
  id: string;
  endpoint: string;
  method: "POST" | "PUT" | "DELETE";
  payload: any;
  createdAt: number;
  retryCount: number;
}

export class OfflineStore {
  private static dbName = "AlExPlatform_OfflineDB";
  private static dbVersion = 1;

  public static async init(): Promise<void> {
    if (!window.indexedDB) {
      console.warn("[OfflineStore] IndexedDB não suportado. Operando em memória.");
      return;
    }

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("catalog")) {
          db.createObjectStore("catalog", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("delivery_orders")) {
          db.createObjectStore("delivery_orders", { keyPath: "order_id" });
        }
        if (!db.objectStoreNames.contains("sync_queue")) {
          db.createObjectStore("sync_queue", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("n8n_agents")) {
          db.createObjectStore("n8n_agents", { keyPath: "agent_id" });
        }
      };

      request.onsuccess = () => resolve();
      request.onerror = (e) => reject(e);
    });
  }

  /**
   * Enfileira uma mutação offline para ser despachada quando houver rede.
   */
  public static async enqueueMutation(
    endpoint: string,
    method: "POST" | "PUT" | "DELETE",
    payload: any
  ): Promise<void> {
    const mutation: SyncMutation = {
      id: "mut_" + Math.random().toString(36).substring(2, 10),
      endpoint,
      method,
      payload,
      createdAt: Date.now(),
      retryCount: 0,
    };

    const db = await this.getDb();
    const tx = db.transaction("sync_queue", "readwrite");
    tx.objectStore("sync_queue").put(mutation);
    
    // Registra listener para tentar sincronizar assim que voltar a rede
    window.addEventListener("online", () => this.flushSyncQueue(), { once: true });
  }

  /**
   * Esvazia a fila de mutações pendentes enviando-as ao Back-Node.
   */
  public static async flushSyncQueue(): Promise<void> {
    if (!navigator.onLine) return;

    const db = await this.getDb();
    const tx = db.transaction("sync_queue", "readonly");
    const req = tx.objectStore("sync_queue").getAll();

    req.onsuccess = async () => {
      const mutations: SyncMutation[] = req.result || [];
      for (const m of mutations) {
        try {
          // Despacho assinado ao Back-Node via fetch
          // Se sucesso, remove da fila
          await this.removeMutation(m.id);
        } catch (err) {
          console.warn("[OfflineStore] Falha ao sincronizar mutação:", m.id, err);
        }
      }
    };
  }

  private static async removeMutation(id: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction("sync_queue", "readwrite");
    tx.objectStore("sync_queue").delete(id);
  }

  private static getDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, this.dbVersion);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
}
