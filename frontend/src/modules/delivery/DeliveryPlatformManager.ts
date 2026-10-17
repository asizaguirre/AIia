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
  platform: "IFOOD" | "RAPPI" | "99FOOD" | "UBER_EATS" | "KEETA";
  merchant_id: string;
  client_id?: string;
  client_secret?: string;
  logistics_mode: "propria" | "plataforma";
  n8n_order_agent_id?: string;
}

export interface DeliveryOrder {
  order_id: string;
  platform: string;
  customer_name: string;
  total_amount: number;
  status: "RECEIVED" | "CONFIRMED" | "PREPARING" | "READY" | "DISPATCHED" | "DELIVERED";
  items: Array<{ name: string; quantity: number; price: number }>;
  created_at: number;
}

export class DeliveryPlatformManager {
  /**
   * Salva os dados de onboarding do negócio amarrados ao Token.
   */
  public static async saveOnboarding(data: DeliveryOnboardingPayload): Promise<any> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. back-conf não carregado.");

    const headers = await RequestSigner.signRequest(data);
    const resp = await fetch(`${session.primaryEndpoint}/delivery/onboarding`, {
      method: "POST",
      headers,
      body: JSON.stringify(data),
    });

    if (!resp.ok) {
      const err = await resp.json();
      throw new Error(err.message || "Falha ao salvar onboarding de entrega.");
    }
    return resp.json();
  }

  /** Persiste credenciais e metadados para uma futura integração com a plataforma. */
  public static async configurePlatform(config: PlatformConfigPayload): Promise<any> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest(config);
    const resp = await fetch(`${session.primaryEndpoint}/delivery/platforms/${config.platform}/configure`, {
      method: "POST",
      headers,
      body: JSON.stringify(config),
    });

    if (!resp.ok) {
      const err = await resp.json();
      throw new Error(err.message || "Falha ao configurar integração.");
    }
    return resp.json();
  }

  /** Solicita sincronização; sem adaptador, a API retorna ADAPTER_NOT_CONFIGURED. */
  public static async syncCatalog(platform: string): Promise<any> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(`${session.primaryEndpoint}/delivery/platforms/${platform}/sync-catalog`, {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    const result = await resp.json();
    if (!resp.ok) {
      throw new Error(result.message || `Falha ao sincronizar o catálogo (${resp.status}).`);
    }
    return result;
  }

  public static async listOrders(): Promise<DeliveryOrder[]> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(`${session.primaryEndpoint}/delivery/orders`, { headers });
    const records = await this.readResponse<Array<{
      platform: string;
      platform_order_id: string;
      status: string;
      details: Record<string, unknown>;
      created_at: number;
    }>>(response);
    return records.map((record) => {
      const status = record.status === "ACCEPTED" ? "CONFIRMED" : record.status;
      if (!["RECEIVED", "CONFIRMED", "PREPARING", "READY", "DISPATCHED", "DELIVERED"].includes(status)) {
        throw new Error(`Status de pedido não suportado: ${record.status}`);
      }
      return {
        order_id: record.platform_order_id,
        platform: record.platform,
        customer_name: String(record.details.customer_name || "Cliente"),
        total_amount: Number(record.details.total_amount || 0),
        status: status as DeliveryOrder["status"],
        items: Array.isArray(record.details.items)
          ? record.details.items as DeliveryOrder["items"]
          : [],
        created_at: typeof record.created_at === "number"
          ? record.created_at
          : Date.parse(String(record.created_at)),
      };
    });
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
    await this.readResponse(response);
  }

  /**
   * Obtém checklist oficial de adesão para parceiros.
   */
  public static async getChecklist(platform: string): Promise<any> {
    const session = BackConfManager.getActiveSession();
    const endpoint = session
      ? session.primaryEndpoint
      : `${(import.meta.env.VITE_BACK_NODE_URL || "").replace(/\/+$/, "")}/api/tenant`;
    const resp = await fetch(`${endpoint}/delivery/checklist/${encodeURIComponent(platform)}`);
    return this.readResponse(resp);
  }

  private static async readResponse<T>(response: Response): Promise<T> {
    let result: Record<string, unknown>;
    try {
      result = await response.json();
    } catch {
      throw new Error(`A API de delivery retornou uma resposta inválida (${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(
        typeof result.message === "string" ? result.message : `Falha na API de delivery (${response.status}).`
      );
    }
    return result as T;
  }
}
