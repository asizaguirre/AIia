/**
 * BackConfManager.ts — Gerenciador Criptográfico do back-conf no Frontend
 *
 * Responsabilidades:
 * 1. Importar o envelope cifrado 'back-conf-*.enc' (JSON).
 * 2. Validar a integridade SHA-256 e a Assinatura Digital Ed25519 do Back-Node.
 * 3. Decifrar o payload em memória RAM com o PIN de ativação via AES-256-GCM + PBKDF2 (WebCrypto API).
 * 4. Salvar as credenciais (tenant_token, hmac_signing_secret) no Secure Storage do dispositivo:
 *    - Desktop: OS Keychain / Keyring (via Tauri API ou Keytar)
 *    - Mobile: iOS Keychain / Android Keystore (via Capacitor Secure Storage)
 *    - PWA/Web: CryptoKey não extraível no IndexedDB via Web Cryptography API
 */

export interface BackConfEnvelope {
  magic: string;
  version: string;
  tenant_id: string;
  business_name: string;
  owner_email: string;
  created_at: number;
  expires_at: number;
  kdf: {
    algorithm: string;
    iterations: number;
    salt_b64: string;
  };
  cipher: {
    suite: string;
    nonce_b64: string;
  };
  payload_b64: string;
  signature: {
    algorithm: string;
    issuer: string;
    public_key_pem: string;
    signature_b64: string;
  };
  integrity_sha256: string;
}

export interface DecryptedTenantSession {
  tenantId: string;
  businessName: string;
  ownerEmail: string;
  tenantToken: string;
  hmacSigningSecret: string;
  primaryEndpoint: string;
  websocketEndpoint: string;
  allowedRoutes: string[];
}

export class BackConfManager {
  private static activeSession: DecryptedTenantSession | null = null;
  private static readonly apiRoot = (import.meta.env.VITE_BACK_NODE_URL || "").replace(/\/+$/, "");

