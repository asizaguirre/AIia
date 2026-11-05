/**
 * DeliveryPlatformManager.ts — API uniforme para configuração e operações de delivery.
 *
 * Configuração, autenticação, cotação, pedidos e histórico usam contratos comuns;
 * diferenças de protocolo ficam encapsuladas nos adapters do backend.
 */

import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { apiUrl, readApiResponse, tenantApiUrl } from "../../core/net/ApiClient";
import { OfflineStore } from "../../core/offline/OfflineStore";
import type { BusinessSegmentId, BusinessSegmentProfile } from "./BusinessSegments";

export type DeliveryPlatform = string;

export interface DeliveryChecklist {
  platform: string;
  platform_name: string;
  partner_portal_url?: string;
  api_docs_url?: string;
  cnae_required: string;
  logistics_options: string[];
  required_documents: string[];
  system_automation_status: string;
  step_by_step_guide?: string[];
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
  health_status?: string;
  integration_environment?: string;
  last_health_check_at?: string | null;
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
  // Segmento & Inteligência para Agentes (AIia & AIex)
  business_segment?: string;
  business_segment_other?: string;
  specialties?: string;
  key_ingredients?: string;
  target_audience?: string;
  target_ticket?: string;
  target_margin?: string;
  business_tone?: string;
  market_focus?: string;

  // Hierarchical: Matrix vs Branch
  is_matriz?: boolean;
  matriz_tenant_id?: string;  // For branches: reference to parent Matrix
  branch_name?: string;       // For branches: unique name
  branch_slug?: string;       // For branches: URL-friendly identifier

  // Delivery Partner Configuration per Location
  delivery_partner_config?: DeliveryPartnerConfig[];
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

export interface DeliveryOrder {
  order_id: string;
  platform: string;
  customer_name: string;
  customer_phone?: string;
  notes?: string;
  total_amount: number | null;
  delivery_fee?: number | null;
  delivery_type?: "propria" | "plataforma" | string;
  prep_time_minutes?: number | null;
  courier_name?: string | null;
  store_notes?: string | null;
  confirmed_at?: number | null;
  estimated_delivery_at?: number | null;
  delivered_at?: number | null;
  archived_at?: number | null;
  status: "RECEIVED" | "CONFIRMED" | "PREPARING" | "READY" | "DISPATCHED" | "DELIVERED" | "CANCELLED";
  items: Array<{ name: string; quantity: number; price: number }>;
  created_at: number;
  updated_at?: number;
  fulfilled_by_tenant_id?: string;
  fulfilled_by_role?: BusinessRole;
}

export interface DeliveryBranch {
  branch_id: string;
  name: string;
  slug: string;
  title: string;
  description: string;
  pickup_address: string;
  pickup_neighborhood: string;
  pickup_city: string;
  pickup_state: string;
  pickup_cep: string;
  pickup_notes: string;
  is_active: boolean;
  branch_admin_email?: string;
  branch_admin_password?: string;
  manager_name?: string;
  google_auth_enabled?: boolean;
  // Segmento & Inteligência da Filial
  inherit_matriz_segment?: boolean;
  business_segment?: string;
  business_segment_other?: string;
  specialties?: string;
  key_ingredients?: string;
  target_audience?: string;
  target_ticket?: string;
  target_margin?: string;
  business_tone?: string;
  market_focus?: string;
}

// ============ NEW HIERARCHICAL TYPES ============

export type BusinessRole = "matriz" | "filial";

export interface BusinessLocation {
  tenant_id: string;
  business_name: string;
  role: BusinessRole;
  parent_tenant_id?: string;  // For filial: references matriz
  children_tenant_ids?: string[];  // For matriz: references filiais

  // Address for delivery routing
  pickup_address: {
    cep: string;
    logradouro: string;
    numero: string;
    complemento?: string;
    bairro: string;
    cidade: string;
    estado: string;
    latitude?: number;
    longitude?: number;
    notes?: string;  // e.g., "Portaria bloco B", "Interfone 45"
  };

