/**
 * RequestSigner.ts — Assinador Criptográfico Stateless de Requisições do Frontend
 * 
 * Garante:
 * 1. Autenticação estrita do tenant via HMAC-SHA256.
 * 2. Proteção contra ataques de repetição (Replay Attacks) via Nonce e Timestamp.
 * 3. Integridade do payload (qualquer alteração no body invalida a assinatura).
 * 4. Proteção contra vazamento de segredos: chaves nunca trafegam em texto claro.
 */

import { BackConfManager } from "./BackConfManager";

export type SignedHeaders = Record<string, string> & {
  "X-Tenant-ID": string;
  "X-Tenant-Token": string;
  "X-Timestamp": string;
  "X-Nonce": string;
  "X-Signature": string;
  "Content-Type": string;
};

export class RequestSigner {
  /**
   * Assina uma requisição HTTP destinada ao Back-Node.
   */
  public static async signRequest(body: any = {}): Promise<SignedHeaders> {
    const session = BackConfManager.getActiveSession();
    if (!session) {
      throw new Error("Sessão não autenticada. Importe o back-conf do seu negócio primeiro.");
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = this.generateNonce(16);
    const bodyStr = typeof body === "string" ? body : JSON.stringify(body);

    // Mensagem a assinar: tenant_id:timestamp:nonce:body
    const message = `${session.tenantId}:${timestamp}:${nonce}:${bodyStr}`;

    // Cálculo HMAC-SHA256 via WebCrypto API nativa
    const signatureHex = await this.calculateHmacSha256(session.hmacSigningSecret, message);

    return {
      "X-Tenant-ID": session.tenantId,
      "X-Tenant-Token": session.tenantToken,
      "X-Timestamp": timestamp,
      "X-Nonce": nonce,
      "X-Signature": signatureHex,
      "Content-Type": "application/json",
    };
  }

  private static async calculateHmacSha256(secret: string, data: string): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );

    const signature = await crypto.subtle.sign("HMAC", key, enc.encode(data));
    return Array.from(new Uint8Array(signature))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  private static generateNonce(length: number): string {
    const array = new Uint8Array(length / 2);
    crypto.getRandomValues(array);
    return Array.from(array)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
}
