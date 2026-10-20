/**
 * DeliveryPlatformManager.ts — Hub de Interoperabilidade com Plataformas de Entrega
 * 
 * Funcionalidades:
 * 1. Persistência do onboarding e de configurações de plataforma por tenant.
 * 2. Guias e checklists de homologação (iFood, 99Food, Rappi, Uber Eats, Keeta).
 * 3. Cifragem em repouso para credenciais e dados sensíveis.
 * 4. Persistência e gestão interna de pedidos isolada por tenant.
 * Adaptadores comerciais e sincronização externa ainda não estão implementados.
 */

import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { apiUrl, readApiResponse } from "../../core/net/ApiClient";
import { OfflineStore } from "../../core/offline/OfflineStore";

export type DeliveryPlatform = "IFOOD" | "RAPPI" | "99FOOD" | "UBER_EATS" | "KEETA";

export interface DeliveryChecklist {
  platform: string;
  platform_name: string;
  partner_portal_url?: string;
  api_docs_url?: string;
  cnae_required: string;
  logistics_options: string[];
  required_documents: string[];
  system_automation_status: string;
}

export interface ConfiguredDeliveryPlatform {
  platform: DeliveryPlatform;
  merchant_id: string;
  status: string;
  logistics_mode: "propria" | "plataforma";
  n8n_order_agent_id: string | null;
  catalog_synced: boolean;
  credentials_secured: boolean;
}

export interface DeliveryOnboardingPayload {
  cnpj: string;
  cnae: string;
  razao_social: string;
  nome_fantasia: string;
  vertical: "alimentacao" | "mercado" | "farmacia" | "pet" | "conveniencia" | "ecommerce";
  banco_codigo: string;
  banco_agencia: string;
  banco_conta: string;
  pix?: string;
  cep: string;
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  estado: string;
  responsavel_nome: string;
  responsavel_cpf: string;
  logistica: "propria" | "plataforma" | "hibrida";
  raio_km: number;
}

export interface PlatformConfigPayload {
  platform: DeliveryPlatform;
  merchant_id: string;
  client_id?: string;
  client_secret?: string;
  api_key?: string;
  logistics_mode: "propria" | "plataforma";
  n8n_order_agent_id?: string;
}

export interface DeliveryOrder {
  order_id: string;
  platform: string;
  customer_name: string;
  total_amount: number;
  status: "RECEIVED" | "CONFIRMED" | "PREPARING" | "READY" | "DISPATCHED" | "DELIVERED" | "CANCELLED";
  items: Array<{ name: string; quantity: number; price: number }>;
  created_at: number;
}

export class DeliveryPlatformManager {
  /**
   * Salva os dados de onboarding do negócio amarrados ao Token.
   */
  public static async saveOnboarding(data: DeliveryOnboardingPayload): Promise<unknown> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. back-conf não carregado.");

    const headers = await RequestSigner.signRequest(data);
    const resp = await fetch(`${session.primaryEndpoint}/delivery/onboarding`, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    });

    return readApiResponse(resp);
  }

  public static async getOnboarding(): Promise<DeliveryOnboardingPayload | null> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(`${session.primaryEndpoint}/delivery/onboarding`, { headers });
    if (response.status === 404) return null;
    return readApiResponse<DeliveryOnboardingPayload>(response);
  }

  public static async listConfiguredPlatforms(): Promise<ConfiguredDeliveryPlatform[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(`${session.primaryEndpoint}/delivery/platforms`, { headers });
    return readApiResponse<ConfiguredDeliveryPlatform[]>(response);
  }

  /** Persiste credenciais e metadados para uma futura integração com a plataforma. */
  public static async configurePlatform(config: PlatformConfigPayload): Promise<unknown> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest(config);
    const resp = await fetch(`${session.primaryEndpoint}/delivery/platforms/${config.platform}/configure`, {
      method: "POST",
      headers,
      body: JSON.stringify(config),
    });

    return readApiResponse(resp);
  }

  /** Solicita sincronização; sem adaptador, a API retorna ADAPTER_NOT_CONFIGURED. */
  public static async syncCatalog(platform: string): Promise<unknown> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(`${session.primaryEndpoint}/delivery/platforms/${platform}/sync-catalog`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse(resp);
  }

  public static async listOrders(): Promise<DeliveryOrder[]> {
    const session = this.requireSession();
    if (!navigator.onLine) {
      const cached = await OfflineStore.loadOrders<DeliveryOrder>(session.tenantId, session.hmacSigningSecret);
      if (!cached) throw new Error("Nenhum snapshot de pedidos foi salvo neste dispositivo para uso offline.");
      return cached.orders;
    }
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(`${session.primaryEndpoint}/delivery/orders`, { headers });
    const records = await readApiResponse<Array<{
      platform: string;
      platform_order_id: string;
      status: string;
      details: Record<string, unknown>;
      created_at: number;
    }>>(response);
    const orders = records.map((record) => {
      const status = record.status === "ACCEPTED" ? "CONFIRMED" : record.status;
      if (!["RECEIVED", "CONFIRMED", "PREPARING", "READY", "DISPATCHED", "DELIVERED", "CANCELLED"].includes(status)) {
        throw new Error(`Status de pedido não suportado: ${record.status}`);
      }
      return {
        order_id: record.platform_order_id,
        platform: record.platform,
        customer_name: String(record.details.customer_name || "Cliente"),
        total_amount: Number(record.details.total_amount || 0),
        status: status as DeliveryOrder["status"],
        items: this.parseOrderItems(record.details.items),
        created_at: typeof record.created_at === "number"
          ? record.created_at
          : Date.parse(String(record.created_at)),
      };
    });
    await OfflineStore.saveOrders(session.tenantId, session.hmacSigningSecret, orders);
    return orders;
  }

  public static async storeOrder(order: DeliveryOrder): Promise<void> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");
    const payload = {
      platform: order.platform,
      platform_order_id: order.order_id,
      status: order.status === "CONFIRMED" ? "ACCEPTED" : order.status,
      details: {
        customer_name: order.customer_name,
        total_amount: order.total_amount,
        items: order.items,
      },
    };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(`${session.primaryEndpoint}/delivery/orders`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    await readApiResponse(response);
  }

  /**
   * Obtém checklist oficial de adesão para parceiros.
   */
  public static async getChecklist(platform: string): Promise<DeliveryChecklist> {
    const session = BackConfManager.getActiveSession();
    const url = session
      ? `${session.primaryEndpoint}/delivery/checklist/${encodeURIComponent(platform)}`
      : apiUrl(`/api/tenant/delivery/checklist/${encodeURIComponent(platform)}`);
    const resp = await fetch(url);
    return readApiResponse<DeliveryChecklist>(resp);
  }

  private static requireSession() {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. Importe o back-conf.");
    return session;
  }

  private static parseOrderItems(value: unknown): DeliveryOrder["items"] {
    if (!Array.isArray(value)) return [];
    return value.map((item) => {
      if (typeof item !== "object" || item === null
        || !("name" in item) || !("quantity" in item) || !("price" in item)
        || typeof item.name !== "string" || typeof item.quantity !== "number"
        || typeof item.price !== "number") {
        throw new Error("A API retornou itens de pedido em formato inválido.");
      }
      return { name: item.name, quantity: item.quantity, price: item.price };
    });
  }
}