  // Business Segment (can inherit from matriz or have own)
  business_segment?: BusinessSegmentId;
  inherit_segment_from_matriz?: boolean;
  segment_overrides?: Partial<BusinessSegmentProfile>;  // Filial-specific adjustments

  // Delivery Configuration
  delivery_radius_km: number;
  delivery_base_fee: number;
  delivery_fee_per_km: number;
  min_order_value: number;
  free_delivery_above?: number;
  opening_time?: string;
  closing_time?: string;
  is_active: boolean;

  // Delivery Partner Configurations (per location)
  delivery_partners: DeliveryPartnerConfig[];

  // Contact
  phone?: string;
  email?: string;
  manager_name?: string;

  // Activation
  activation_pin?: string;
  ifood_merchant_id?: string;
  uber_store_id?: string;
  rappi_store_id?: string;
  nine_nine_food_store_id?: string;
  keeta_store_id?: string;

  created_at: number;
  updated_at: number;
}

// Delivery Partner Configuration with Multi-Location Support
export interface DeliveryPartnerConfig {
  platform: DeliveryPlatform;
  // Platform-specific merchant IDs (can differ per location)
  merchant_id: string;
  store_id?: string;  // Some platforms use store_id distinct from merchant_id

  // Logistics mode per location
  logistics_mode: "propria" | "plataforma" | "hibrida";

  // Platform credentials (encrypted in backend)
  credentials?: {
    client_id?: string;
    client_secret?: string;
    access_token?: string;
    refresh_token?: string;
    webhook_secret?: string;
    certificate_path?: string;
    certificate_password?: string;
  };

  // Service availability per location
  service_availability?: Array<{
    day_of_week: number;  // 0-6 (Sun-Sat)
    time_periods: Array<{ start_time: string; end_time: string }>;
    timezone: string;
  }>;

  // Delivery zones per location (polygon or radius)
  delivery_zones?: Array<{
    name: string;
    type: "radius" | "polygon";
    center?: { lat: number; lng: number };
    radius_km?: number;
    polygon?: Array<{ lat: number; lng: number }>;
    min_order_value?: number;
    delivery_fee?: number;
    estimated_time_min?: number;
  }>;

  // Order routing rules
  routing_rules?: {
    auto_accept: boolean;
    max_prep_time_min: number;
    auto_dispatch: boolean;
    fallback_logistics: "propria" | "plataforma";
  };

  // Status
  status: "pending" | "active" | "inactive" | "error" | "demo";
  health_status?: "healthy" | "degraded" | "down";
  last_health_check_at?: number;
  error_message?: string;

  // Sync status
  catalog_synced: boolean;
  catalog_imported: boolean;
  last_sync_at?: number;
  last_order_sync_at?: number;
}

// Order Item Editing Types
export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  notes?: string;
  customizations?: Array<{
    name: string;
    value: string;
    price_adjustment: number;
  }>;
  removals?: string[];
  status: "pending" | "confirmed" | "preparing" | "ready";
}

export type DeliveryOrderStatus =
  | "RECEIVED"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED";

// Order Editing Actions
export interface OrderEditAction {
  type: "add_item" | "remove_item" | "update_item" | "update_quantity" | "add_note" | "remove_customization" | "add_customization";
  item_id?: string;
  item?: OrderItem;
  quantity?: number;
  notes?: string;
  customization?: { name: string; value: string; price_adjustment: number };
  reason?: string;  // Required for audit trail
}

// Delivery Partner Onboarding Requirements (which platforms support multi-location)
export interface DeliveryPartnerCapabilities {
  platform: DeliveryPlatform;
  platform_name: string;
  supports_multiple_locations: boolean;
  supports_different_addresses_per_location: boolean;
  merchant_id_per_location: boolean;  // true = each location needs own merchant_id
  store_id_per_location: boolean;     // true = each location needs own store_id
  shared_credentials: boolean;        // true = same credentials work for all locations
  required_fields_per_location: string[];
  onboarding_guide_url?: string;
  api_docs_url?: string;
  partner_portal_url?: string;
}

