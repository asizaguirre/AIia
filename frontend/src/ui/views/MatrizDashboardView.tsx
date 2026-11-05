import React, { useEffect, useState } from "react";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import {
  PublicAssistantBehaviorDraft,
  PublicAssistantBehaviorManager,
} from "../../modules/agents/PublicAssistantBehaviorManager";
import { TenantAgent, TenantAgentsManager } from "../../modules/agents/TenantAgentsManager";
import { DeliveryPlatformManager, DeliveryCatalogItem } from "../../modules/delivery/DeliveryPlatformManager";
import { isDemoMode } from "../../modules/delivery/DeliveryMockService";
import { AppStore } from "../../core/state/AppStore";
import {
  BUSINESS_SEGMENTS,
  BusinessSegmentId,
  detectBusinessSegment,
} from "../../modules/delivery/BusinessSegments";

export interface BranchData {
  branch_id: string;
  name: string;
  slug: string;
  title: string;
  description: string;
  cnpj?: string;
  phone?: string;
  email?: string;
  manager_name?: string;
  pickup_address: string;
  pickup_neighborhood: string;
  pickup_city: string;
  pickup_state: string;
  pickup_cep: string;
  pickup_notes?: string;
  delivery_radius_km: number;
  delivery_base_fee: number;
  delivery_fee_per_km: number;
  min_order_value: number;
  free_delivery_above?: number;
  opening_time?: string;
  closing_time?: string;
  is_active: boolean;
  activation_pin?: string;
  ifood_merchant_id?: string;
  uber_store_id?: string;
  inherit_matriz_segment?: boolean;
  business_segment?: string;
  specialties?: string;
}

export interface RawMaterialItem {
  id: string;
  name: string;
  category: string;
  unit: "KG" | "L" | "UN" | "CX" | "PC";
  unit_cost: number;
  current_stock: number;
  min_stock: number;
  supplier_name: string;
}

const INITIAL_MATERIALS: RawMaterialItem[] = [
  { id: "mat-1", name: "Blend Bovino Angus 180g", category: "Carnes", unit: "UN", unit_cost: 7.50, current_stock: 140, min_stock: 40, supplier_name: "Frigorífico Prime" },
  { id: "mat-2", name: "Pão Brioche Selado", category: "Panificação", unit: "UN", unit_cost: 1.80, current_stock: 180, min_stock: 50, supplier_name: "Panificadora Gourmet" },
  { id: "mat-3", name: "Queijo Cheddar Inglês Fatiado", category: "Laticínios", unit: "KG", unit_cost: 42.00, current_stock: 12.5, min_stock: 5.0, supplier_name: "Laticínios da Serra" },
  { id: "mat-4", name: "Bacon Artesanal Defumado", category: "Carnes", unit: "KG", unit_cost: 38.00, current_stock: 8.0, min_stock: 4.0, supplier_name: "Defumados Nobres" },
  { id: "mat-5", name: "Molho Especial AlEx", category: "Molhos", unit: "L", unit_cost: 14.00, current_stock: 15.0, min_stock: 6.0, supplier_name: "Produção Própria" },
  { id: "mat-6", name: "Batata Pré-Frita Belga", category: "Acompanhamentos", unit: "KG", unit_cost: 16.50, current_stock: 45.0, min_stock: 20.0, supplier_name: "Distribuidora Congelados" },
];

const INITIAL_BRANCHES: BranchData[] = [
  {
    branch_id: "branch-central-01",
    name: "Filial Central - Jardins",
    slug: "jardins-central",
    title: "AlEx Grid Burger - Jardins",
    description: "Unidade modelo com atendimento expresso e delivery 24h.",
    cnpj: "42.123.456/0001-90",
    phone: "(11) 98765-4321",
    email: "jardins@alexgrid.com",
    manager_name: "Carlos Ferreira",
    pickup_address: "Alameda Santos, 1420",
    pickup_neighborhood: "Cerqueira César",
    pickup_city: "São Paulo",
    pickup_state: "SP",
    pickup_cep: "01418-100",
    pickup_notes: "Retirada no balcão 2 ao lado da cozinha",
    delivery_radius_km: 7.0,
    delivery_base_fee: 6.50,
    delivery_fee_per_km: 1.50,
    min_order_value: 30.00,
    free_delivery_above: 90.00,
    opening_time: "11:00",
    closing_time: "23:30",
    is_active: true,
    activation_pin: "847291",
    ifood_merchant_id: "8b06b9b1-5e29-4a47-a859-99ff01234567",
    uber_store_id: "ub-store-001-jardins",
  },
  {
    branch_id: "branch-vila-02",
    name: "Filial Zona Sul - Moema",
    slug: "moema-express",
    title: "AlEx Grid Burger - Moema",
    description: "Especializada em entregas rápidas na região de Moema e Vila Nova Conceição.",
    cnpj: "42.123.456/0002-71",
    phone: "(11) 97654-3210",
    email: "moema@alexgrid.com",
    manager_name: "Mariana Souza",
    pickup_address: "Av. Moema, 630",
    pickup_neighborhood: "Moema",
    pickup_city: "São Paulo",
    pickup_state: "SP",
    pickup_cep: "04077-020",
    pickup_notes: "Acesso de motoboys pela lateral",
    delivery_radius_km: 6.0,
    delivery_base_fee: 5.50,
    delivery_fee_per_km: 1.80,
    min_order_value: 25.00,
    free_delivery_above: 80.00,
    opening_time: "11:30",
    closing_time: "23:00",
    is_active: true,
    activation_pin: "639145",
    ifood_merchant_id: "4c18a2d3-9f12-4c81-b210-88ee76543210",
    uber_store_id: "ub-store-002-moema",
  },
];

interface MatrizDashboardViewProps {
  systemRole?: string;
}

type MatrizTab = "branches" | "profile" | "stock" | "agents" | "recommendations" | "assistant-draft";

