/**
 * BackConfManager.ts — Gerenciador Criptográfico do back-conf no Frontend
 *
 * Responsabilidades:
 * 1. Importar o envelope cifrado 'back-conf-*.enc' (JSON).
 * 2. Validar a integridade SHA-256 e a Assinatura Digital Ed25519 do Back-Node.
 * 3. Decifrar o payload em memória RAM com a chave de ativação via AES-256-GCM + PBKDF2 (WebCrypto API).
 * 4. Manter as credenciais apenas na memória da sessão web atual.
 */
import { apiUrl } from "../net/ApiClient";

type JsonObject = Record<string, unknown>;

function toJsonObject(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonObject
    : null;
}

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
  systemRole?: string; // SUPER_ADMIN, MATRIX, STORE, BRANCH
}

export class BackConfManager {
  private static activeSession: DecryptedTenantSession | null = null;

  public static isValidActivationCode(code: string): boolean {
    return /^[A-Za-z0-9_-]{43}$/.test(code);
  }

  /**
   * Decifra e ativa o back-conf fornecido pelo usuário.
   */
  public static async importAndActivate(
    envelopeJson: string,
    activationCode: string
  ): Promise<DecryptedTenantSession> {
    const subtle = this.requireSubtleCrypto();
    if (!this.isValidActivationCode(activationCode)) {
      throw new Error("A chave de ativação deve conter 43 caracteres.");
    }

    let envelope: BackConfEnvelope;
    try {
      const parsed: unknown = JSON.parse(envelopeJson);
      if (!toJsonObject(parsed)) throw new Error("not an object");
      envelope = parsed as BackConfEnvelope;
    } catch {
      throw new Error("O arquivo back-conf não contém um envelope JSON válido.");
    }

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
    const hashBuffer = await subtle.digest("SHA-256", ciphertextBytes);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    if (hashHex !== envelope.integrity_sha256) {
      throw new Error("FALHA DE INTEGRIDADE: O arquivo de configuração está corrompido ou adulterado.");
    }

    await this.verifyIssuerSignature(envelope, ciphertextBytes, subtle);

    // 2. Derivação de Chave AES-256 via PBKDF2 (WebCrypto API)
    const salt = this.base64ToUint8(envelope.kdf.salt_b64);
    const nonce = this.base64ToUint8(envelope.cipher.nonce_b64);
    const iterations = envelope.kdf.iterations;
    if (salt.length < 16 || nonce.length !== 12) {
      throw new Error("O sal ou nonce criptográfico do back-conf é inválido.");
    }

    const enc = new TextEncoder();
    const activationKeyMaterial = await subtle.importKey(
      "raw",
      enc.encode(activationCode),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );

    const aesKey = await subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: salt,
        iterations: iterations,
        hash: "SHA-256",
      },
      activationKeyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );

    // 3. Decifração com Dados Associados (AEAD)
    const associatedData = enc.encode(`${envelope.magic}:${envelope.version}:${envelope.tenant_id}`);

    let decryptedBuffer: ArrayBuffer;
    try {
      decryptedBuffer = await subtle.decrypt(
        {
          name: "AES-GCM",
          iv: nonce,
          additionalData: associatedData,
        },
        aesKey,
        ciphertextBytes
      );
    } catch {
      throw new Error("Chave incorreta ou dados corrompidos. Não foi possível decifrar o back-conf.");
    }
    let payload: JsonObject;
    try {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(decryptedBuffer));
      const object = toJsonObject(parsed);
      if (!object) throw new Error("not an object");
      payload = object;
    } catch {
      throw new Error("O conteúdo decifrado do back-conf não é um JSON válido.");
    }
    const tenant = toJsonObject(payload.tenant);
    const credentials = toJsonObject(payload.credentials);
    const gateway = toJsonObject(payload.gateway);
    const permissions = toJsonObject(payload.permissions);
    if (!tenant || tenant.tenant_id !== envelope.tenant_id) {
      throw new Error("O tenant do payload não corresponde ao cabeçalho do back-conf.");
    }

    const tenantToken = typeof credentials?.tenant_token === "string"
      ? credentials.tenant_token
      : credentials?.tenant_api_key;
    const hmacSecret = credentials?.hmac_signing_secret;
    const primaryEndpoint = gateway?.primary_endpoint;
    const routes = permissions?.allowed_routes;
    if (
      !gateway
      || typeof tenantToken !== "string"
      || typeof hmacSecret !== "string"
      || !Array.isArray(routes)
      || typeof primaryEndpoint !== "string"
    ) {
      throw new Error("O payload do back-conf está incompleto.");
    }
    let endpoint: URL;
    try {
      endpoint = new URL(primaryEndpoint);
    } catch {
      throw new Error("O endpoint do Back-Node no back-conf é inválido.");
    }
    if (
      !["https:", "http:"].includes(endpoint.protocol)
      || endpoint.username
      || endpoint.password
      || (endpoint.protocol === "http:" && !["localhost", "127.0.0.1", "::1"].includes(endpoint.hostname))
    ) {
      throw new Error(
        "O endpoint do Back-Node usa HTTP em um host remoto. Configure HTTPS válido em PUBLIC_API_ENDPOINT e gere um novo back-conf."
      );
    }

    const session: DecryptedTenantSession = {
      tenantId: String(tenant.tenant_id),
      businessName: typeof tenant.business_name === "string" ? tenant.business_name : envelope.business_name,
      ownerEmail: typeof tenant.owner_email === "string" ? tenant.owner_email : envelope.owner_email,
      tenantToken,
      hmacSigningSecret: hmacSecret,
      primaryEndpoint: endpoint.toString().replace(/\/$/, ""),
      websocketEndpoint: typeof gateway.websocket_endpoint === "string" ? gateway.websocket_endpoint : "",
      allowedRoutes: routes.filter(
        (route: unknown): route is string => typeof route === "string"
      ),
      systemRole: typeof tenant.system_role === "string" ? tenant.system_role : undefined,
    };

    this.activeSession = session;
    return session;
  }

  public static getActiveSession(): DecryptedTenantSession | null {
    return this.activeSession;
  }

  public static clearSession(): void {
    this.activeSession = null;
    sessionStorage.removeItem("alex_active_tenant_id");
    sessionStorage.removeItem("alex_primary_endpoint");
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
    ciphertext: Uint8Array,
    subtle: SubtleCrypto
  ): Promise<void> {
    if (envelope.signature?.algorithm !== "Ed25519" || !envelope.signature.signature_b64) {
      throw new Error("O arquivo não contém uma assinatura Ed25519 válida.");
    }
    if (envelope.signature.issuer !== "alex-back-node") {
      throw new Error("O emissor da assinatura do arquivo não é reconhecido.");
    }
    const configResponse = await fetch(apiUrl("/api/auth/config"), { cache: "no-store" });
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
    const publicKey = await subtle.importKey(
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
    const digest = await subtle.digest("SHA-256", signedBytes);
    const valid = await subtle.verify(
      { name: "Ed25519" } as AlgorithmIdentifier,
      publicKey,
      this.base64ToUint8(envelope.signature.signature_b64),
      digest
    );
    if (!valid) {
      throw new Error("A assinatura digital do Back-Node é inválida.");
    }
  }

  private static requireSubtleCrypto(): SubtleCrypto {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      const origin = typeof globalThis.location === "undefined"
        ? "origem desconhecida"
        : globalThis.location.origin;
      const localOrigin = typeof globalThis.location !== "undefined"
        && ["localhost", "127.0.0.1", "[::1]"].includes(globalThis.location.hostname);
      const accessHint = localOrigin
        ? "Atualize o navegador ou abra novamente http://localhost na máquina local."
        : "Na mesma máquina, abra http://localhost:8080; em outro dispositivo, use a URL HTTPS do túnel ou proxy TLS.";
      throw new Error(
        `A criptografia segura do navegador está indisponível em ${origin}. ${accessHint}`
      );
    }
    return subtle;
  }
}