// Known capabilities for major Brazilian delivery platforms
export const DELIVERY_PARTNER_CAPABILITIES: Record<DeliveryPlatform, DeliveryPartnerCapabilities> = {
  IFOOD: {
    platform: "IFOOD",
    platform_name: "iFood",
    supports_multiple_locations: true,
    supports_different_addresses_per_location: true,
    merchant_id_per_location: true,      // Each store = unique merchant_id
    store_id_per_location: true,
    shared_credentials: false,           // Each store needs own OAuth
    required_fields_per_location: [
      "merchant_id", "store_id", "client_id", "client_secret",
      "cep", "logradouro", "numero", "bairro", "cidade", "estado"
    ],
    onboarding_guide_url: "https://developer.ifood.com.br/docs/guides/onboarding",
    api_docs_url: "https://developer.ifood.com.br/docs",
    partner_portal_url: "https://portal.ifood.com.br",
  },
  RAPPI: {
    platform: "RAPPI",
    platform_name: "Rappi",
    supports_multiple_locations: true,
    supports_different_addresses_per_location: true,
    merchant_id_per_location: true,
    store_id_per_location: true,
    shared_credentials: false,
    required_fields_per_location: [
      "store_id", "api_key", "webhook_secret",
      "cep", "logradouro", "numero", "bairro", "cidade", "estado"
    ],
    onboarding_guide_url: "https://developer.rappi.com/docs/onboarding",
    api_docs_url: "https://developer.rappi.com",
    partner_portal_url: "https://restaurantes.rappi.com.br",
  },
  UBER_EATS: {
    platform: "UBER_EATS",
    platform_name: "Uber Eats",
    supports_multiple_locations: true,
    supports_different_addresses_per_location: true,
    merchant_id_per_location: false,    // One merchant_id, multiple store_ids
    store_id_per_location: true,
    shared_credentials: true,           // Same OAuth for all stores under merchant
    required_fields_per_location: [
      "merchant_id", "store_id", "bearer_token",
      "cep", "logradouro", "numero", "bairro", "cidade", "estado"
    ],
    onboarding_guide_url: "https://developer.uber.com/docs/eats/guides/getting-started",
    api_docs_url: "https://developer.uber.com/docs/eats",
    partner_portal_url: "https://merchants.ubereats.com",
  },
  "99FOOD": {
    platform: "99FOOD",
    platform_name: "99Food",
    supports_multiple_locations: true,
    supports_different_addresses_per_location: true,
    merchant_id_per_location: true,
    store_id_per_location: false,
    shared_credentials: false,
    required_fields_per_location: [
      "merchant_id", "access_token",
      "cep", "logradouro", "numero", "bairro", "cidade", "estado"
    ],
    onboarding_guide_url: "https://open.99app.com/docs/onboarding",
    api_docs_url: "https://open.99app.com/docs",
    partner_portal_url: "https://food.99app.com/pt-BR/store",
  },
  KEETA: {
    platform: "KEETA",
    platform_name: "Keeta",
    supports_multiple_locations: true,
    supports_different_addresses_per_location: true,
    merchant_id_per_location: true,
    store_id_per_location: true,
    shared_credentials: false,
    required_fields_per_location: [
      "merchant_id", "store_id", "api_key", "webhook_secret",
      "cep", "logradouro", "numero", "bairro", "cidade", "estado"
    ],
    onboarding_guide_url: "https://developer.keeta.com/onboarding",
    api_docs_url: "https://developer.keeta.com",
    partner_portal_url: "https://www.keeta.com/merchant",
  },
};

export interface DeliveryQuote {
  platform: string;
  delivery_fee: number | null;
  currency: string;
  estimated_minutes: number | null;
  quote_status: "QUOTED" | "UNAVAILABLE" | "ERROR";
  integration_status: "ONLINE" | "OFFLINE" | "SANDBOX" | "AUTH_ERROR" | "PENDING_APPROVAL" | "NOT_IMPLEMENTED";
  message: string;
  quoted_at?: string | null;
}

