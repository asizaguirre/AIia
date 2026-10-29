/**
 * DeliveryPlatformManager.ts — Hub de Interoperabilidade com Plataformas de Entrega
 * 
 * Funcionalidades:
 * 1. Persistência do onboarding e de configurações de plataforma por tenant.
 * 2. Guias e checklists de homologação (iFood, 99Food, Rappi, Uber Eats, Keeta).
 * 3. Cifragem em repouso para credenciais e dados sensíveis.
 * 4. Persistência e gestão interna de pedidos isolada por tenant.
 * iFood possui fluxo OAuth e publicação explícita de catálogo; Uber Eats possui
 * autenticação e publicação de cardápio no sandbox. As demais aguardam adaptadores.
 */

import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { apiUrl, readApiResponse, tenantApiUrl } from "../../core/net/ApiClient";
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
  catalog_imported: boolean;
  credentials_secured: boolean;
  service_availability?: Array<{
    day_of_week: string;
    time_periods: Array<{ start_time: string; end_time: string }>;
  }>;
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
  raio_km: number;
}

export interface PlatformConfigPayload {
  platform: DeliveryPlatform;
  merchant_id: string;
  client_id?: string;
  client_secret?: string;
  api_key?: string;
  service_availability?: Array<{
    day_of_week: string;
    time_periods: Array<{ start_time: string; end_time: string }>;
  }>;
  logistics_mode: "propria" | "plataforma";
  n8n_order_agent_id?: string;
}

export interface UberEatsConnectionTest {
  status: string;
  merchant_id: string;
  store_name: string;
  environment: "SANDBOX";
  message: string;
}

export interface UberEatsAuthorizationStart {
  status: "PENDING_AUTHORIZATION";
  authorization_url: string;
  state: string;
  expires_in: number;
  redirect_uri: string;
}

export interface UberEatsAuthorizedStore {
  store_id: string;
  name: string;
}

export interface DeliveryOrder {
  order_id: string;
  platform: string;
  customer_name: string;
  customer_phone?: string;
  notes?: string;
  total_amount: number;
  status: "RECEIVED" | "CONFIRMED" | "PREPARING" | "READY" | "DISPATCHED" | "DELIVERED" | "CANCELLED";
  items: Array<{ name: string; quantity: number; price: number }>;
  created_at: number;
}

export interface DeliveryCatalogItem {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  available: boolean;
  image_media_id?: string | null;
  image_url?: string;
  created_at?: number;
  updated_at?: number;
}

export interface PublicMenuSettings {
  slug: string;
  title: string;
  description: string;
  accent_color: string;
  logo_media_id?: string | null;
  published: boolean;
}

export interface IfoodAuthorizationRequest {
  status: "PENDING_AUTHORIZATION";
  user_code: string;
  verification_url: string;
  expires_in: number;
}

export interface IfoodConnectionTest {
  status: "CONNECTED";
  merchant_id: string;
  catalog_count: number;
  catalogs: Array<{ catalog_id: string; status: string; contexts: string[] }>;
}

export interface IfoodMerchant {
  merchant_id: string;
  name: string;
}

export interface IfoodCategory {
  id: string;
  name: string;
}

export interface IfoodCatalogImportResult {
  status: string;
  categories_read: number;
  items_imported: number;
  items_skipped: number;
  items_skipped_details: Array<{ item: string; reason: string; action: string }>;
  items_with_generated_name: string[];
  message: string;
}

export interface IfoodCatalogPublishResult {
  status: string;
  merchant_id: string;
  items_published: number;
  items_omitted_unavailable?: number;
  categories_created: number;
  message: string;
}

export interface CarrierOption {
  carrierKey: string;
  carrierName: string;
  deliveryFee: number;
  estimatedMinutes: number;
  hireUrl: string;
  isRecommendedCheapest: boolean;
}

export interface DeliveryCalculationResult {
  distance_km: number;
  items_total: number;
  delivery_available: boolean;
  lowest_delivery_fee: number;
  total_with_delivery: number;
  recommended_carrier: string;
  recommended_carrier_key: string;
  all_options: CarrierOption[];
}

export interface OwnDeliverySettings {
  active: boolean;
  maxDistanceKm: number;
  baseFee: number;
  feePerKm: number;
  freeDeliveryMinTotal: number | null;
  minDeliveryTimeMin: number;
  maxDeliveryTimeMin: number;
}

export interface MarketTrend {
  platform: string;
  product_category: string;
  keyword: string;
  search_volume_score: number;
  trending_growth_pct: number;
  recommended_action: string;
}

export interface PublishAllResult {
  total_platforms: number;
  synced_platforms: number;
  platform_details: Record<string, { status: string; mode?: string; message?: string; details?: unknown; error?: string }>;
}