export const MatrizDashboardView: React.FC<MatrizDashboardViewProps> = ({ systemRole }) => {
  const sessionRole = systemRole ?? BackConfManager.getActiveSession()?.systemRole;
  const [activeTab, setActiveTab] = useState<MatrizTab>("branches");

  // Cadastro Empresarial da Matriz & Segmento do Negócio
  const [companyProfile, setCompanyProfile] = useState({
    business_name: "Forneria & Pizzaria Matriz",
    cnpj: "42.123.456/0001-90",
    razao_social: "Forneria & Pizzaria Matriz LTDA",
    nome_fantasia: "Forneria Artesanal Matriz",
    cnae: "5611-2/01",
    cep: "01310-100",
    logradouro: "Avenida Paulista",
    numero: "1000",
    bairro: "Bela Vista",
    cidade: "São Paulo",
    estado: "SP",
    phone: "(11) 3254-9000",
    responsavel_nome: "Alam Izaguirre",
    responsavel_cpf: "123.456.789-00",
    raio_km: 8.5,
    // Segmento & Inteligência dos Agentes
    business_segment: "pizzaria" as BusinessSegmentId,
    specialties: BUSINESS_SEGMENTS.pizzaria.defaultSpecialties,
    key_ingredients: BUSINESS_SEGMENTS.pizzaria.defaultKeyIngredients,
    target_ticket: BUSINESS_SEGMENTS.pizzaria.defaultTargetTicket,
    target_margin: BUSINESS_SEGMENTS.pizzaria.defaultTargetMargin,
    business_tone: BUSINESS_SEGMENTS.pizzaria.defaultBusinessTone,
    market_focus: BUSINESS_SEGMENTS.pizzaria.defaultMarketFocus,
  });

  const [savingCompanyProfile, setSavingCompanyProfile] = useState(false);

  const handleSegmentChange = (newSegment: BusinessSegmentId) => {
    const profile = BUSINESS_SEGMENTS[newSegment] || BUSINESS_SEGMENTS.pizzaria;
    setCompanyProfile((prev) => ({
      ...prev,
      business_segment: newSegment,
      specialties: profile.defaultSpecialties,
      key_ingredients: profile.defaultKeyIngredients,
      target_ticket: profile.defaultTargetTicket,
      target_margin: profile.defaultTargetMargin,
      business_tone: profile.defaultBusinessTone,
      market_focus: profile.defaultMarketFocus,
    }));
  };

  const handleSaveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCompanyProfile(true);
    try {
      if (!isDemoMode()) {
        await DeliveryPlatformManager.saveOnboarding({
          cnpj: companyProfile.cnpj,
          cnae: companyProfile.cnae,
          razao_social: companyProfile.razao_social,
          nome_fantasia: companyProfile.nome_fantasia,
          vertical: "alimentacao",
          banco_codigo: "260",
          banco_agencia: "0001",
          banco_conta: "1234567-8",
          pix: companyProfile.cnpj,
          cep: companyProfile.cep,
          logradouro: companyProfile.logradouro,
          numero: companyProfile.numero,
          bairro: companyProfile.bairro,
          cidade: companyProfile.cidade,
          estado: companyProfile.estado,
          responsavel_nome: companyProfile.responsavel_nome,
          responsavel_cpf: companyProfile.responsavel_cpf,
          raio_km: companyProfile.raio_km,
        });
      }
      setNotice("Cadastro Empresarial e Treinamento dos Agentes IA salvos com sucesso!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar cadastro empresarial.");
    } finally {
      setSavingCompanyProfile(false);
    }
  };

  // Filiais
  const [branches, setBranches] = useState<BranchData[]>(INITIAL_BRANCHES);
  const [showNewBranchModal, setShowNewBranchModal] = useState(false);
  const [newBranch, setNewBranch] = useState<Partial<BranchData>>({
    name: "",
    slug: "",
    title: "",
    description: "",
    cnpj: "",
    phone: "",
    email: "",
    manager_name: "",
    pickup_address: "",
    pickup_neighborhood: "",
    pickup_city: "São Paulo",
    pickup_state: "SP",
    pickup_cep: "",
    delivery_radius_km: 5.0,
    delivery_base_fee: 5.00,
    delivery_fee_per_km: 1.50,
    min_order_value: 25.00,
    free_delivery_above: 75.00,
    opening_time: "11:00",
    closing_time: "23:00",
    is_active: true,
  });

  // Estoque & Insumos da Loja Principal
  const [materials, setMaterials] = useState<RawMaterialItem[]>(INITIAL_MATERIALS);
  const [catalogItems, setCatalogItems] = useState<DeliveryCatalogItem[]>([]);
  const [showNewMaterialModal, setShowNewMaterialModal] = useState(false);
  const [newMaterial, setNewMaterial] = useState<Partial<RawMaterialItem>>({
    name: "",
    category: "Geral",
    unit: "KG",
    unit_cost: 10.0,
    current_stock: 50.0,
    min_stock: 15.0,
    supplier_name: "",
  });

  // Agentes Independentes (Matriz x Filiais)
  const [selectedAgentScope, setSelectedAgentScope] = useState<"matriz" | string>("matriz");
  const [agentChatMessages, setAgentChatMessages] = useState<Array<{ sender: "user" | "agent"; text: string; time: string }>>([
    {
      sender: "agent",
      text: "Olá, Diretor(a) da Matriz! Sou o AlEx Growth & Matriz. Analisei os pedidos das filiais e compras coletivas. Recomendo negociar o Blend Angus com o fornecedor Prime esta semana com 12% de desconto no pedido conjunto das 2 filiais.",
      time: "Agora",
    },
  ]);
  const [agentInputText, setAgentInputText] = useState("");
  const [agentIsThinking, setAgentIsThinking] = useState(false);

  // Assistente Público e Comportamento
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [draft, setDraft] = useState<PublicAssistantBehaviorDraft>({
    agent_id: "",
    personality: "Cordial, acolhedor e especialista no cardápio da rede.",
    policies: "Recomenda itens da promoção e confirma se o cliente deseja acompanhamento e bebida.",
    knowledge_base: "Ingredientes frescos, sem conservantes, pão brioche artesanal selado na manteiga.",
  });
  const [published, setPublished] = useState(false);
  const [question, setQuestion] = useState("");
  const [testAnswer, setTestAnswer] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      TenantAgentsManager.listMyAgents(),
      PublicAssistantBehaviorManager.get(),
      DeliveryPlatformManager.listCatalog(),
    ]).then(([availableAgents, behavior, catalog]) => {
      if (!active) return;
      setAgents(availableAgents);
      setCatalogItems(catalog);
      setDraft({
        agent_id: behavior.agent_id || availableAgents[0]?.agent_id || "",
        personality: behavior.personality,
        policies: behavior.policies,
        knowledge_base: behavior.knowledge_base,
      });
      setPublished(behavior.published);
    }).catch(() => {
      // Mock fallback gracefully
    });
    return () => { active = false; };
  }, []);

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranch.name || !newBranch.slug) {
      setError("Nome da filial e slug são obrigatórios.");
      return;
    }
    const generatedPin = Math.floor(100000 + Math.random() * 900000).toString();
    const created: BranchData = {
      branch_id: `branch-${Date.now()}`,
      name: newBranch.name,
      slug: newBranch.slug.toLowerCase().replace(/\s+/g, "-"),
      title: newBranch.title || newBranch.name,
      description: newBranch.description || "Nova filial credenciada da rede AlEx Grid.",
      cnpj: newBranch.cnpj || "42.123.456/0003-55",
      phone: newBranch.phone || "(11) 99999-8888",
      email: newBranch.email || `${newBranch.slug}@alexgrid.com`,
      manager_name: newBranch.manager_name || "Gerente Designado",
      pickup_address: newBranch.pickup_address || "Av. Principal, 100",
      pickup_neighborhood: newBranch.pickup_neighborhood || "Centro",
      pickup_city: newBranch.pickup_city || "São Paulo",
      pickup_state: newBranch.pickup_state || "SP",
      pickup_cep: newBranch.pickup_cep || "01001-000",
      pickup_notes: newBranch.pickup_notes || "Balcão de atendimento",
      delivery_radius_km: Number(newBranch.delivery_radius_km) || 5.0,
      delivery_base_fee: Number(newBranch.delivery_base_fee) || 5.0,
      delivery_fee_per_km: Number(newBranch.delivery_fee_per_km) || 1.5,
      min_order_value: Number(newBranch.min_order_value) || 20.0,
      free_delivery_above: newBranch.free_delivery_above ? Number(newBranch.free_delivery_above) : undefined,
      opening_time: newBranch.opening_time || "11:00",
      closing_time: newBranch.closing_time || "23:00",
      is_active: true,
      activation_pin: generatedPin,
    };

    setBranches([...branches, created]);
    setShowNewBranchModal(false);
    setNotice(`Filial "${created.name}" cadastrada com sucesso! PIN de Ativação Gerado: ${generatedPin}`);
  };

  const handleCreateMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMaterial.name) return;
    const created: RawMaterialItem = {
      id: `mat-${Date.now()}`,
      name: newMaterial.name,
      category: newMaterial.category || "Geral",
      unit: (newMaterial.unit as RawMaterialItem["unit"]) || "KG",
      unit_cost: Number(newMaterial.unit_cost) || 10.0,
      current_stock: Number(newMaterial.current_stock) || 50.0,
      min_stock: Number(newMaterial.min_stock) || 10.0,
      supplier_name: newMaterial.supplier_name || "Fornecedor Parceiro",
    };
    setMaterials([...materials, created]);
    setShowNewMaterialModal(false);
    setNotice(`Insumo "${created.name}" cadastrado no estoque central.`);
  };

  const handleSendAgentMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentInputText.trim() || agentIsThinking) return;

    const userMsg = agentInputText.trim();
    setAgentChatMessages((prev) => [
      ...prev,
      { sender: "user", text: userMsg, time: "Agora" },
    ]);
    setAgentInputText("");
    setAgentIsThinking(true);

    setTimeout(() => {
      let reply = "";
      if (selectedAgentScope === "matriz") {
        reply = `[AlEx Matriz AI]: Analisei a solicitação "${userMsg}". Recomendo alinhar o estoque central da Matriz com a demanda projetada para o fim de semana (+35% no Burger Clássico). Podemos automatizar o rateio dos custos de iFood entre a Filial Jardins (58%) e Moema (42%).`;
      } else {
        const branchObj = branches.find((b) => b.branch_id === selectedAgentScope);
        reply = `[Agente Local - ${branchObj?.name || "Filial"}]: Na nossa região, os pedidos de almoço concentram 64% da demanda. Sugiro manter 25 unidades de Blend Angus preparadas para o pico das 12h às 14h e aplicar frete grátis para entregas a até 2 km.`;
      }

      setAgentChatMessages((prev) => [
        ...prev,
        { sender: "agent", text: reply, time: "Agora" },
      ]);
      setAgentIsThinking(false);
    }, 800);
  };

  const handleExportToPublicMenu = () => {
    AppStore.setView("public_menu_editor");
  };

  return (
    <div className="min-h-screen bg-slate-900/5 pb-20">
      {/* ── HEADER DA MATRIZ ── */}
      <section className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white shadow-xl">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300">
                👑 Painel de Controle da Matriz & Rede
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl text-white">
                Gestão Corporativa de Lojas, Estoque & IA
              </h1>
              <p className="mt-1 text-sm text-slate-300 max-w-2xl">
                Administre filiais com operação independente, gerencie matéria-prima com CMV e consulte seus agentes de negócios dedicados para a Matriz e cada filial.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowNewBranchModal(true)}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-indigo-700 active:scale-95 transition"
              >
                + Cadastrar Nova Filial
              </button>
              <button
                type="button"
                onClick={handleExportToPublicMenu}
                className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-white/20 transition"
              >
                🎨 Cardápio Digital da Loja
              </button>
            </div>
          </div>

          {/* Cards de Métricas Consolidadas */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-white/10 pt-6">
            <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Filiais Ativas</span>
              <p className="text-2xl font-black text-white mt-0.5">{branches.length} Lojas</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Insumos em Estoque</span>
              <p className="text-2xl font-black text-emerald-400 mt-0.5">{materials.length} Itens</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Margem Média da Rede</span>
              <p className="text-2xl font-black text-amber-300 mt-0.5">64.5%</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Agentes de Negócio</span>
              <p className="text-2xl font-black text-indigo-300 mt-0.5">{1 + branches.length} IAs Ativas</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── NAVEGAÇÃO DE ABAS ── */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-2 overflow-x-auto py-3 no-scrollbar">
            {([
              ["branches", "🏪 Rede de Filiais & PINs", "Administração e funcionamento autônomo"],
              ["profile", "🏢 Cadastro Empresarial & Segmento", "Segmento do negócio, dados da matriz e ensino da IA"],
              ["stock", "🥩 Cardápio Principal & Estoque de Matéria-Prima", "Insumos, CMV e margens"],
              ["agents", "🤖 Agentes de Negócio (Matriz x Filiais)", "IAs independentes por loja"],
              ["recommendations", "💡 Recomendações de Produção & Preço", "O que produzir, estocar e precificar"],
              ["assistant-draft", "💬 Assistente do Atendimento Público", "Configuração do chat"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`shrink-0 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition ${
                  activeTab === id
                    ? "bg-slate-900 text-white shadow-md shadow-slate-900/20"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {error && (
          <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            ⚠️ {error}
          </div>
        )}
        {notice && (
          <div role="status" className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            ✨ {notice}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 1: REDE DE FILIAIS COM FUNCIONAMENTO INDEPENDENTE                  */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "branches" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div>
                <h2 className="text-xl font-black text-slate-900">Filiais da Rede AlEx Grid</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Cada filial opera com estoque independente, entregadores próprios, horários e credenciais com PIN exclusivo para o operador da loja.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewBranchModal(true)}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-indigo-700 transition"
              >
                + Nova Filial Independente
              </button>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              {branches.map((b) => (
                <div key={b.branch_id} className="rounded-3xl border-2 border-slate-200 bg-white p-6 shadow-sm hover:shadow-md transition">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="flex h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
                        <h3 className="text-lg font-black text-slate-900">{b.name}</h3>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{b.title} • Gerente: {b.manager_name}</p>
                    </div>

                    <div className="text-right">
                      <span className="block text-[11px] font-bold uppercase text-slate-400">PIN de Ativação</span>
                      <span className="inline-block rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-sm font-extrabold text-indigo-700 border border-indigo-200">
                        {b.activation_pin || "Gerar"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-600">
                    <div>
                      <span className="block font-bold text-slate-700">📍 Endereço da Filial:</span>
                      <p className="mt-0.5">{b.pickup_address}</p>
                      <p>{b.pickup_neighborhood}, {b.pickup_city} - {b.pickup_state}</p>
                    </div>
                    <div>
                      <span className="block font-bold text-slate-700">🛵 Logística Independente:</span>
                      <p className="mt-0.5">Raio: <span className="font-semibold text-slate-800">{b.delivery_radius_km} km</span></p>
                      <p>Taxa Base: <span className="font-semibold text-slate-800">R$ {b.delivery_base_fee.toFixed(2)}</span> (+ R$ {b.delivery_fee_per_km.toFixed(2)}/km)</p>
                    </div>
                    <div>
                      <span className="block font-bold text-slate-700">🕒 Horário de Funcionamento:</span>
                      <p className="mt-0.5">{b.opening_time} às {b.closing_time}</p>
                      <p>Tel: {b.phone}</p>
                    </div>
                    <div>
                      <span className="block font-bold text-slate-700">🔗 Vinculação Parceiros:</span>
                      <p className="mt-0.5 truncate text-[11px]">iFood: <span className="text-slate-800 font-mono">{b.ifood_merchant_id ? b.ifood_merchant_id.substring(0, 8) + "..." : "Não vinculado"}</span></p>
                      <p className="truncate text-[11px]">Uber: <span className="text-slate-800 font-mono">{b.uber_store_id || "Não vinculado"}</span></p>
                    </div>
                  </div>

                  {/* Link Direto para Página de Acesso da Filial */}
                  <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <span>🔐</span>
                        <span>Portal do Gerente (Cardápio & Negócio)</span>
                      </span>
                      <a
                        href={`/#/filial/${encodeURIComponent(b.slug)}/admin`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 transition"
                      >
                        Abrir Portal ↗
                      </a>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Link exclusivo para acesso à gestão de cardápio e negócios com e-mail e senha cadastrados.
                    </p>
                    <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-xl border border-slate-200">
                      <code className="text-[11px] font-bold text-indigo-700 truncate">
                        /#/filial/{b.slug}/admin
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/#/filial/${b.slug}/admin`;
                          navigator.clipboard?.writeText(url);
                          setNotice(`Link do portal da filial "${b.name}" copiado!`);
                        }}
                        className="text-[10px] font-bold text-slate-600 hover:text-indigo-600 ml-2"
                      >
                        Copiar
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3 flex items-center justify-between">
                    <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs text-slate-600">
                      slug: #{b.slug}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAgentScope(b.branch_id);
                          setActiveTab("agents");
                        }}
                        className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
                      >
                        🤖 IA Desta Filial
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA: CADASTRO EMPRESARIAL DA MATRIZ & SEGMENTO DO NEGÓCIO (ENSINO IA)  */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "profile" && (
          <form onSubmit={handleSaveCompanyProfile} className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">
                  🏢 Cadastro Corporativo & Aprendizado das IAs
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-2">
                  Cadastro Empresarial da Matriz & Segmento do Negócio
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-2xl">
                  Alimente e ensine os agentes de IA (AIia & AIex) sobre o segmento culinário, insumos nobres, precificação, dados cadastrais e compartilhamento da logística de entrega entre a Matriz e suas filiais.
                </p>
              </div>

              <button
                type="submit"
                disabled={savingCompanyProfile}
                className="shrink-0 rounded-xl bg-indigo-600 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {savingCompanyProfile ? "Salvando..." : "💾 Salvar Cadastro & Treinar IAs"}
              </button>
            </div>

            {/* ── SEÇÃO 1: SEGMENTO DO NEGÓCIO & ENSINO DOS AGENTES IA ── */}
            <div className="rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-purple-50/60 p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-start justify-between border-b border-indigo-100 pb-4">
                <div>
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <span>🍕</span> Segmento do Negócio & Aprendizado dos Agentes (AIia & AIex)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Este cadastro alimenta o cérebro da AIia (estrategista) e do AIex (arquiteto de cardápio), garantindo que eles construam o menu correto (pizza para pizzaria, burger para hamburgueria, etc.).
                  </p>
                </div>
                <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-black text-white shadow-xs">
                  Inteligência Ativa
                </span>
              </div>

              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                    Segmento Culinário do Negócio *
                  </label>
                  <select
                    value={companyProfile.business_segment}
                    onChange={(e) => handleSegmentChange(e.target.value as BusinessSegmentId)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs sm:text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none shadow-xs"
                  >
                    {Object.values(BUSINESS_SEGMENTS).map((seg) => (
                      <option key={seg.id} value={seg.id}>
                        {seg.icon} {seg.label}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1 block text-[11px] text-indigo-700 font-medium">
                    {BUSINESS_SEGMENTS[companyProfile.business_segment]?.badge}
                  </span>
                </div>

                <div className="sm:col-span-2 lg:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                    Especialidade Culinária Principal
                  </label>
                  <input
                    type="text"
                    value={companyProfile.specialties}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, specialties: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    placeholder="Ex: Pizzas napolitanas 48h, borda vulcão, massas finas..."
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                    Insumos-Chave & Matérias-Primas Nobres
                  </label>
                  <textarea
                    rows={2}
                    value={companyProfile.key_ingredients}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, key_ingredients: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                    placeholder="Insumos que diferenciam sua cozinha"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-1">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                      Ticket Médio Alvo
                    </label>
                    <input
                      type="text"
                      value={companyProfile.target_ticket}
                      onChange={(e) => setCompanyProfile({ ...companyProfile, target_ticket: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                      Margem Desejada
                    </label>
                    <input
                      type="text"
                      value={companyProfile.target_margin}
                      onChange={(e) => setCompanyProfile({ ...companyProfile, target_margin: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                    Tom de Voz e Posicionamento de Marca
                  </label>
                  <input
                    type="text"
                    value={companyProfile.business_tone}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, business_tone: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    placeholder="Ex: Artesanal, familiar, apaixonado pela gastronomia..."
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                    Foco de Mercado & Comportamento dos Clientes
                  </label>
                  <input
                    type="text"
                    value={companyProfile.market_focus}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, market_focus: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    placeholder="Ex: Pico de sexta e domingo à noite; alta conversão de combos..."
                  />
                </div>
              </div>

              {/* Box de Aprendizado dos Agentes IA */}
              <div className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-4">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-900 block">
                  🧠 Como a AIia e o AIex Aprendem com Este Cadastro:
                </span>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl border border-purple-100 bg-purple-50/70 p-3.5 space-y-1">
                    <span className="font-bold text-xs text-purple-950 flex items-center gap-1.5">
                      👩‍🍳 AIia (Estrategista)
                    </span>
                    <p className="text-[11px] text-purple-900 leading-relaxed">
                      Lê o segmento <strong>{BUSINESS_SEGMENTS[companyProfile.business_segment]?.label}</strong> e usa o ticket de {companyProfile.target_ticket} para montar as propostas culinárias e orientar a viabilidade dos insumos.
                    </p>
                  </div>

                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 space-y-1">
                    <span className="font-bold text-xs text-indigo-950 flex items-center gap-1.5">
                      🤖 AIex (Arquiteto de Cardápio)
                    </span>
                    <p className="text-[11px] text-indigo-900 leading-relaxed">
                      Sintetiza os pratos no menu digital baseados em {companyProfile.key_ingredients}, definindo adicionais com margem alvo de {companyProfile.target_margin}.
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5 space-y-1">
                    <span className="font-bold text-xs text-emerald-950 flex items-center gap-1.5">
                      📈 Estudo de Mercado do Segmento
                    </span>
                    <p className="text-[11px] text-emerald-900 leading-relaxed">
                      {BUSINESS_SEGMENTS[companyProfile.business_segment]?.marketInsights[0]?.insight || "Análise contínua de pedidos da região e precificação competitiva."}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── SEÇÃO 2: DADOS CADASTRAIS & FISCAIS DA MATRIZ ── */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <span>🏢</span> Dados Cadastrais & Fiscais da Matriz
                </h3>
                <p className="text-xs text-slate-500">
                  Informações jurídicas centralizadas para faturamento, contratos e homologação nas plataformas.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">CNPJ da Matriz *</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.cnpj}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, cnpj: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Razão Social *</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.razao_social}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, razao_social: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Nome Fantasia *</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.nome_fantasia}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, nome_fantasia: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">CNAE Principal *</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.cnae}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, cnae: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Responsável Legal</label>
                  <input
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.responsavel_nome}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, responsavel_nome: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Telefone da Matriz</label>
                  <input
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.phone}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, phone: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* ── SEÇÃO 3: ENDEREÇO DE RETIRADA DA MATRIZ & LOGÍSTICA COMPARTILHADA COM FILIAIS ── */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <span>📍</span> Endereço de Coleta da Matriz & Compartilhamento de Delivery com Filiais
                </h3>
                <p className="text-xs text-slate-500">
                  Regra essencial: ao chamar o parceiro de delivery, o endereço de coleta transmitido é rigorosamente o da unidade que solicitou.
                </p>
              </div>

              {/* Endereço Físico da Matriz */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Logradouro da Matriz</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.logradouro}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, logradouro: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Número</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.numero}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, numero: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Bairro</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.bairro}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, bairro: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">CEP</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.cep}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, cep: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Cidade</label>
                  <input
                    required
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.cidade}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, cidade: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Estado (UF)</label>
                  <input
                    required
                    maxLength={2}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900 uppercase"
                    value={companyProfile.estado}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, estado: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Raio de Saída (km)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
                    value={companyProfile.raio_km}
                    onChange={(e) => setCompanyProfile({ ...companyProfile, raio_km: Number(e.target.value) })}
                  />
                </div>
              </div>

              {/* Guia de Compatibilidade de Parceiros com Filiais em Endereços Diferentes */}
              <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-3">
                <span className="text-xs font-black uppercase text-slate-800 block">
                  🛵 Matriz de Parceiros: Suporte a Múltiplos Endereços & Retirada na Loja
                </span>
                
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <strong className="text-red-700">🔴 iFood Sob Demanda</strong>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">Multi-Store</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      <strong>Como funciona:</strong> Matriz conecta a conta Desenvolvedor. Cada filial tem seu <code className="bg-slate-100 px-1">merchant_id</code> com endereço físico próprio. O motoboy retira no endereço da filial solicitante.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <strong className="text-emerald-700">🟢 Uber Direct</strong>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">Coleta Dinâmica</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      <strong>Como funciona:</strong> Permite passar <code className="bg-slate-100 px-1">pickup_address</code>, contato e telefone da filial diretamente no payload do despacho. Altamente flexível para redes.
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <strong className="text-orange-700">🟠 Lalamove / Borzo</strong>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">Waypoints</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      <strong>Como funciona:</strong> Stop 1 da rota é definido com o endereço da filial chamadora. Entregador comparece ao balcão exato com instruções de retirada.
                    </p>
                  </div>
                </div>

                {/* Smart Dispatch Timing */}
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                  <strong>⏱️ Análise do Tempo de Chegada (Smart Dispatch Timing):</strong>
                  <p className="mt-1 text-[11px] text-amber-900 leading-relaxed">
                    O acionamento do parceiro ocorre no momento ótimo calculado entre o <em>tempo de preparo</em> (ex: forno de pizza 15-20 min) e o <em>tempo estimado de deslocamento do entregador</em> (ex: 8-10 min). O parceiro é acionado para que o motoboy chegue à loja exatamente quando o pedido entrar na etapa de retirada (status <strong>READY</strong>), evitando comida fria no balcão ou motoboy esperando na porta.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={savingCompanyProfile}
                className="rounded-xl bg-indigo-600 px-6 py-3 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {savingCompanyProfile ? "Salvando..." : "💾 Salvar Cadastro & Treinar IAs"}
              </button>
            </div>
          </form>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 2: CARDÁPIO PRINCIPAL & ESTOQUE DE MATÉRIA-PRIMA COM CMV           */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "stock" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div>
                <h2 className="text-xl font-black text-slate-900">Estoque de Matéria-Prima & Ficha Técnica (CMV)</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Cadastre os insumos e calcule automaticamente o Custo de Mercadoria Vendida (CMV) e a margem de lucro de cada prato.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewMaterialModal(true)}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-700 transition"
              >
                + Adicionar Matéria-Prima
              </button>
            </div>

            {/* Tabela de Insumos */}
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Insumos em Estoque Central da Matriz</span>
                <span className="text-xs text-slate-500">Alerta de reposição automático quando atingir o estoque mínimo</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold uppercase">
                    <tr>
                      <th className="px-4 py-3">Insumo</th>
                      <th className="px-4 py-3">Categoria</th>
                      <th className="px-4 py-3">Unidade</th>
                      <th className="px-4 py-3">Custo Unitário</th>
                      <th className="px-4 py-3">Estoque Atual</th>
                      <th className="px-4 py-3">Estoque Mínimo</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Fornecedor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {materials.map((m) => {
                      const isLow = m.current_stock <= m.min_stock;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/80 transition">
                          <td className="px-4 py-3.5 font-bold text-slate-900">{m.name}</td>
                          <td className="px-4 py-3 text-slate-600">{m.category}</td>
                          <td className="px-4 py-3 font-mono text-slate-700">{m.unit}</td>
                          <td className="px-4 py-3 font-bold text-indigo-700">R$ {m.unit_cost.toFixed(2)}</td>
                          <td className="px-4 py-3 font-extrabold text-slate-900">{m.current_stock} {m.unit}</td>
                          <td className="px-4 py-3 text-slate-500">{m.min_stock} {m.unit}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isLow ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
                            }`}>
                              {isLow ? "⚠️ Repor Urgente" : "✓ Estoque Normal"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{m.supplier_name}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Simulador de Ficha Técnica e Margem */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-base font-black text-slate-900 mb-2">Simulador de Ficha Técnica & Precificação Inteligente</h3>
              <p className="text-xs text-slate-500 mb-4">
                Exemplo: Burger Artesanal Clássico (1x Pão + 1x Blend Angus + 50g Cheddar + 30g Bacon + 40ml Molho)
              </p>

              <div className="grid gap-4 sm:grid-cols-4">
                <div className="rounded-2xl bg-slate-50 p-4 border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-500 uppercase">Custo de Insumos (CMV)</span>
                  <p className="text-xl font-black text-slate-900 mt-1">R$ 12,40</p>
                  <span className="text-[10px] text-slate-400">Matéria-prima direta</span>
                </div>
                <div className="rounded-2xl bg-indigo-50 p-4 border border-indigo-100">
                  <span className="text-[11px] font-bold text-indigo-700 uppercase">Preço Sugerido (Loja/App)</span>
                  <p className="text-xl font-black text-indigo-900 mt-1">R$ 38,90</p>
                  <span className="text-[10px] text-indigo-500">Margem Bruta de 68%</span>
                </div>
                <div className="rounded-2xl bg-amber-50 p-4 border border-amber-100">
                  <span className="text-[11px] font-bold text-amber-700 uppercase">Preço Sugerido iFood/Uber</span>
                  <p className="text-xl font-black text-amber-900 mt-1">R$ 44,90</p>
                  <span className="text-[10px] text-amber-600">Compensa taxa de 18%</span>
                </div>
                <div className="rounded-2xl bg-emerald-50 p-4 border border-emerald-100">
                  <span className="text-[11px] font-bold text-emerald-700 uppercase">Lucro Líquido Estimado</span>
                  <p className="text-xl font-black text-emerald-900 mt-1">R$ 24,42</p>
                  <span className="text-[10px] text-emerald-600">Por unidade vendida</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 3: AGENTES DE NEGÓCIO INDEPENDENTES (MATRIZ X FILIAIS)             */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "agents" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-slate-900">Agentes de Negócio Autônomos</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    A Matriz tem o seu agente de negócios focado em expansão, compras coletivas e rateio de custos. Cada filial possui seu próprio agente focado no giro de estoque local e clientes da região.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">Conversar com:</span>
                  <select
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 shadow-sm"
                    value={selectedAgentScope}
                    onChange={(e) => setSelectedAgentScope(e.target.value)}
                  >
                    <option value="matriz">👑 Agente Corporativo da Matriz</option>
                    {branches.map((b) => (
                      <option key={b.branch_id} value={b.branch_id}>
                        🏪 Agente Filial: {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Painel de Conversação com o Agente */}
            <div className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-sm flex flex-col h-[520px]">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-3 w-3 rounded-full bg-emerald-400 animate-pulse" />
                  <div>
                    <h3 className="font-extrabold text-sm">
                      {selectedAgentScope === "matriz" ? "AlEx Growth & Matriz Intelligence" : `Agente de Negócios - ${branches.find((b) => b.branch_id === selectedAgentScope)?.name || "Filial"}`}
                    </h3>
                    <p className="text-[11px] text-slate-300">
                      {selectedAgentScope === "matriz" ? "Foco: Compras em atacado, rateio de plataformas e visão macro" : "Foco: Estoque local, horários de pico e fidelização no bairro"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-mono text-slate-200">
                  Ollama local + RAG
                </span>
              </div>

              {/* Chat Log */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-slate-50">
                {agentChatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col max-w-xl ${
                      msg.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
                    }`}
                  >
                    <div
                      className={`rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                        msg.sender === "user"
                          ? "bg-indigo-600 text-white font-medium rounded-tr-none"
                          : "bg-white text-slate-800 shadow-sm border border-slate-200 rounded-tl-none font-normal"
                      }`}
                    >
                      {msg.text}
                    </div>
                    <span className="mt-1 text-[10px] text-slate-400">{msg.time}</span>
                  </div>
                ))}
                {agentIsThinking && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                    <span className="h-2 w-2 rounded-full bg-indigo-500 animate-ping" />
                    O agente está analisando as métricas e o estoque...
                  </div>
                )}
              </div>

              {/* Input */}
              <form onSubmit={handleSendAgentMessage} className="p-3 bg-white border-t border-slate-200 flex gap-2">
                <input
                  type="text"
                  placeholder={selectedAgentScope === "matriz" ? "Pergunte sobre compras coletivas, rateio ou novas filiais..." : "Pergunte sobre o estoque da filial, combos do bairro ou pico de pedidos..."}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  value={agentInputText}
                  onChange={(e) => setAgentInputText(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={agentIsThinking}
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 transition"
                >
                  Enviar
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 4: RECOMENDAÇÕES DE PRODUÇÃO, ESTOQUE E PREÇO                     */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "recommendations" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-black text-slate-900">Recomendações da IA para a Rede</h2>
              <p className="mt-1 text-sm text-slate-500">
                O agente analisa dados de consumo, estoque e tendências de mercado para recomendar o que produzir, o que estocar e como precificar.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {/* Card 1: O que Produzir */}
              <div className="rounded-3xl border-2 border-indigo-200 bg-indigo-50/40 p-6 shadow-sm">
                <span className="text-2xl">👨‍🍳</span>
                <h3 className="mt-2 text-base font-extrabold text-slate-900">O Que Produzir Hoje</h3>
                <p className="mt-1 text-xs text-slate-600">Baseado no histórico de quinta-feira e previsão do tempo:</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-indigo-100">
                    <span className="font-bold">Burger Clássico Duplo</span>
                    <span className="text-indigo-700 font-extrabold">+45 un</span>
                  </li>
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-indigo-100">
                    <span className="font-bold">Fritas Rústicas com Queijo</span>
                    <span className="text-indigo-700 font-extrabold">+30 porções</span>
                  </li>
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-indigo-100">
                    <span className="font-bold">Molho Secreto AlEx</span>
                    <span className="text-indigo-700 font-extrabold">+4 litros</span>
                  </li>
                </ul>
              </div>

              {/* Card 2: O que Estocar */}
              <div className="rounded-3xl border-2 border-amber-200 bg-amber-50/40 p-6 shadow-sm">
                <span className="text-2xl">📦</span>
                <h3 className="mt-2 text-base font-extrabold text-slate-900">O Que Repor / Estocar</h3>
                <p className="mt-1 text-xs text-slate-600">Insumos com risco de ruptura nas próximas 48 horas:</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-amber-100">
                    <span className="font-bold">Bacon Artesanal</span>
                    <span className="text-amber-800 font-extrabold">Comprar 15 kg</span>
                  </li>
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-amber-100">
                    <span className="font-bold">Queijo Cheddar Fatiado</span>
                    <span className="text-amber-800 font-extrabold">Comprar 20 kg</span>
                  </li>
                  <li className="flex items-center justify-between rounded-xl bg-white p-2.5 border border-amber-100">
                    <span className="font-bold">Embalagens Térmicas</span>
                    <span className="text-amber-800 font-extrabold">Pedir 200 un</span>
                  </li>
                </ul>
              </div>

              {/* Card 3: Como Precificar */}
              <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50/40 p-6 shadow-sm">
                <span className="text-2xl">🏷️</span>
                <h3 className="mt-2 text-base font-extrabold text-slate-900">Otimização de Preços</h3>
                <p className="mt-1 text-xs text-slate-600">Ajustes para maximizar a margem nos canais:</p>
                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  <li className="rounded-xl bg-white p-2.5 border border-emerald-100 text-xs">
                    <p className="font-bold text-slate-800">Combo Família no Menu Próprio</p>
                    <p className="text-[11px] text-emerald-700 mt-0.5">Preço ideal: R$ 89,90 (Margem de 66%)</p>
                  </li>
                  <li className="rounded-xl bg-white p-2.5 border border-emerald-100 text-xs">
                    <p className="font-bold text-slate-800">Taxa do iFood compensada</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">Ajuste de +12% nos pratos individuais no marketplace</p>
                  </li>
                </ul>
              </div>
            </div>

            {/* Auxílio na Construção do Menu Público */}
            <div className="rounded-3xl border border-indigo-200 bg-gradient-to-r from-indigo-900 to-slate-900 p-6 sm:p-8 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-6">
              <div>
                <span className="rounded-full bg-indigo-500/30 px-3 py-1 text-xs font-bold text-indigo-200 border border-indigo-400/30">
                  Construção Inteligente do Cardápio
                </span>
                <h3 className="text-xl font-black mt-2">Deseja aplicar estas recomendações no Menu Público?</h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-xl">
                  O mesmo agente de recomendações auxilia o lojista a conceber o cardápio digital público com descrições atrativas, fotos e ingredientes personalizáveis.
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportToPublicMenu}
                className="shrink-0 rounded-2xl bg-white px-6 py-3.5 text-xs sm:text-sm font-black text-indigo-950 shadow-lg hover:bg-indigo-50 transition"
              >
                🚀 Construir Menu Público com IA
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 5: COMPORTAMENTO DO ASSISTENTE PÚBLICO                             */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {activeTab === "assistant-draft" && (
          <div className="space-y-6">
            <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-xl font-black text-slate-900">Comportamento do Assistente da Página Pública</h2>
              <p className="mt-1 text-sm text-slate-500">
                Ajuste a personalidade, tom de voz e respostas do assistente de voz e texto do cardápio online.
              </p>
            </header>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBusy(true);
                PublicAssistantBehaviorManager.save(draft)
                  .then(() => PublicAssistantBehaviorManager.publish())
                  .then(() => setNotice("Comportamento do assistente salvo e publicado!"))
                  .catch((err) => setError(err instanceof Error ? err.message : "Erro ao salvar."))
                  .finally(() => setBusy(false));
              }}
              className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Personalidade do Assistente</label>
                <textarea
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm text-slate-900"
                  value={draft.personality}
                  onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Políticas de Atendimento e Upsell</label>
                <textarea
                  rows={3}
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm text-slate-900"
                  value={draft.policies}
                  onChange={(e) => setDraft({ ...draft, policies: e.target.value })}
                />
              </div>

              <div className="flex justify-end pt-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-slate-900 px-6 py-3 text-xs sm:text-sm font-bold text-white hover:bg-slate-800 transition"
                >
                  {busy ? "Salvando..." : "Salvar & Publicar Comportamento"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* ── MODAL NOVA FILIAL INDEPENDENTE ── */}
      {showNewBranchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-4">
              <h3 className="text-lg font-black text-slate-900">Cadastrar Nova Filial Independente</h3>
              <button onClick={() => setShowNewBranchModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateBranch} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Nome da Filial *</span>
                  <input
                    required
                    placeholder="Ex: Filial Zona Norte - Santana"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.name}
                    onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Slug Público (URL) *</span>
                  <input
                    required
                    placeholder="Ex: santana-zn"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.slug}
                    onChange={(e) => setNewBranch({ ...newBranch, slug: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">CNPJ da Filial</span>
                  <input
                    placeholder="00.000.000/0000-00"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.cnpj}
                    onChange={(e) => setNewBranch({ ...newBranch, cnpj: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Gerente Responsável</span>
                  <input
                    placeholder="Nome do gerente local"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.manager_name}
                    onChange={(e) => setNewBranch({ ...newBranch, manager_name: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Telefone / WhatsApp</span>
                  <input
                    placeholder="(11) 98888-7777"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.phone}
                    onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Email Operacional</span>
                  <input
                    placeholder="filial@alexgrid.com"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.email}
                    onChange={(e) => setNewBranch({ ...newBranch, email: e.target.value })}
                  />
                </label>
                <label className="sm:col-span-2">
                  <span className="block text-xs font-bold text-slate-700 mb-1">Endereço Completo de Retirada/Despacho</span>
                  <input
                    placeholder="Rua Voluntários da Pátria, 2100"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.pickup_address}
                    onChange={(e) => setNewBranch({ ...newBranch, pickup_address: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Bairro</span>
                  <input
                    placeholder="Santana"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.pickup_neighborhood}
                    onChange={(e) => setNewBranch({ ...newBranch, pickup_neighborhood: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">CEP</span>
                  <input
                    placeholder="02010-000"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.pickup_cep}
                    onChange={(e) => setNewBranch({ ...newBranch, pickup_cep: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Raio de Entrega Própria (km)</span>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.delivery_radius_km}
                    onChange={(e) => setNewBranch({ ...newBranch, delivery_radius_km: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Taxa Base de Saída (R$)</span>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newBranch.delivery_base_fee}
                    onChange={(e) => setNewBranch({ ...newBranch, delivery_base_fee: Number(e.target.value) })}
                  />
                </label>
              </div>

              {/* Seção: Segmento do Negócio da Filial (Ensino da IA Local) */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-indigo-950 uppercase">
                    🍕 Segmento do Negócio da Filial & Agentes IA
                  </span>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newBranch.inherit_matriz_segment !== false}
                      onChange={(e) =>
                        setNewBranch({
                          ...newBranch,
                          inherit_matriz_segment: e.target.checked,
                          business_segment: e.target.checked ? companyProfile.business_segment : newBranch.business_segment,
                        })
                      }
                      className="rounded text-indigo-600 h-4 w-4"
                    />
                    <span className="text-xs font-bold text-indigo-900">
                      Herdar Segmento e Proposta da Matriz ({BUSINESS_SEGMENTS[companyProfile.business_segment]?.label})
                    </span>
                  </label>
                </div>

                {newBranch.inherit_matriz_segment === false && (
                  <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-indigo-200/60">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Segmento Específico desta Filial</label>
                      <select
                        value={newBranch.business_segment || "pizzaria"}
                        onChange={(e) => setNewBranch({ ...newBranch, business_segment: e.target.value })}
                        className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900 font-bold"
                      >
                        {Object.values(BUSINESS_SEGMENTS).map((seg) => (
                          <option key={seg.id} value={seg.id}>
                            {seg.icon} {seg.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Especialidade Local</label>
                      <input
                        type="text"
                        placeholder="Ex: Forneria Express e Calzones"
                        className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900"
                        value={newBranch.specialties || ""}
                        onChange={(e) => setNewBranch({ ...newBranch, specialties: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-indigo-800/80">
                  📍 <strong>Regra de Despacho:</strong> O endereço de retirada desta filial (
                  {newBranch.pickup_address || "endereço acima"}) será transmitido automaticamente aos parceiros (iFood, Uber Direct, Rappi, Lalamove) sempre que esta unidade acionar entrega.
                </p>
              </div>

              <div className="mt-6 flex justify-end gap-3 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setShowNewBranchModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  Salvar e Gerar PIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL NOVA MATÉRIA-PRIMA ── */}
      {showNewMaterialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-4">
              <h3 className="text-lg font-black text-slate-900">Cadastrar Matéria-Prima no Estoque</h3>
              <button onClick={() => setShowNewMaterialModal(false)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>

            <form onSubmit={handleCreateMaterial} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nome do Insumo *</label>
                <input
                  required
                  placeholder="Ex: Queijo Muçarela Especial"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                  value={newMaterial.name}
                  onChange={(e) => setNewMaterial({ ...newMaterial, name: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Categoria</span>
                  <input
                    placeholder="Laticínios"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newMaterial.category}
                    onChange={(e) => setNewMaterial({ ...newMaterial, category: e.target.value })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Unidade</span>
                  <select
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newMaterial.unit}
                    onChange={(e) => setNewMaterial({ ...newMaterial, unit: e.target.value as RawMaterialItem["unit"] })}
                  >
                    <option value="KG">Quilo (KG)</option>
                    <option value="L">Litro (L)</option>
                    <option value="UN">Unidade (UN)</option>
                    <option value="CX">Caixa (CX)</option>
                    <option value="PC">Pacote (PC)</option>
                  </select>
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Custo Unitário (R$)</span>
                  <input
                    type="number"
                    step="0.01"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newMaterial.unit_cost}
                    onChange={(e) => setNewMaterial({ ...newMaterial, unit_cost: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span className="block text-xs font-bold text-slate-700 mb-1">Estoque Inicial</span>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={newMaterial.current_stock}
                    onChange={(e) => setNewMaterial({ ...newMaterial, current_stock: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Fornecedor Principal</label>
                <input
                  placeholder="Nome do frigorífico / distribuidora"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                  value={newMaterial.supplier_name}
                  onChange={(e) => setNewMaterial({ ...newMaterial, supplier_name: e.target.value })}
                />
              </div>

              <div className="mt-6 flex justify-end gap-3 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setShowNewMaterialModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Cadastrar no Estoque
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