export interface PlatformAuthorizationStart {
  status: string;
  authorization_url?: string;
  state?: string;
  message?: string;
}

export interface DeliveryHistoryFilters {
  from?: string;
  to?: string;
  platform?: string;
  status?: string;
  delivery_type?: string;
  archived?: boolean;
  page?: number;
  size?: number;
}

export interface DeliveryHistorySummary {
  total_orders: number;
  platforms: Array<{
    platform: string;
    order_count: number;
    cancelled_count: number;
    average_ticket: number | null;
    delivery_fee_total: number | null;
  }>;
  delivery_modes: Array<{
    delivery_type: string;
    order_count: number;
    delivery_fee_total: number | null;
  }>;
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
  branch_id?: string | null;
  target_platforms?: string[];
  created_at?: number;
  updated_at?: number;
}

export interface CategoryLocationConfig {
  category: string;
  pickup_address: string;
  pickup_neighborhood: string;
  pickup_city: string;
  pickup_state: string;
  pickup_cep: string;
  pickup_notes: string;
  custom_public_slug?: string | null;
  page_title?: string | null;
  page_description?: string | null;
  is_active: boolean;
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
  lowest_delivery_fee: number | null;
  total_with_delivery: number | null;
  recommended_carrier: string;
  recommended_carrier_key: string;
  all_options: CarrierOption[];
  delivery_options?: PublicDeliveryOption[];
}

export interface PublicDeliveryOption {
  providerKey: string;
  providerName: string;
  deliveryFee: number | null;
  estimatedMinutes: number | null;
  quoteStatus: "QUOTED" | "PENDING";
  logisticsMode: "propria" | "plataforma";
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

  public static async listBranches(): Promise<DeliveryBranch[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/branches"), { headers });
    return readApiResponse<DeliveryBranch[]>(response);
  }

