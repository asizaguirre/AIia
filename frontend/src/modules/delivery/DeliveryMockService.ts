/**
 * DeliveryMockService.ts
 *
 * Dados simulados para demonstração e testes de integração.
 * Cada plataforma parceira disponibiliza um ambiente sandbox/developer
 * com endpoints públicos — este service replica a estrutura real desses ambientes.
 *
 * Ativado quando:
 *  - VITE_DEMO_MODE=true no .env do frontend, OU
 *  - não há sessão tenant ativa (modo apresentação)
 */

import type {
  ConfiguredDeliveryPlatform,
  DeliveryOrder,
  MarketTrend,
  DeliveryCalculationResult,
  DeliveryCatalogItem,
  DeliveryChecklist,
} from "./DeliveryPlatformManager";

// ─── Plataformas configuradas (estado de demonstração) ───────────────────────

export const MOCK_PLATFORMS: ConfiguredDeliveryPlatform[] = [
  {
    platform: "IFOOD",
    merchant_id: "demo-ifood-sandbox-1234",
    status: "CONNECTED",
    logistics_mode: "plataforma",
    n8n_order_agent_id: "agt_demo_ifood",
    catalog_synced: true,
    catalog_imported: true,
    credentials_secured: true,
  },
  {
    platform: "RAPPI",
    merchant_id: "demo-rappi-dev-5678",
    status: "CONNECTED",
    logistics_mode: "propria",
    n8n_order_agent_id: null,
    catalog_synced: true,
    catalog_imported: false,
    credentials_secured: true,
  },
  {
    platform: "UBER_EATS",
    merchant_id: "demo-ubereats-direct-9012",
    status: "PENDING_AUTH",
    logistics_mode: "plataforma",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: true,
  },
  {
    platform: "99FOOD",
    merchant_id: "",
    status: "NOT_CONFIGURED",
    logistics_mode: "propria",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
  {
    platform: "KEETA",
    merchant_id: "",
    status: "NOT_CONFIGURED",
    logistics_mode: "propria",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
];

// ─── Pedidos de demonstração ─────────────────────────────────────────────────

export const MOCK_ORDERS: DeliveryOrder[] = [
  {
    order_id: "demo-ord-001",
    platform: "IFOOD",
    customer_name: "Ana Paula Ferreira",
    customer_phone: "(11) 99876-5432",
    notes: "Sem cebola na pizza, por favor",
    total_amount: 89.80,
    status: "RECEIVED",
    items: [
      { name: "Pizza Margherita GG", quantity: 1, price: 54.90 },
      { name: "Coca-Cola 2L", quantity: 2, price: 12.00 },
      { name: "Pão de Alho (6un)", quantity: 1, price: 10.90 },
    ],
    created_at: Date.now() - 2 * 60_000,
  },
  {
    order_id: "demo-ord-002",
    platform: "RAPPI",
    customer_name: "Carlos Eduardo Mendes",
    customer_phone: "(21) 98765-4321",
    notes: "",
    total_amount: 67.50,
    status: "CONFIRMED",
    items: [
      { name: "X-Burguer Artesanal 200g", quantity: 2, price: 24.90 },
      { name: "Fritas Rústicas Grande", quantity: 1, price: 11.90 },
      { name: "Suco de Laranja 500ml", quantity: 1, price: 9.80 },
    ],
    created_at: Date.now() - 7 * 60_000,
  },
  {
    order_id: "demo-ord-003",
    platform: "UBER_EATS",
    customer_name: "Fernanda Costa Lima",
    customer_phone: "(31) 97654-3210",
    notes: "Ap. 45 — interfone com defeito, ligar no celular",
    total_amount: 74.70,
    status: "PREPARING",
    items: [
      { name: "Combo Frango Grelhado + Salada", quantity: 1, price: 38.90 },
      { name: "Suco Natural 500ml", quantity: 2, price: 10.90 },
      { name: "Água com Gás 350ml", quantity: 1, price: 4.00 },
    ],
    created_at: Date.now() - 14 * 60_000,
  },
  {
    order_id: "demo-ord-004",
    platform: "IFOOD",
    customer_name: "Roberto Lima Santos",
    customer_phone: "(41) 96543-2109",
    notes: "Portaria bloco B",
    total_amount: 48.80,
    status: "READY",
    items: [
      { name: "Temaki Salmão Philadelphia (2un)", quantity: 2, price: 22.90 },
      { name: "Missoshiru", quantity: 1, price: 3.00 },
    ],
    created_at: Date.now() - 25 * 60_000,
  },
  {
    order_id: "demo-ord-005",
    platform: "RAPPI",
    customer_name: "Júlia Souza Oliveira",
    customer_phone: "(51) 95432-1098",
    notes: "",
    total_amount: 112.40,
    status: "DISPATCHED",
    items: [
      { name: "Marmita Fitness Frango e Legumes", quantity: 3, price: 32.90 },
      { name: "Whey Shake Morango 500ml", quantity: 2, price: 8.85 },
    ],
    created_at: Date.now() - 38 * 60_000,
  },
  {
    order_id: "demo-ord-006",
    platform: "IFOOD",
    customer_name: "Marcos Vinicius Alves",
    customer_phone: "(61) 94321-0987",
    notes: "",
    total_amount: 52.70,
    status: "DELIVERED",
    items: [
      { name: "Açaí 500ml Premium com Granola", quantity: 2, price: 22.90 },
      { name: "Bolo de Cenoura c/ Cobertura", quantity: 1, price: 6.90 },
    ],
    created_at: Date.now() - 60 * 60_000,
  },
  {
    order_id: "demo-ord-007",
    platform: "UBER_EATS",
    customer_name: "Patricia Nunes",
    customer_phone: "(85) 93210-9876",
    notes: "Sem molho",
    total_amount: 35.90,
    status: "CANCELLED",
    items: [
      { name: "Wrap de Frango Defumado", quantity: 1, price: 28.90 },
      { name: "Refrigerante Lata", quantity: 1, price: 7.00 },
    ],
    created_at: Date.now() - 90 * 60_000,
  },
];

// ─── Catálogo de demonstração ─────────────────────────────────────────────────

export const MOCK_CATALOG: DeliveryCatalogItem[] = [
  { id: "cat-001", name: "Pizza Margherita GG", description: "Molho de tomate artesanal, mussarela de búfala, manjericão fresco", category: "Pizzas", price: 54.90, available: true, image_url: "" },
  { id: "cat-002", name: "X-Burguer Artesanal 200g", description: "Blend bovino, queijo prato, alface, tomate, molho especial", category: "Lanches", price: 24.90, available: true, image_url: "" },
  { id: "cat-003", name: "Fritas Rústicas Grande", description: "Batata palito com casca, temperada com alecrim e alho", category: "Acompanhamentos", price: 11.90, available: true, image_url: "" },
  { id: "cat-004", name: "Açaí 500ml Premium", description: "Açaí da Amazônia com granola, banana e mel", category: "Sobremesas", price: 22.90, available: true, image_url: "" },
  { id: "cat-005", name: "Combo Frango Grelhado + Salada", description: "Filé de frango temperado, salada verde e arroz integral", category: "Pratos", price: 38.90, available: true, image_url: "" },
  { id: "cat-006", name: "Temaki Salmão Philadelphia", description: "Salmão fresco, cream cheese, pepino, gergelim", category: "Japonês", price: 22.90, available: true, image_url: "" },
  { id: "cat-007", name: "Suco Natural 500ml", description: "Laranja, limão ou acerola — espremido na hora", category: "Bebidas", price: 10.90, available: true, image_url: "" },
  { id: "cat-008", name: "Coca-Cola 2L", description: "Garrafa PET gelada", category: "Bebidas", price: 12.00, available: true, image_url: "" },
];

// ─── Tendências de mercado ────────────────────────────────────────────────────

export const MOCK_TRENDS: MarketTrend[] = [
  { platform: "IFOOD",     product_category: "Saudável",    keyword: "bowl proteico vegano",     search_volume_score: 94, trending_growth_pct: 38, recommended_action: "Adicionar opções de bowl plant-based ao cardápio com proteína vegetal" },
  { platform: "RAPPI",     product_category: "Lanches",     keyword: "smash burger artesanal",   search_volume_score: 91, trending_growth_pct: 52, recommended_action: "Criar linha de smash burgers com blend de carnes especiais" },
  { platform: "UBER_EATS", product_category: "Bebidas",     keyword: "kombucha artesanal",       search_volume_score: 71, trending_growth_pct: 29, recommended_action: "Incluir fermentados e bebidas funcionais no menu" },
  { platform: "IFOOD",     product_category: "Sobremesas",  keyword: "brigadeiro gourmet",       search_volume_score: 85, trending_growth_pct: 18, recommended_action: "Bundle de sobremesas artesanais com delivery aquecido" },
  { platform: "KEETA",     product_category: "Asiático",    keyword: "temaki frito crispy",      search_volume_score: 67, trending_growth_pct: 44, recommended_action: "Ampliar variedades de temaki frito e combo famílias" },
  { platform: "99FOOD",    product_category: "Bebidas Frias", keyword: "milk shake premium",     search_volume_score: 78, trending_growth_pct: 33, recommended_action: "Criar linha de milk shakes artesanais em embalagem diferenciada" },
];

// ─── Cotação de entregadores ──────────────────────────────────────────────────

export const MOCK_CARRIERS: DeliveryCalculationResult = {
  distance_km: 3.5,
  items_total: 50.0,
  lowest_delivery_fee: 6.90,
  total_with_delivery: 56.90,
  recommended_carrier: "Motoboy Próprio",
  recommended_carrier_key: "propria",
  all_options: [
    { carrierKey: "propria",          carrierName: "Motoboy Próprio",          deliveryFee: 6.90,  estimatedMinutes: 22, hireUrl: "https://www.ifood.com.br/restaurantes",                              isRecommendedCheapest: true  },
    { carrierKey: "ifood_entregadores", carrierName: "iFood Entregadores",     deliveryFee: 8.50,  estimatedMinutes: 30, hireUrl: "https://entregadores.ifood.com.br",                                 isRecommendedCheapest: false },
    { carrierKey: "rappi_turbo",       carrierName: "Rappi Turbo",             deliveryFee: 9.20,  estimatedMinutes: 25, hireUrl: "https://restaurantes.rappi.com.br",                                 isRecommendedCheapest: false },
    { carrierKey: "loggi",             carrierName: "Loggi Expresso",          deliveryFee: 11.50, estimatedMinutes: 35, hireUrl: "https://www.loggi.com",                                              isRecommendedCheapest: false },
    { carrierKey: "lalamove",          carrierName: "Lalamove Moto",           deliveryFee: 12.90, estimatedMinutes: 20, hireUrl: "https://www.lalamove.com/pt-br",                                    isRecommendedCheapest: false },
    { carrierKey: "zap_delivery",      carrierName: "Zap Delivery",            deliveryFee: 7.50,  estimatedMinutes: 28, hireUrl: "https://www.zapdelivery.com.br",                                    isRecommendedCheapest: false },
  ],
};

// ─── Checklists de parceiros ──────────────────────────────────────────────────

export const MOCK_CHECKLISTS: DeliveryChecklist[] = [
  {
    platform: "IFOOD",
    platform_name: "iFood",
    partner_portal_url: "https://portal.ifood.com.br",
    api_docs_url: "https://developer.ifood.com.br",
    cnae_required: "5611-2/01, 5611-2/03, 5612-1/00",
    logistics_options: ["Entrega pela plataforma iFood", "Entrega própria", "Logística híbrida"],
    required_documents: [
      "CNPJ ativo com CNAE compatível", "Alvará de funcionamento", "Contrato social",
      "Dados bancários PJ", "Fotos do estabelecimento", "Cardápio com preços",
    ],
    system_automation_status: "API v3 disponível — sandbox gratuito com Merchant ID de teste",
  },
  {
    platform: "RAPPI",
    platform_name: "Rappi",
    partner_portal_url: "https://restaurantes.rappi.com.br",
    api_docs_url: "https://developer.rappi.com",
    cnae_required: "5611-2/01, 4721-1/02",
    logistics_options: ["Rappiboy (entregadores Rappi)", "Frota própria"],
    required_documents: [
      "CNPJ ativo", "Alvará sanitário", "RG/CPF do responsável", "Dados bancários PJ",
    ],
    system_automation_status: "API disponível com ambiente dev — credenciais via portal parceiro",
  },
  {
    platform: "UBER_EATS",
    platform_name: "Uber Eats / Direct",
    partner_portal_url: "https://merchants.ubereats.com",
    api_docs_url: "https://developer.uber.com/docs/eats",
    cnae_required: "5611-2/01, 5612-1/00",
    logistics_options: ["Uber Delivery (frota Uber)", "Entrega própria via Uber Direct"],
    required_documents: [
      "CNPJ ativo", "Licença sanitária", "Comprovante de endereço comercial", "Conta bancária PJ",
    ],
    system_automation_status: "OAuth 2.0 com sandbox — token de 30 dias para testes",
  },
  {
    platform: "99FOOD",
    platform_name: "99Food",
    partner_portal_url: "https://food.99app.com/pt-BR/store",
    api_docs_url: "https://open.99app.com",
    cnae_required: "5611-2/01",
    logistics_options: ["99Moto (entregadores 99)", "Entrega própria"],
    required_documents: [
      "CNPJ com CNAE alimentação", "Alvará de funcionamento", "Nota fiscal mais recente",
    ],
    system_automation_status: "API em expansão — contactar equipe comercial para sandbox",
  },
  {
    platform: "KEETA",
    platform_name: "Keeta",
    partner_portal_url: "https://www.keeta.com/merchant",
    api_docs_url: "https://developer.keeta.com",
    cnae_required: "5611-2/01, 5611-2/03",
    logistics_options: ["Entregadores Keeta", "Logística própria"],
    required_documents: [
      "CNPJ ativo", "Certificado de registro sanitário", "Contrato social",
    ],
    system_automation_status: "API disponível para mercado brasileiro — sandbox via portal dev",
  },
];

// ─── Detalhes dos sandboxes oficiais por parceiro ─────────────────────────────

export interface SandboxInfo {
  platform: string;
  name: string;
  color: string;
  sandboxUrl: string;
  docsUrl: string;
  credentialsGuide: string;
  testMerchantId: string;
  testClientId: string;
  features: string[];
  limitations: string[];
}

export const SANDBOX_INFO: SandboxInfo[] = [
  {
    platform: "IFOOD",
    name: "iFood Developer Sandbox",
    color: "#ea1d2c",
    sandboxUrl: "https://developer.ifood.com.br",
    docsUrl: "https://developer.ifood.com.br/docs",
    credentialsGuide: "Crie um app em developer.ifood.com.br → 'Meus Apps' → copie Client ID e Client Secret do ambiente Sandbox",
    testMerchantId: "demo-ifood-sandbox-1234",
    testClientId: "sandbox-client-id-ifood",
    features: [
      "Criação de pedidos de teste via API",
      "Webhook de notificação em tempo real",
      "Catálogo de produtos completo (CRUD)",
      "Simulação de status de entrega",
      "Relatórios de vendas (dados mock)",
    ],
    limitations: [
      "Pedidos não chegam a entregadores reais",
      "Pagamentos não processados",
      "Limite de 50 req/min no sandbox",
    ],
  },
  {
    platform: "RAPPI",
    name: "Rappi Developer Portal",
    color: "#f97316",
    sandboxUrl: "https://developer.rappi.com",
    docsUrl: "https://dev-portal.rappi.com/docs",
    credentialsGuide: "Acesse developer.rappi.com → 'Create App' → selecione 'Restaurant Partner' → copie Client ID e API Key",
    testMerchantId: "demo-rappi-dev-5678",
    testClientId: "rappi-sandbox-client-dev",
    features: [
      "Gestão de cardápio via API",
      "Simulação de pedidos Rappi",
      "Controle de disponibilidade de itens",
      "Notificações de pedido (webhook)",
    ],
    limitations: [
      "Entregadores Rappiboy não são acionados",
      "Ambiente separado de produção",
    ],
  },
  {
    platform: "UBER_EATS",
    name: "Uber Eats Developer Sandbox",
    color: "#10b981",
    sandboxUrl: "https://developer.uber.com/docs/eats",
    docsUrl: "https://developer.uber.com/docs/eats/introduction",
    credentialsGuide: "Acesse developer.uber.com → 'My Apps' → 'Create App' → selecione scopes eats.store.* → copie Client ID e Secret",
    testMerchantId: "demo-ubereats-direct-9012",
    testClientId: "ubereats-sandbox-client",
    features: [
      "OAuth 2.0 com token de 30 dias",
      "Gerenciamento de loja (horários, pausas)",
      "Cardápio via Uber Eats Menu API",
      "Uber Direct para entrega própria",
    ],
    limitations: [
      "Token expira em 30 dias (renovável)",
      "Uber Direct limitado em sandbox",
    ],
  },
  {
    platform: "99FOOD",
    name: "99 Open Platform",
    color: "#eab308",
    sandboxUrl: "https://open.99app.com",
    docsUrl: "https://open.99app.com/docs",
    credentialsGuide: "Contate a equipe comercial 99Food pelo portal open.99app.com para acesso ao ambiente de desenvolvimento",
    testMerchantId: "",
    testClientId: "",
    features: [
      "API de cardápio e disponibilidade",
      "Webhook de pedidos",
      "Gestão de promoções",
    ],
    limitations: [
      "Sandbox disponível mediante cadastro comercial",
      "API em expansão no Brasil",
    ],
  },
  {
    platform: "KEETA",
    name: "Keeta Developer Platform",
    color: "#8b5cf6",
    sandboxUrl: "https://developer.keeta.com",
    docsUrl: "https://developer.keeta.com/docs",
    credentialsGuide: "Acesse developer.keeta.com → 'Partner Portal' → registre sua empresa → receba App Key e Secret por e-mail",
    testMerchantId: "",
    testClientId: "",
    features: [
      "Gestão completa de cardápio",
      "Pedidos em tempo real",
      "Rastreamento de entregadores",
      "Integração com sistemas de caixa",
    ],
    limitations: [
      "Sandbox disponível para parceiros homologados",
      "Documentação em português limitada",
    ],
  },
];

// ─── Utilitários ──────────────────────────────────────────────────────────────

/** Verifica se o app deve usar dados de demonstração. */
export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === "true";
}

/** Retorna informações de sandbox para uma plataforma. */
export function getSandboxInfo(platform: string): SandboxInfo | undefined {
  return SANDBOX_INFO.find((s) => s.platform === platform);
}
