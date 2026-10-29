/**
 * DeliveryMockService.ts
 *
 * Dados sintéticos para demonstração da interface.
 * Eles não representam contas, lojas, pedidos ou sandboxes reais de parceiros.
 *
 * Ativado quando:
 *  - VITE_DEMO_MODE=true no .env do frontend, OU
 *  - não há sessão tenant ativa (modo apresentação)
 */

import type {
  ConfiguredDeliveryPlatform,
  DeliveryOrder,
  MarketTrend,
  DeliveryCatalogItem,
  DeliveryChecklist,
} from "./DeliveryPlatformManager";

// ─── Plataformas configuradas (estado de demonstração) ───────────────────────

export const MOCK_PLATFORMS: ConfiguredDeliveryPlatform[] = [
  {
    platform: "IFOOD",
    merchant_id: "",
    status: "DEMO_SIMULATED",
    logistics_mode: "plataforma",
    n8n_order_agent_id: "agt_demo_ifood",
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
  {
    platform: "RAPPI",
    merchant_id: "",
    status: "DEMO_SIMULATED",
    logistics_mode: "propria",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
  {
    platform: "UBER_EATS",
    merchant_id: "",
    status: "DEMO_SIMULATED",
    logistics_mode: "plataforma",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
  {
    platform: "99FOOD",
    merchant_id: "",
    status: "DEMO_SIMULATED",
    logistics_mode: "propria",
    n8n_order_agent_id: null,
    catalog_synced: false,
    catalog_imported: false,
    credentials_secured: false,
  },
  {
    platform: "KEETA",
    merchant_id: "",
    status: "DEMO_SIMULATED",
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
    system_automation_status: "O Grid implementa OAuth e catálogo iFood, mas está configurado para endpoints de produção; sandbox não está configurado.",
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
    system_automation_status: "Adaptador Rappi não implementado. Confirme com a equipe de parceiros se há sandbox disponível para sua integração.",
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
    system_automation_status: "Adaptador de sandbox valida OAuth, consulta loja de teste e publica cardápio com horários configurados. Pedidos, webhooks e produção não estão habilitados; acesso depende de aprovação e escopos Uber.",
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
    system_automation_status: "A Open Platform documenta contas de desenvolvimento e testes, mas o acesso restrito requer autorização. Adaptador não implementado.",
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
    system_automation_status: "Portal de desenvolvedor e sandbox não confirmados para o Brasil. Adaptador não implementado; consulte a Keeta.",
  },
];

// ─── Estado de acesso aos ambientes de desenvolvimento ────────────────────────

export interface PlatformAccessInfo {
  platform: string;
  name: string;
  color: string;
  portalUrl: string;
  docsUrl: string;
  accessStatus: string;
  projectStatus: string;
  nextSteps: string[];
}

export const PLATFORM_ACCESS_INFO: PlatformAccessInfo[] = [
  {
    platform: "IFOOD",
    name: "iFood Developer",
    color: "#ea1d2c",
    portalUrl: "https://developer.ifood.com.br",
    docsUrl: "https://developer.ifood.com.br/en-US/docs",
    accessStatus: "Portal de desenvolvedor e documentação oficial disponíveis. O acesso às APIs depende da aplicação, permissões e autorização da loja.",
    projectStatus: "O Grid implementa OAuth e catálogo iFood, mas os endpoints estão fixos no ambiente de produção. Sandbox não está configurado neste projeto.",
    nextSteps: [
      "Confirmar no portal do iFood as credenciais e a loja autorizada para testes.",
      "Configurar os endpoints oficiais de teste antes de usar credenciais de sandbox.",
      "Validar permissões e homologação antes de publicar qualquer catálogo.",
    ],
  },
  {
    platform: "RAPPI",
    name: "Rappi Partners",
    color: "#f97316",
    portalUrl: "https://restaurantes.rappi.com.br",
    docsUrl: "https://developer.rappi.com",
    accessStatus: "Não foi possível confirmar publicamente um fluxo de cadastro aberto para sandbox. Confirme o acesso com a equipe de parceiros Rappi.",
    projectStatus: "O projeto ainda não implementa um adaptador Rappi. Configurar credenciais na tela não habilita chamadas reais.",
    nextSteps: [
      "Solicitar à Rappi o acesso de integração, documentação vigente e ambiente de teste.",
      "Obter credenciais e uma loja de teste autorizada.",
      "Implementar e validar o adaptador antes de sincronizar catálogo ou pedidos.",
    ],
  },
  {
    platform: "UBER_EATS",
    name: "Uber Eats Marketplace API",
    color: "#10b981",
    portalUrl: "https://developer.uber.com/docs/eats",
    docsUrl: "https://developer.uber.com/docs/eats/introduction",
    accessStatus: "A documentação oficial descreve aplicação de teste e sandbox. Acesso pode exigir aprovação escrita, NDA, licença de API e aprovação de parceiro.",
    projectStatus: "O projeto ainda não implementa um adaptador Uber Eats.",
    nextSteps: [
      "Criar a aplicação de teste conforme a documentação oficial.",
      "Solicitar aprovação e permissões necessárias à Uber Eats.",
      "Obter loja de teste e implementar o adaptador antes de integrar.",
    ],
  },
  {
    platform: "99FOOD",
    name: "99 Open Platform",
    color: "#eab308",
    portalUrl: "https://open.99app.com",
    docsUrl: "https://open.99app.com/docs",
    accessStatus: "A documentação Open Platform informa que existem contas de desenvolvimento e ferramentas para testar aplicações. O próprio portal diz que áreas restritas exigem autorização prévia.",
    projectStatus: "O projeto ainda não implementa um adaptador 99Food.",
    nextSteps: [
      "Solicitar à 99Food autorização para acessar as áreas restritas do portal.",
      "Confirmar disponibilidade de ambiente, credenciais e loja de teste para sua integração.",
      "Implementar e validar o adaptador usando a documentação autorizada.",
    ],
  },
  {
    platform: "KEETA",
    name: "Keeta",
    color: "#8b5cf6",
    portalUrl: "https://www.keeta.com/merchant",
    docsUrl: "https://www.keeta.com/merchant",
    accessStatus: "Não foi possível confirmar publicamente um portal de desenvolvedor ou sandbox para o Brasil.",
    projectStatus: "O projeto ainda não implementa um adaptador Keeta.",
    nextSteps: [
      "Solicitar ao contato comercial/merchant da Keeta a documentação de integração vigente.",
      "Confirmar se há ambiente de teste, credenciais e loja de homologação no Brasil.",
      "Implementar o adaptador somente após receber especificações oficiais.",
    ],
  },
];

// ─── Utilitários ──────────────────────────────────────────────────────────────

/** Verifica se o app deve usar dados de demonstração. */
export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === "true";
}

/** Retorna informações verificadas de acesso e estado da integração. */
export function getPlatformAccessInfo(platform: string): PlatformAccessInfo | undefined {
  return PLATFORM_ACCESS_INFO.find((s) => s.platform === platform);
}