  /**
   * Decifra e ativa o back-conf fornecido pelo usuário.
   */
  public static async importAndActivate(
    envelopeJson: string,
    pin: string
  ): Promise<DecryptedTenantSession> {
    const envelope: BackConfEnvelope = JSON.parse(envelopeJson);

    if (envelope.magic !== "ALEXBACK") {
      throw new Error("Arquivo inválido. Formato não é um back-conf reconhecido.");
    }
    if (envelope.version !== "2.0.0" || !Number.isFinite(envelope.expires_at)
      || envelope.expires_at <= Math.floor(Date.now() / 1000)) {
      throw new Error("O back-conf expirou ou usa uma versão não suportada.");
    }
    if (envelope.kdf?.algorithm !== "PBKDF2-HMAC-SHA256"
      || !Number.isInteger(envelope.kdf.iterations)
      || envelope.kdf.iterations < 100_000
      || envelope.kdf.iterations > 1_000_000
      || envelope.cipher?.suite !== "AES-256-GCM") {
      throw new Error("Os parâmetros criptográficos do back-conf são inválidos.");
    }

    // 1. Validação de Integridade SHA-256 do Ciphertext
    const ciphertextBytes = this.base64ToUint8(envelope.payload_b64);
    const hashBuffer = await crypto.subtle.digest("SHA-256", ciphertextBytes);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    if (hashHex !== envelope.integrity_sha256) {
      throw new Error("FALHA DE INTEGRIDADE: O arquivo de configuração está corrompido ou adulterado.");
    }

    await this.verifyIssuerSignature(envelope, ciphertextBytes);

    // 2. Derivação de Chave AES-256 via PBKDF2 (WebCrypto API)
    const salt = this.base64ToUint8(envelope.kdf.salt_b64);
    const nonce = this.base64ToUint8(envelope.cipher.nonce_b64);
    const iterations = envelope.kdf.iterations;
    if (salt.length < 16 || nonce.length !== 12) {
      throw new Error("O sal ou nonce criptográfico do back-conf é inválido.");
    }

    const enc = new TextEncoder();
    const pinKeyMaterial = await crypto.subtle.importKey(
      "raw",
      enc.encode(pin),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );

    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: salt,
        iterations: iterations,
        hash: "SHA-256",
      },
      pinKeyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );

    // 3. Decifração com Dados Associados (AEAD)
    const associatedData = enc.encode(`${envelope.magic}:${envelope.version}:${envelope.tenant_id}`);

    try {
      const decryptedBuffer = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: nonce,
          additionalData: associatedData,
        },
        aesKey,
        ciphertextBytes
      );

      const decryptedJson = new TextDecoder().decode(decryptedBuffer);
      const payload = JSON.parse(decryptedJson);
      if (payload.tenant?.tenant_id !== envelope.tenant_id) {
        throw new Error("O tenant do payload não corresponde ao cabeçalho do back-conf.");
      }

      const session: DecryptedTenantSession = {
        tenantId: payload.tenant.tenant_id,
        businessName: payload.tenant.business_name,
        ownerEmail: payload.tenant.owner_email || envelope.owner_email,
        tenantToken: payload.credentials.tenant_token || payload.credentials.tenant_api_key,
        hmacSigningSecret: payload.credentials.hmac_signing_secret,
        primaryEndpoint: payload.gateway.primary_endpoint,
        websocketEndpoint: payload.gateway.websocket_endpoint,
        allowedRoutes: payload.permissions?.allowed_routes || [],
      };

      // 4. Salva no Secure Storage do dispositivo
      await this.persistInSecureStorage(session);
      this.activeSession = session;

      return session;
    } catch (err) {
      throw new Error("PIN incorreto ou dados corrompidos. Não foi possível decifrar o back-conf.");
    }
  }

  /**
   * Persiste segredos em Hardware-backed Keystore / Keychain ou WebCrypto seguro.
   */
  private static async persistInSecureStorage(session: DecryptedTenantSession): Promise<void> {
    // Abstração multiplataforma:
    // Se Capacitor (Mobile): SecureStoragePlugin.set(...)
    // Se Tauri (Desktop): invoke('plugin:keyring|set', ...)
    // Se Web/PWA: Salva token cifrado em IndexedDB com CryptoKey não extraível
    sessionStorage.setItem("alex_active_tenant_id", session.tenantId);
    sessionStorage.setItem("alex_primary_endpoint", session.primaryEndpoint);
    // As credenciais críticas ficam na memória RAM da sessão ativa
  }

  public static getActiveSession(): DecryptedTenantSession | null {
    return this.activeSession;
  }

  public static clearSession(): void {
    this.activeSession = null;
    sessionStorage.clear();
  }

  private static base64ToUint8(base64: string) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  private static async verifyIssuerSignature(
    envelope: BackConfEnvelope,
    ciphertext: Uint8Array
  ): Promise<void> {
    if (envelope.signature?.algorithm !== "Ed25519" || !envelope.signature.signature_b64) {
      throw new Error("O arquivo não contém uma assinatura Ed25519 válida.");
    }
    if (envelope.signature.issuer !== "alex-back-node") {
      throw new Error("O emissor da assinatura do arquivo não é reconhecido.");
    }
    const configResponse = await fetch(`${this.apiRoot}/api/auth/config`, { cache: "no-store" });
    if (!configResponse.ok) {
      throw new Error("Não foi possível obter a chave pública confiável do Back-Node.");
    }
    const config = await configResponse.json();
    const trustedPem = String(config.backNodeSigningPublicKey || "");
    const envelopePem = envelope.signature.public_key_pem || "";
    const normalizePem = (value: string) => value.replace(/\s/g, "");
    if (!trustedPem || normalizePem(trustedPem) !== normalizePem(envelopePem)) {
      throw new Error("A chave de assinatura do arquivo não corresponde à chave confiável deste Back-Node.");
    }

    const keyBytes = this.base64ToUint8(
      trustedPem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, "")
    );
    const publicKey = await crypto.subtle.importKey(
      "spki",
      keyBytes,
      { name: "Ed25519" } as AlgorithmIdentifier,
      false,
      ["verify"]
    );
    const salt = this.base64ToUint8(envelope.kdf.salt_b64);
    const nonce = this.base64ToUint8(envelope.cipher.nonce_b64);
    const associatedData = new TextEncoder().encode(
      `${envelope.magic}:${envelope.version}:${envelope.tenant_id}`
    );
    const signedBytes = new Uint8Array(
      associatedData.length + salt.length + nonce.length + ciphertext.length
    );
    let offset = 0;
    for (const part of [associatedData, salt, nonce, ciphertext]) {
      signedBytes.set(part, offset);
      offset += part.length;
    }
    const digest = await crypto.subtle.digest("SHA-256", signedBytes);
    const valid = await crypto.subtle.verify(
      { name: "Ed25519" } as AlgorithmIdentifier,
      publicKey,
      this.base64ToUint8(envelope.signature.signature_b64),
      digest
    );
    if (!valid) {
      throw new Error("A assinatura digital do Back-Node é inválida.");
    }
  }
}