export class DeliveryPlatformManager {
  /**
   * Salva os dados de onboarding do negócio amarrados ao Token.
   */
  public static async saveOnboarding(data: DeliveryOnboardingPayload): Promise<unknown> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. back-conf não carregado.");

    const payload = Object.fromEntries(
      Object.entries(data).filter(([key]) => key !== "logistica")
    );
    const headers = await RequestSigner.signRequest(payload);
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/onboarding"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    return readApiResponse(resp);
  }

  public static async getOnboarding(): Promise<DeliveryOnboardingPayload | null> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/onboarding"), { headers });
    if (response.status === 404) return null;
    return readApiResponse<DeliveryOnboardingPayload>(response);
  }

  public static async listConfiguredPlatforms(): Promise<ConfiguredDeliveryPlatform[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/platforms"), { headers });
    return readApiResponse<ConfiguredDeliveryPlatform[]>(response);
  }

  public static async listCatalog(): Promise<DeliveryCatalogItem[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/catalog"), { headers });
    return readApiResponse<DeliveryCatalogItem[]>(response);
  }

  public static async saveCatalogItem(
    item: Omit<DeliveryCatalogItem, "created_at" | "updated_at">
  ): Promise<{ sync_notice: string }> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(item);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/catalog"), {
      method: "POST",
      headers,
      body: JSON.stringify(item),
    });
    return readApiResponse<{ sync_notice: string }>(response);
  }

  public static async deleteCatalogItem(itemId: string): Promise<void> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, `/delivery/catalog/${encodeURIComponent(itemId)}`),
      { method: "DELETE", headers }
    );
    if (response.status === 204) return;
    await readApiResponse(response);
  }

  public static async getPublicMenuSettings(): Promise<PublicMenuSettings> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/menu"), { headers });
    return readApiResponse<PublicMenuSettings>(response);
  }

  public static async savePublicMenuSettings(settings: PublicMenuSettings): Promise<void> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(settings);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/menu"), {
      method: "PUT",
      headers,
      body: JSON.stringify(settings),
    });
    await readApiResponse(response);
  }

  public static async uploadPublicMenuImage(dataUrl: string): Promise<string> {
    const session = this.requireSession();
    const payload = { data_url: dataUrl };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/menu/media"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const result = await readApiResponse<{ media_id: string }>(response);
    return result.media_id;
  }

  public static async getPublicMenu(slug: string): Promise<{
    title: string;
    description: string;
    accent_color: string;
    logo_url: string | null;
    items: DeliveryCatalogItem[];
    agent_name?: string;
  }> {
    const response = await fetch(apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}`));
    return readApiResponse(response);
  }

  public static async submitPublicMenuOrder(
    slug: string,
    payload: {
      customer_name: string;
      customer_phone: string;
      notes: string;
      distance_km: number;
      items: Array<{ id: string; quantity: number }>;
    }
  ): Promise<{ status: string; order_id: string; message: string }> {
    const response = await fetch(apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}/orders`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return readApiResponse(response);
  }

  /** Persiste credenciais e metadados para uma futura integração com a plataforma. */
  public static async configurePlatform(config: PlatformConfigPayload): Promise<unknown> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest(config);
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, `/delivery/platforms/${config.platform}/configure`), {
      method: "POST",
      headers,
      body: JSON.stringify(config),
    });

    return readApiResponse(resp);
  }

  /** Solicita sincronização; sem adaptador, a API retorna ADAPTER_NOT_CONFIGURED. */
  public static async syncCatalog(platform: string): Promise<IfoodCatalogPublishResult> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, `/delivery/platforms/${platform}/sync-catalog`), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<IfoodCatalogPublishResult>(resp);
  }

  public static async authenticateIfoodCentralized(): Promise<{ status: string; message: string }> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/authorization/centralized"), {
      method: "POST",
      headers,
    });
    return readApiResponse<{ status: string; message: string }>(resp);
  }

  public static async startIfoodAuthorization(): Promise<IfoodAuthorizationRequest> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/authorization/start"), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<IfoodAuthorizationRequest>(response);
  }

  public static async completeIfoodAuthorization(authorizationCode: string): Promise<void> {
    const session = this.requireSession();
    const payload = { authorization_code: authorizationCode.trim() };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/authorization/complete"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    await readApiResponse(response);
  }

  public static async listIfoodMerchants(): Promise<IfoodMerchant[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/merchants"), { headers });
    return readApiResponse<IfoodMerchant[]>(response);
  }

  public static async selectIfoodMerchant(merchantId: string): Promise<void> {
    const session = this.requireSession();
    const payload = { merchant_id: merchantId };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/merchant"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    await readApiResponse(response);
  }

  public static async testIfoodConnection(): Promise<IfoodConnectionTest> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/test"), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<IfoodConnectionTest>(response);
  }

  public static async testUberEatsConnection(): Promise<UberEatsConnectionTest> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/uber-eats/test"), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<UberEatsConnectionTest>(response);
  }

  public static async startUberEatsAuthorization(
    redirectUri: string
  ): Promise<UberEatsAuthorizationStart> {
    const session = this.requireSession();
    const payload = { redirect_uri: redirectUri };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/uber-eats/authorization/start"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return readApiResponse<UberEatsAuthorizationStart>(response);
  }

  public static async completeUberEatsAuthorization(
    authorizationCode: string,
    state: string
  ): Promise<UberEatsAuthorizedStore[]> {
    const session = this.requireSession();
    const payload = { authorization_code: authorizationCode, state };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/uber-eats/authorization/complete"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return readApiResponse<UberEatsAuthorizedStore[]>(response);
  }

  public static async listUberEatsAuthorizedStores(): Promise<UberEatsAuthorizedStore[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/uber-eats/authorization/stores"), {
      headers,
    });
    return readApiResponse<UberEatsAuthorizedStore[]>(response);
  }

  public static async selectUberEatsAuthorizedStore(storeId: string): Promise<void> {
    const session = this.requireSession();
    const payload = { store_id: storeId };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/uber-eats/authorization/store"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    await readApiResponse(response);
  }

  public static async listIfoodCategories(): Promise<IfoodCategory[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/categories"), {
      headers,
    });
    return readApiResponse<IfoodCategory[]>(response);
  }

  public static async importIfoodCatalog(): Promise<IfoodCatalogImportResult> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/ifood/import-catalog"), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<IfoodCatalogImportResult>(response);
  }

  public static async listOrders(): Promise<DeliveryOrder[]> {
    const session = this.requireSession();
    if (!navigator.onLine) {
      const cached = await OfflineStore.loadOrders<DeliveryOrder>(session.tenantId, session.hmacSigningSecret);
      if (!cached) throw new Error("Nenhum snapshot de pedidos foi salvo neste dispositivo para uso offline.");
      return cached.orders;
    }
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/orders"), { headers });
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
        customer_phone: typeof record.details.customer_phone === "string"
          ? record.details.customer_phone
          : undefined,
        notes: typeof record.details.notes === "string" ? record.details.notes : undefined,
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
        customer_phone: order.customer_phone,
        notes: order.notes,
        total_amount: order.total_amount,
        items: order.items,
      },
    };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/orders"), {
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
      ? tenantApiUrl(session.primaryEndpoint, `/delivery/checklist/${encodeURIComponent(platform)}`)
      : apiUrl(`/api/tenant/delivery/checklist/${encodeURIComponent(platform)}`);
    const resp = await fetch(url);
    return readApiResponse<DeliveryChecklist>(resp);
  }

  public static async publishToAllPlatforms(): Promise<PublishAllResult> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/platforms/publish-all"), {
      method: "POST",
      headers,
    });
    return readApiResponse<PublishAllResult>(resp);
  }

  public static async getOwnDeliverySettings(): Promise<OwnDeliverySettings> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/delivery/own-delivery/configuration"),
      { headers }
    );
    return readApiResponse<OwnDeliverySettings>(response);
  }

  public static async saveOwnDeliverySettings(settings: OwnDeliverySettings): Promise<OwnDeliverySettings> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(settings);
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/delivery/own-delivery/configuration"),
      {
        method: "PUT",
        headers,
        body: JSON.stringify(settings),
      }
    );
    return readApiResponse<OwnDeliverySettings>(response);
  }

  public static async getMarketTrends(segment = "alimentacao"): Promise<MarketTrend[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(null);
    const resp = await fetch(
      tenantApiUrl(session.primaryEndpoint, `/delivery/market/trends?segment=${encodeURIComponent(segment)}`),
      { method: "GET", headers }
    );
    return readApiResponse<MarketTrend[]>(resp);
  }

  public static async getPublicDeliveryOptions(
    slug: string,
    distanceKm = 3.5,
    orderTotal = 0
  ): Promise<DeliveryCalculationResult> {
    const resp = await fetch(
      apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}/delivery-options?distanceKm=${distanceKm}&orderTotal=${orderTotal}`)
    );
    return readApiResponse<DeliveryCalculationResult>(resp);
  }

  public static async chatWithPublicMenuAgent(
    slug: string,
    message: string,
    distanceKm = 3.5,
    cart: Array<{ item_id: string; quantity: number }> = [],
    history: Array<{ role: "user" | "assistant"; content: string }> = [],
    latestOrderId?: string
  ): Promise<{ agent_name: string; answer: string; catalog_hits: number; powered_by_ai?: boolean }> {
    const resp = await fetch(apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}/agent-chat`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        distance_km: distanceKm,
        cart,
        history: history.slice(-12),
        latest_order_id: latestOrderId,
      }),
    });
    return readApiResponse<{ agent_name: string; answer: string; catalog_hits: number; powered_by_ai?: boolean }>(resp);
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