  public static async saveBranch(
    branch: Omit<DeliveryBranch, "branch_id">
  ): Promise<DeliveryBranch> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(branch);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/branches"), {
      method: "POST",
      headers,
      body: JSON.stringify(branch),
    });
    return readApiResponse<DeliveryBranch>(response);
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

  public static async listCategoryConfigs(): Promise<CategoryLocationConfig[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/categories/configs"), { headers });
    return readApiResponse<CategoryLocationConfig[]>(response);
  }

  public static async saveCategoryConfig(config: CategoryLocationConfig): Promise<{ status: string; message: string }> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(config);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/categories/configs"), {
      method: "POST",
      headers,
      body: JSON.stringify(config),
    });
    return readApiResponse<{ status: string; message: string }>(response);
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
    pickup_location?: {
      address: string;
      neighborhood: string;
      city: string;
      state: string;
      cep: string;
      notes: string;
    };
    category_pickups?: Array<{
      category: string;
      address: string;
      neighborhood: string;
      city: string;
      state: string;
      cep: string;
      notes: string;
    }>;
    agent_name?: string;
  }> {
    const response = await fetch(apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}`));
    return readApiResponse<{
      title: string;
      description: string;
      accent_color: string;
      logo_url: string | null;
      items: DeliveryCatalogItem[];
      agent_name?: string;
    }>(response);
  }

  public static async submitPublicMenuOrder(
    slug: string,
    payload: {
      customer_name: string;
      customer_phone: string;
      notes: string;
      distance_km: number;
      delivery_provider: string;
      items: Array<{ id: string; quantity: number }>;
    }
  ): Promise<{ status: string; order_id: string; message: string }> {
    const response = await fetch(apiUrl(`/api/public/delivery-menu/${encodeURIComponent(slug)}/orders`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return readApiResponse<{ status: string; order_id: string; message: string }>(response);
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

  /** Solicita sincronização usando o adapter da integração selecionada. */
  public static async syncCatalog(platform: string): Promise<Record<string, unknown>> {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa.");

    const headers = await RequestSigner.signRequest({});
    const resp = await fetch(tenantApiUrl(session.primaryEndpoint, `/delivery/platforms/${platform}/sync-catalog`), {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    return readApiResponse<Record<string, unknown>>(resp);
  }

  public static async listOrders(filters: DeliveryHistoryFilters = {}): Promise<DeliveryOrder[]> {
    const session = this.requireSession();
    const params = new URLSearchParams();
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.platform) params.set("platform", filters.platform);
    if (filters.status) params.set("status", filters.status === "CONFIRMED" ? "ACCEPTED" : filters.status);
    if (filters.delivery_type) params.set("delivery_type", filters.delivery_type);
    if (filters.page !== undefined) params.set("page", String(filters.page));
    if (filters.size !== undefined) params.set("size", String(filters.size));
    if (filters.archived !== undefined) params.set("archived", String(filters.archived));

    if (!navigator.onLine) {
      const cached = await OfflineStore.loadOrders<DeliveryOrder>(session.tenantId, session.hmacSigningSecret);
      if (!cached) throw new Error("Nenhum snapshot de pedidos foi salvo neste dispositivo para uso offline.");
      return this.filterOrders(cached.orders, filters);
    }
    const headers = await RequestSigner.signRequest({});
    const query = params.toString();
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/orders${query ? `?${query}` : ""}`
    ), { headers });
    const records = await readApiResponse<Array<{
      platform: string;
      platform_order_id: string;
      status: string;
      details: Record<string, unknown>;
      created_at: number;
      delivery_fee?: number | null;
      total_amount?: number | null;
      customer_name?: string | null;
      logistics_mode?: string | null;
      confirmed_at?: number | null;
      estimated_delivery_at?: number | null;
      delivered_at?: number | null;
      archived_at?: number | null;
      prep_time_minutes?: number | null;
      courier_name?: string | null;
      notes?: string | null;
    }>>(response);
    const orders = records.map((record) => {
      const status = record.status === "ACCEPTED" ? "CONFIRMED" : record.status;
      if (!["RECEIVED", "CONFIRMED", "PREPARING", "READY", "DISPATCHED", "DELIVERED", "CANCELLED"].includes(status)) {
        throw new Error(`Status de pedido não suportado: ${record.status}`);
      }
      return {
        order_id: record.platform_order_id,
        platform: record.platform,
        customer_name: record.customer_name || String(record.details.customer_name || "Cliente"),
        customer_phone: typeof record.details.customer_phone === "string"
          ? record.details.customer_phone
          : undefined,
        notes: typeof record.details.notes === "string" ? record.details.notes : undefined,
        store_notes: typeof record.details.store_notes === "string"
          ? record.details.store_notes
          : undefined,
        total_amount: record.total_amount ?? this.optionalNumber(record.details.total_amount) ?? null,
        delivery_fee: record.delivery_fee ?? this.optionalNumber(record.details.delivery_fee),
        delivery_type: record.logistics_mode || this.optionalString(record.details.delivery_type),
        prep_time_minutes: record.prep_time_minutes ?? this.optionalNumber(record.details.prep_time_minutes),
        courier_name: record.courier_name || this.optionalString(record.details.courier_name),
        confirmed_at: record.confirmed_at ?? this.optionalTimestamp(record.details.confirmed_at),
        estimated_delivery_at: record.estimated_delivery_at
          ?? this.optionalTimestamp(record.details.estimated_delivery_at),
        delivered_at: record.delivered_at ?? this.optionalTimestamp(record.details.delivered_at),
        archived_at: record.archived_at ?? this.optionalTimestamp(record.details.archived_at),
        status: status as DeliveryOrder["status"],
        items: this.parseOrderItems(record.details.items),
        created_at: this.optionalTimestamp(record.created_at) ?? Date.now(),
      };
    });
    await OfflineStore.saveOrders(session.tenantId, session.hmacSigningSecret, orders);
    return orders;
  }

  public static async listDeliveryQuotes(): Promise<DeliveryQuote[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/delivery/platforms/quotes"), { headers });
    return readApiResponse<DeliveryQuote[]>(response);
  }

  public static async startPlatformAuthorization(
    platform: string,
    redirectUri: string
  ): Promise<PlatformAuthorizationStart> {
    const session = this.requireSession();
    const payload = { redirect_uri: redirectUri };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/platforms/${encodeURIComponent(platform)}/authorize`
    ), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    return readApiResponse<PlatformAuthorizationStart>(response);
  }

  public static async completePlatformAuthorization(
    platform: string,
    authorizationCode: string,
    state: string
  ): Promise<void> {
    const session = this.requireSession();
    const payload = { authorization_code: authorizationCode, state };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/platforms/${encodeURIComponent(platform)}/authorize/complete`
    ), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    await readApiResponse(response);
  }

  public static async checkPlatformHealth(platform: string): Promise<void> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/platforms/${encodeURIComponent(platform)}/health`
    ), { method: "POST", headers, body: JSON.stringify({}) });
    await readApiResponse(response);
  }

  public static async getDeliveryQuoteHistory(
    filters: Pick<DeliveryHistoryFilters, "from" | "to" | "platform"> = {}
  ): Promise<Array<{
    platform: string;
    platform_order_id: string | null;
    delivery_fee: number;
    currency: string;
    estimated_minutes: number | null;
    source: string;
    recorded_at: string;
  }>> {
    const session = this.requireSession();
    const params = new URLSearchParams();
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.platform) params.set("platform", filters.platform);
    const query = params.toString();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/quotes/history${query ? `?${query}` : ""}`
    ), { headers });
    return readApiResponse<Array<{
      platform: string;
      platform_order_id: string | null;
      delivery_fee: number;
      currency: string;
      estimated_minutes: number | null;
      source: string;
      recorded_at: string;
    }>>(response);
  }

  public static async getOrderHistorySummary(
    filters: Omit<DeliveryHistoryFilters, "page" | "size" | "archived"> = {}
  ): Promise<DeliveryHistorySummary> {
    const session = this.requireSession();
    const params = new URLSearchParams();
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.platform) params.set("platform", filters.platform);
    if (filters.status) params.set("status", filters.status === "CONFIRMED" ? "ACCEPTED" : filters.status);
    if (filters.delivery_type) params.set("delivery_type", filters.delivery_type);
    const query = params.toString();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(
      session.primaryEndpoint,
      `/delivery/orders/history/summary${query ? `?${query}` : ""}`
    ), { headers });
    return readApiResponse<DeliveryHistorySummary>(response);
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
        delivery_fee: order.delivery_fee,
        delivery_type: order.delivery_type,
        prep_time_minutes: order.prep_time_minutes,
        courier_name: order.courier_name,
        store_notes: order.store_notes,
        confirmed_at: order.confirmed_at ? new Date(order.confirmed_at).toISOString() : undefined,
        estimated_delivery_at: order.estimated_delivery_at
          ? new Date(order.estimated_delivery_at).toISOString()
          : undefined,
        delivered_at: order.delivered_at ? new Date(order.delivered_at).toISOString() : undefined,
        archived_at: order.archived_at ? new Date(order.archived_at).toISOString() : null,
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

  private static filterOrders(
    orders: DeliveryOrder[],
    filters: DeliveryHistoryFilters
  ): DeliveryOrder[] {
    const from = filters.from ? Date.parse(filters.from) : Number.NEGATIVE_INFINITY;
    const to = filters.to ? Date.parse(filters.to) : Number.POSITIVE_INFINITY;
    const matched = orders.filter((order) => {
      return order.created_at >= from
        && order.created_at < to
        && (!filters.platform || order.platform === filters.platform)
        && (!filters.status || order.status === filters.status)
        && (!filters.delivery_type || order.delivery_type === filters.delivery_type)
        && (filters.archived === undefined || Boolean(order.archived_at) === filters.archived);
    });
    const size = filters.size ?? matched.length;
    const offset = (filters.page ?? 0) * size;
    return matched.slice(offset, offset + size);
  }

  private static optionalString(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value : undefined;
  }

  private static optionalNumber(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
      return Number(value);
    }
    return undefined;
  }

  private static optionalTimestamp(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "string") return undefined;
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : undefined;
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
