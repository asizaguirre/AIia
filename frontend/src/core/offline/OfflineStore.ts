interface EncryptedOrderSnapshot {
  tenantId: string;
  iv: string;
  ciphertext: string;
  savedAt: number;
}

export class OfflineStore {
  private static readonly dbName = "AlExPlatform_OfflineDB";
  private static readonly dbVersion = 2;
  private static dbPromise: Promise<IDBDatabase> | null = null;

  public static async init(): Promise<void> {
    await this.getDb();
  }

  public static async saveOrders(
    tenantId: string,
    hmacSecret: string,
    orders: unknown[]
  ): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.deriveCacheKey(tenantId, hmacSecret);
    const plaintext = new TextEncoder().encode(JSON.stringify(orders));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(tenantId) },
      key,
      plaintext
    );
    const record: EncryptedOrderSnapshot = {
      tenantId,
      iv: this.toBase64(iv),
      ciphertext: this.toBase64(new Uint8Array(ciphertext)),
      savedAt: Date.now(),
    };
    const db = await this.getDb();
    await this.writeTransaction(db, (store) => store.put(record));
  }

  public static async loadOrders<T>(
    tenantId: string,
    hmacSecret: string
  ): Promise<{ orders: T[]; savedAt: number } | null> {
    const db = await this.getDb();
    const record = await this.readRecord(db, tenantId);
    if (!record) return null;

    try {
      const key = await this.deriveCacheKey(tenantId, hmacSecret);
      const plaintext = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: this.fromBase64(record.iv),
          additionalData: new TextEncoder().encode(tenantId),
        },
        key,
        this.fromBase64(record.ciphertext)
      );
      const orders: unknown = JSON.parse(new TextDecoder().decode(plaintext));
      if (!Array.isArray(orders)) {
        throw new Error("O snapshot offline de pedidos possui formato inválido.");
      }
      return { orders: orders as T[], savedAt: record.savedAt };
    } catch (error) {
      if (error instanceof Error && error.message.includes("formato inválido")) throw error;
      throw new Error("O snapshot offline não pôde ser autenticado com a sessão deste negócio.");
    }
  }

  private static async deriveCacheKey(tenantId: string, hmacSecret: string): Promise<CryptoKey> {
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(hmacSecret),
      "HKDF",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new TextEncoder().encode("alex-grid-offline-cache-v1"),
        info: new TextEncoder().encode(`delivery-orders:${tenantId}`),
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  private static getDb(): Promise<IDBDatabase> {
    if (!window.indexedDB) {
      return Promise.reject(new Error("Este dispositivo não oferece IndexedDB para cache offline seguro."));
    }
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("encrypted_order_snapshots")) {
          db.createObjectStore("encrypted_order_snapshots", { keyPath: "tenantId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Não foi possível abrir o cache offline."));
    });
    return this.dbPromise;
  }

  private static readRecord(db: IDBDatabase, tenantId: string): Promise<EncryptedOrderSnapshot | null> {
    return new Promise((resolve, reject) => {
      const request = db.transaction("encrypted_order_snapshots", "readonly")
        .objectStore("encrypted_order_snapshots").get(tenantId);
      request.onsuccess = () => resolve((request.result as EncryptedOrderSnapshot | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("Falha ao ler snapshot offline."));
    });
  }

  private static writeTransaction(
    db: IDBDatabase,
    write: (store: IDBObjectStore) => IDBRequest
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("encrypted_order_snapshots", "readwrite");
      write(transaction.objectStore("encrypted_order_snapshots"));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Falha ao gravar snapshot offline."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Gravação do snapshot offline cancelada."));
    });
  }

  private static toBase64(value: Uint8Array): string {
    let binary = "";
    value.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  private static fromBase64(value: string): Uint8Array<ArrayBuffer> {
    const binary = atob(value);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }
}
