import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppStore } from "../../core/state/AppStore";
import {
  ConfiguredDeliveryPlatform,
  DeliveryChecklist,
  DeliveryOnboardingPayload,
  DeliveryPlatform,
  DeliveryPlatformManager,
  DeliveryQuote,
  MarketTrend,
  OwnDeliverySettings,
  PlatformConfigPayload,
} from "../../modules/delivery/DeliveryPlatformManager";
import { TenantAgent, TenantAgentsManager } from "../../modules/agents/TenantAgentsManager";
import { DeliveryCatalogView } from "./DeliveryCatalogView";
import { MOCK_PLATFORMS, MOCK_TRENDS, MOCK_CHECKLISTS, isDemoMode } from "../../modules/delivery/DeliveryMockService";

type HubTab = "integrations" | "checklists" | "own-delivery" | "carriers" | "trends" | "onboarding" | "products" | "orders";

export interface PartnerMeta {
  id: DeliveryPlatform;
  label: string;
  tagline: string;
  primaryColor: string;
  textColor: string;
  accentBg: string;
  borderColor: string;
  badgeBg: string;
  portalUrl: string;
  portalName: string;
  docsUrl: string;
  docsName: string;
  activationUrl?: string;
  activationName?: string;
  merchantIdHint: string;
  clientIdHint: string;
  secretHint: string;
  instructions: string[];
}

export const PARTNER_DETAILS: Record<string, PartnerMeta> = {
  IFOOD: {
    id: "IFOOD",
    label: "iFood",
    tagline: "Líder em delivery na América Latina com APIs completas para pedidos, catálogo v2.0 e logística centralizada.",
    primaryColor: "#EA1D2C",
    textColor: "#ffffff",
    accentBg: "#FEF2F2",
    borderColor: "#FCA5A5",
    badgeBg: "#FEE2E2",
    portalUrl: "https://portal.ifood.com.br",
    portalName: "Portal do Parceiro iFood",
    docsUrl: "https://developer.ifood.com.br",
    docsName: "Portal Developer iFood",
    activationUrl: "https://portal.ifood.com.br/apps/code",
    activationName: "Ativar Código de App no Portal",
    merchantIdHint: "Use o UUID do campo 'ID da loja' no perfil do Portal do Parceiro (ex: 8b06b9b1-....). Não use o nome fantasia.",
    clientIdHint: "Client ID gerado na sua aplicação no Developer iFood.",
    secretHint: "Client Secret privado gerado no Developer iFood.",
    instructions: [
      "Acesse o Portal Developer iFood (developer.ifood.com.br) e abra ou crie sua aplicação autorizada.",
      "Copie o Client ID e Client Secret da aplicação cadastrada.",
      "Acesse o Portal do Parceiro iFood (portal.ifood.com.br), vá em Perfil da Loja e copie o 'ID da loja' (UUID).",
      "No AlEx Grid, insira o Merchant ID, Client ID e Client Secret e clique em 'Salvar & Validar Conexão'."
    ]
  },
  UBER_EATS: {
    id: "UBER_EATS",
    label: "Uber Eats / Direct",
    tagline: "Rede global com marketplace Uber Eats e logística de despacho urbano sob demanda Uber Direct.",
    primaryColor: "#06C167",
    textColor: "#ffffff",
    accentBg: "#F0FDF4",
    borderColor: "#86EFAC",
    badgeBg: "#DCFCE7",
    portalUrl: "https://merchants.ubereats.com",
    portalName: "Uber Eats Merchant Dashboard",
    docsUrl: "https://developer.uber.com/docs/eats/introduction",
    docsName: "Uber Developer Platform",
    activationUrl: "https://developer.uber.com/dashboard",
    activationName: "Uber Developer Dashboard",
    merchantIdHint: "Store UUID exibido nas configurações da loja no Uber Merchant Dashboard.",
    clientIdHint: "Client ID da aplicação criada no Uber Developer Dashboard.",
    secretHint: "Client Secret emitido com permissões de 'eats.store' e 'eats.order'.",
    instructions: [
      "Acesse o Uber Developer Dashboard (developer.uber.com) e registre sua organização/aplicação.",
      "No Uber Eats Merchant Dashboard (merchants.ubereats.com), copie o Store UUID da sua loja física.",
      "Ative as permissões de cardápio e corridas na aplicação e copie Client ID e Client Secret.",
      "No AlEx Grid, informe as credenciais e clique em 'Autorizar via Uber' para autenticar o token."
    ]
  },
  RAPPI: {
    id: "RAPPI",
    label: "Rappi",
    tagline: "Superapp com alcance express, entregadores Rappiboy e modelo de entregas agendadas e instantâneas.",
    primaryColor: "#FF441F",
    textColor: "#ffffff",
    accentBg: "#FFF1EE",
    borderColor: "#FCA598",
    badgeBg: "#FFE4DE",
    portalUrl: "https://restaurantes.rappi.com.br",
    portalName: "Portal Rappi Partners",
    docsUrl: "https://developer.rappi.com",
    docsName: "Rappi Developer Hub",
    activationUrl: "https://restaurantes.rappi.com.br/integracoes",
    activationName: "Gerar API Key no Rappi Partners",
    merchantIdHint: "Store ID no Rappi Partners ou identificador de filial do restaurante.",
    clientIdHint: "Username ou API Client ID concedido no credenciamento da API Rappi.",
    secretHint: "API Key ou Bearer Secret fornecido no painel de integrações.",
    instructions: [
      "Faça login no Rappi Partners (restaurantes.rappi.com.br) com o perfil de administrador.",
      "Acesse a aba 'Integrações de API' no menu lateral e localize seu Store ID.",
      "Gere ou copie a API Key autorizada para leitura de pedidos e atualização de cardápio.",
      "Cole o Store ID e a API Key nos campos abaixo e clique em 'Salvar & Validar Conexão'."
    ]
  },
  "99FOOD": {
    id: "99FOOD",
    label: "99Food",
    tagline: "Plataforma de delivery da 99 com forte atuação regional, taxas atrativas e entregadores 99Moto.",
    primaryColor: "#FF8E00",
    textColor: "#ffffff",
    accentBg: "#FFF7ED",
    borderColor: "#FDBA74",
    badgeBg: "#FFEDD5",
    portalUrl: "https://food.99app.com/pt-BR/store",
    portalName: "Portal do Restaurante 99Food",
    docsUrl: "https://open.99app.com",
    docsName: "99 Open Platform",
    activationUrl: "https://open.99app.com/console",
    activationName: "Console 99 Open Platform",
    merchantIdHint: "ID da Loja ou Store ID no contrato comercial 99Food.",
    clientIdHint: "App ID registrado no console 99 Open Platform.",
    secretHint: "App Secret seguro da aplicação 99Food.",
    instructions: [
      "Acesse o Portal do Restaurante 99Food (food.99app.com/pt-BR/store) e confirme seu credenciamento.",
      "Acesse a 99 Open Platform (open.99app.com) e obtenha seu App ID e App Secret de integração.",
      "Copie seu Store ID no painel do lojista.",
      "Preencha as chaves no AlEx Grid e selecione o modelo logístico (Entrega Própria ou 99Moto)."
    ]
  },
  KEETA: {
    id: "KEETA",
    label: "Keeta",
    tagline: "Plataforma global de delivery ultra-eficiente focada em velocidade, confiabilidade e baixo custo.",
    primaryColor: "#FFD000",
    textColor: "#1E293B",
    accentBg: "#FEFCE8",
    borderColor: "#FDE047",
    badgeBg: "#FEF9C3",
    portalUrl: "https://www.keeta.com/merchant",
    portalName: "Portal Keeta Merchant",
    docsUrl: "https://developer.keeta.com",
    docsName: "Keeta Developer Portal",
    activationUrl: "https://www.keeta.com/merchant/integration",
    activationName: "Chaves de Integração Keeta",
    merchantIdHint: "Shop ID fornecido no painel de lojista Keeta.",
    clientIdHint: "App Key gerada no cadastro de desenvolvedor parceiro.",
    secretHint: "App Secret correspondente à App Key.",
    instructions: [
      "Acesse o Portal Keeta Merchant (keeta.com/merchant) com suas credenciais de lojista.",
      "No menu de Integrações ou Developer Portal (developer.keeta.com), obtenha seu Shop ID.",
      "Gere o par de credenciais App Key e App Secret com escopo de Cardápio e Pedidos.",
      "Salve as configurações no AlEx Grid para unificar a operação de pedidos."
    ]
  }
};

const PLATFORMS: Array<{ id: DeliveryPlatform; label: string; icon: string }> = [
  { id: "IFOOD", label: "iFood", icon: "🔴" },
  { id: "UBER_EATS", label: "Uber Eats", icon: "🟢" },
  { id: "RAPPI", label: "Rappi", icon: "🟠" },
  { id: "99FOOD", label: "99Food", icon: "🟡" },
  { id: "KEETA", label: "Keeta", icon: "⚡" },
];

const EMPTY_ONBOARDING: DeliveryOnboardingPayload = {
  cnpj: "",
  cnae: "",
  razao_social: "",
  nome_fantasia: "",
  vertical: "alimentacao",
  banco_codigo: "",
  banco_agencia: "",
  banco_conta: "",
  pix: "",
  cep: "",
  logradouro: "",
  numero: "",
  bairro: "",
  cidade: "",
  estado: "",
  responsavel_nome: "",
  responsavel_cpf: "",
  raio_km: 0,
};

const EMPTY_OWN_DELIVERY: OwnDeliverySettings = {
  active: false,
  maxDistanceKm: 5,
  baseFee: 0,
  feePerKm: 0,
  freeDeliveryMinTotal: null,
  minDeliveryTimeMin: 30,
  maxDeliveryTimeMin: 60,
};

const fieldClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 shadow-sm transition";
const labelClass = "mb-1.5 block text-xs font-bold text-slate-700 uppercase tracking-wider";

function formatCnpj(value: string): string {
  return value.replace(/\D/g, "").slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function formatCpf(value: string): string {
  return value.replace(/\D/g, "").slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

function ownDeliveryRequestError(reason: unknown, fallback: string): string {
  if (reason instanceof Error && reason.message === "Not Found") {
    return "A API conectada ainda não reconhece a configuração de entrega própria. Reinicie o Back-Node e recarregue.";
  }
  return reason instanceof Error ? reason.message : fallback;
}

function integrationStatusBadge(status: string | undefined): { label: string; bg: string; text: string; dot: string } {
  switch (status) {
    case "ONLINE":
      return { label: "Online • Conectado", bg: "bg-emerald-50 border-emerald-200", text: "text-emerald-700", dot: "bg-emerald-500 animate-pulse" };
    case "SANDBOX":
      return { label: "Sandbox • Homologação", bg: "bg-sky-50 border-sky-200", text: "text-sky-700", dot: "bg-sky-500" };
    case "AUTH_ERROR":
      return { label: "Erro de Autenticação", bg: "bg-amber-50 border-amber-200", text: "text-amber-700", dot: "bg-amber-500" };
    case "OFFLINE":
      return { label: "Offline", bg: "bg-red-50 border-red-200", text: "text-red-700", dot: "bg-red-500" };
    case "PENDING_APPROVAL":
      return { label: "Pendente de Aprovação", bg: "bg-amber-50 border-amber-200", text: "text-amber-700", dot: "bg-amber-400" };
    default:
      return { label: "Aguardando Credenciais", bg: "bg-slate-100 border-slate-200", text: "text-slate-600", dot: "bg-slate-400" };
  }
}

export const DeliveryHubView: React.FC = () => {
  const [tab, setTab] = useState<HubTab>("integrations");
  const [onboarding, setOnboarding] = useState<DeliveryOnboardingPayload>(EMPTY_ONBOARDING);
  const [platforms, setPlatforms] = useState<ConfiguredDeliveryPlatform[]>([]);
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [checklists, setChecklists] = useState<DeliveryChecklist[]>([]);
  const [platform, setPlatform] = useState<DeliveryPlatform>(PLATFORMS[0].id);
  const [ownDelivery, setOwnDelivery] = useState<OwnDeliverySettings>(EMPTY_OWN_DELIVERY);
  const [ownPreviewDistance, setOwnPreviewDistance] = useState(3.5);
  const [ownPreviewOrderTotal, setOwnPreviewOrderTotal] = useState(50);
  const [marketTrends, setMarketTrends] = useState<MarketTrend[]>([]);
  const [deliveryQuotes, setDeliveryQuotes] = useState<DeliveryQuote[]>([]);
  const [syncingAll, setSyncingAll] = useState(false);
  const [testingHealth, setTestingHealth] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const [credentials, setCredentials] = useState({
    merchant_id: "",
    client_id: "",
    client_secret: "",
    api_key: "",
    n8n_order_agent_id: "",
  });
  const [showSecret, setShowSecret] = useState(false);
  const [logisticsMode, setLogisticsMode] = useState<"propria" | "plataforma">("propria");
  const [loading, setLoading] = useState(true);
  const [ownDeliveryLoading, setOwnDeliveryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const authorizationPopup = useRef<Window | null>(null);
  const authorizationState = useRef<string | null>(null);
  const authorizationPlatform = useRef<string | null>(null);

  const copyToClipboard = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedLink(label);
    setTimeout(() => setCopiedLink(null), 2500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isDemoMode()) {
        setPlatforms(MOCK_PLATFORMS);
        setAgents([]);
        setLoading(false);
        return;
      }
      const [onboardingResult, platformsResult, agentsResult] = await Promise.allSettled([
        DeliveryPlatformManager.getOnboarding(),
        DeliveryPlatformManager.listConfiguredPlatforms(),
        TenantAgentsManager.listMyAgents(),
      ]);
      const failures: string[] = [];
      if (onboardingResult.status === "fulfilled") {
        setOnboarding(onboardingResult.value ? { ...EMPTY_ONBOARDING, ...onboardingResult.value } : EMPTY_ONBOARDING);
      } else {
        failures.push(`Dados cadastrais: ${onboardingResult.reason instanceof Error ? onboardingResult.reason.message : "falha ao carregar."}`);
      }
      if (platformsResult.status === "fulfilled") {
        setPlatforms(platformsResult.value);
      } else {
        failures.push(`Integrações: ${platformsResult.reason instanceof Error ? platformsResult.reason.message : "falha ao carregar."}`);
      }
      if (agentsResult.status === "fulfilled") {
        setAgents(agentsResult.value);
      } else {
        failures.push(`Agentes: ${agentsResult.reason instanceof Error ? agentsResult.reason.message : "falha ao carregar."}`);
      }
      setError(failures.length ? failures.join(" ") : null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const saved = platforms.find((item) => item.platform === platform);
    setCredentials({
      merchant_id: saved?.merchant_id || "",
      client_id: "",
      client_secret: "",
      api_key: "",
      n8n_order_agent_id: saved?.n8n_order_agent_id || "",
    });
    setLogisticsMode(saved?.logistics_mode || "propria");
  }, [platform, platforms]);

  useEffect(() => {
    if (tab === "checklists") {
      let cancelled = false;
      if (isDemoMode()) {
        setChecklists(MOCK_CHECKLISTS);
        return;
      }
      Promise.all(PLATFORMS.map(({ id }) => DeliveryPlatformManager.getChecklist(id)))
        .then((results) => {
          if (!cancelled) setChecklists(results);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(reason instanceof Error ? reason.message : "Falha ao carregar checklists.");
        });
      return () => { cancelled = true; };
    } else if (tab === "trends") {
      void loadTrends();
    } else if (tab === "own-delivery") {
      let cancelled = false;
      setOwnDeliveryLoading(true);
      if (isDemoMode()) {
        setOwnDelivery(EMPTY_OWN_DELIVERY);
        setOwnDeliveryLoading(false);
      } else {
        DeliveryPlatformManager.getOwnDeliverySettings()
          .then((settings) => {
            if (!cancelled) setOwnDelivery(settings);
          })
          .catch((reason: unknown) => {
            if (!cancelled) setError(ownDeliveryRequestError(reason, "Não foi possível carregar entrega própria."));
          })
          .finally(() => {
            if (!cancelled) setOwnDeliveryLoading(false);
          });
      }
      return () => { cancelled = true; };
    } else if (tab === "carriers") {
      let cancelled = false;
      if (isDemoMode()) {
        setDeliveryQuotes([]);
        return;
      }
      DeliveryPlatformManager.listDeliveryQuotes()
        .then((quotes) => {
          if (!cancelled) setDeliveryQuotes(quotes);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar cotações.");
        });
      return () => { cancelled = true; };
    }
  }, [tab]);

  const loadTrends = async () => {
    try {
      const trends = isDemoMode()
        ? MOCK_TRENDS
        : await DeliveryPlatformManager.getMarketTrends(onboarding.vertical || "alimentacao");
      setMarketTrends(trends);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      if (isDemoMode()) {
        setNotice("Modo demonstração: simulação concluída com sucesso.");
        return;
      }
      const res = await DeliveryPlatformManager.publishToAllPlatforms();
      setNotice(`✅ Catálogo publicado com sucesso em ${res.synced_platforms} de ${res.total_platforms} parceiros configurados!`);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao publicar cardápio nos parceiros.");
    } finally {
      setSyncingAll(false);
    }
  };

  const testCurrentPlatformHealth = async () => {
    setTestingHealth(true);
    setError(null);
    setNotice(null);
    try {
      if (isDemoMode()) {
        setNotice(`✅ Conexão com ${PARTNER_DETAILS[platform]?.label || platform} validada com sucesso em modo demonstração.`);
        return;
      }
      await DeliveryPlatformManager.checkPlatformHealth(platform);
      setNotice(`✅ Conexão com ${PARTNER_DETAILS[platform]?.label || platform} validada com sucesso! O canal está ativo.`);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "A validação da conexão falhou.");
    } finally {
      setTestingHealth(false);
    }
  };

  const savePlatform = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode()) {
      setNotice("Modo demonstração: configurações salvas ilustrativamente.");
      return;
    }
    const alreadyConfigured = platforms.some((item) => item.platform === platform);
    if (!credentials.merchant_id.trim() && !credentials.client_id.trim() && !credentials.api_key.trim() && !alreadyConfigured) {
      setError("Informe ao menos o identificador da loja (Merchant ID / Store ID) ou credencial.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    const config: PlatformConfigPayload = {
      platform,
      merchant_id: credentials.merchant_id.trim(),
      logistics_mode: logisticsMode,
      n8n_order_agent_id: credentials.n8n_order_agent_id || undefined,
      ...(credentials.client_id.trim() ? { client_id: credentials.client_id.trim() } : {}),
      ...(credentials.client_secret ? { client_secret: credentials.client_secret } : {}),
      ...(credentials.api_key ? { api_key: credentials.api_key } : {}),
    };
    try {
      await DeliveryPlatformManager.configurePlatform(config);
      setNotice(`✅ Configurações do ${PARTNER_DETAILS[platform]?.label || platform} salvas e criptografadas com sucesso.`);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar a integração.");
    } finally {
      setSaving(false);
    }
  };

  const syncCurrentPlatform = async () => {
    if (isDemoMode()) {
      setNotice("Modo demonstração: catálogo sincronizado ilustrativamente.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.syncCatalog(platform);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      setNotice(`✅ Cardápio sincronizado com sucesso no ${PARTNER_DETAILS[platform]?.label || platform}!`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível sincronizar o cardápio.");
    } finally {
      setSaving(false);
    }
  };

  const currentPartner = PARTNER_DETAILS[platform] || PARTNER_DETAILS.IFOOD;
  const savedConfig = platforms.find((item) => item.platform === platform);
  const activeCount = platforms.filter((p) => p.health_status === "ONLINE" || p.health_status === "SANDBOX" || p.status === "ACTIVE").length;

  return (
    <div className="min-h-screen bg-slate-900/5 pb-20">
      {/* ── HERO BANNER PREMIUM ── */}
      <section className="relative overflow-hidden bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white shadow-xl">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-indigo-500/20 via-transparent to-transparent pointer-events-none" />
        
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 relative z-10">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Hub de Plataformas de Entrega • AlEx Grid v2.4
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl lg:text-4xl text-white">
                Interoperabilidade Multi-Parceiro
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Conecte iFood, Uber Eats, Rappi, 99Food, Keeta e sua Frota Própria. Uma única conta de matriz atende todas as suas filiais com rateio inteligente e sincronização em tempo real.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSyncAll}
                disabled={syncingAll}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 hover:from-indigo-600 hover:to-indigo-700 active:scale-95 transition disabled:opacity-50"
              >
                <span>{syncingAll ? "⏳ Publicando..." : "🚀 Publicar em Todos os Parceiros"}</span>
              </button>
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/20 transition"
              >
                🔄 Atualizar
              </button>
            </div>
          </div>

          {/* Métricas rápidas */}
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 border-t border-white/10 pt-6">
            <div className="rounded-xl bg-white/5 p-3.5 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Canais Conectados</span>
              <p className="text-2xl font-black text-white mt-0.5">{activeCount} / 5</p>
            </div>
            <div className="rounded-xl bg-white/5 p-3.5 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Entrega Própria</span>
              <p className="text-2xl font-black text-emerald-400 mt-0.5">{ownDelivery.active ? "Ativa" : "Pausada"}</p>
            </div>
            <div className="rounded-xl bg-white/5 p-3.5 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Agentes de Pedido</span>
              <p className="text-2xl font-black text-indigo-300 mt-0.5">{agents.length} Ativos</p>
            </div>
            <div className="rounded-xl bg-white/5 p-3.5 border border-white/10">
              <span className="text-xs text-slate-400 font-medium">Cotação Dinâmica</span>
              <p className="text-2xl font-black text-amber-300 mt-0.5">Tempo Real</p>
            </div>
            <div className="rounded-xl bg-white/5 p-3.5 border border-white/10 col-span-2">
              <span className="text-xs text-slate-400 font-medium">Segurança Multi-Tenant</span>
              <p className="text-xs font-semibold text-slate-200 mt-1">AES-256-GCM + HMAC-SHA256 • Chaves Cifradas Localmente</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── NAVEGAÇÃO DE ABAS ── */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <nav className="flex space-x-2 overflow-x-auto py-3 no-scrollbar">
            {([
              ["integrations", "🔌 Integração & APIs", "Conectar e gerenciar parceiros"],
              ["checklists", "📋 Guia Passo a Passo & Requisitos", "Instruções oficiais de cada parceiro"],
              ["own-delivery", "🛵 Entrega Própria", "Configuração de raio e taxas"],
              ["carriers", "🧾 Comparador de Corridas", "Cotação entre parceiros em tempo real"],
              ["trends", "📈 Tendências & Margens", "Inteligência de mercado"],
              ["products", "🍔 Cardápio & Estoque", "Gerenciar itens da matriz"],
              ["onboarding", "🏢 Dados da Empresa", "CNPJ, alvará e dados bancários"],
            ] as const).map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`shrink-0 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition flex items-center gap-2 ${
                    active
                      ? "bg-slate-900 text-white shadow-md shadow-slate-900/20"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {error && (
          <div role="alert" className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">
            <span className="text-xl">⚠️</span>
            <div className="flex-1 font-medium">{error}</div>
            <button onClick={() => setError(null)} className="text-red-600 hover:text-red-900 text-xs font-bold">✕ Fechar</button>
          </div>
        )}
        {notice && (
          <div role="status" className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 shadow-sm">
            <span className="text-xl">✨</span>
            <div className="flex-1 font-medium">{notice}</div>
            <button onClick={() => setNotice(null)} className="text-emerald-600 hover:text-emerald-900 text-xs font-bold">✕ Fechar</button>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 1: INTEGRAÇÕES COM PARCEIROS DE ENTREGA                            */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "integrations" && (
          <div className="space-y-8">
            {/* Seletor visual dos parceiros com logos, cores e status vivo */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Selecione o Parceiro de Entrega:</h2>
                <span className="text-xs text-slate-500">Clique para abrir o painel de configuração e instruções passo a passo</span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {PLATFORMS.map((item) => {
                  const isSelected = platform === item.id;
                  const saved = platforms.find((p) => p.platform === item.id);
                  const meta = PARTNER_DETAILS[item.id];
                  const badge = integrationStatusBadge(saved?.health_status || saved?.status);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPlatform(item.id)}
                      style={{
                        borderColor: isSelected ? meta.primaryColor : undefined,
                        boxShadow: isSelected ? `0 10px 25px -5px ${meta.primaryColor}30, 0 0 0 2px ${meta.primaryColor}` : undefined,
                        backgroundColor: isSelected ? meta.accentBg : "#ffffff",
                      }}
                      className={`group relative flex flex-col items-center justify-between rounded-2xl border-2 p-5 text-center transition-all duration-200 hover:-translate-y-1 hover:shadow-lg ${
                        !isSelected ? "border-slate-200 hover:border-slate-300" : ""
                      }`}
                    >
                      <div
                        className="flex h-14 w-14 items-center justify-center rounded-2xl font-black text-xl shadow-md transition group-hover:scale-105"
                        style={{ backgroundColor: meta.primaryColor, color: meta.textColor }}
                      >
                        {item.label.substring(0, 2).toUpperCase()}
                      </div>

                      <div className="mt-3">
                        <span className="block text-base font-extrabold text-slate-900">{item.label}</span>
                        <div className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.text}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                          <span>{badge.label.split("•")[0].trim()}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Painel do Parceiro Selecionado */}
            <div className="grid gap-8 lg:grid-cols-12">
              {/* Coluna Esquerda: Orientações Oficiais, Links e Instruções Passo a Passo */}
              <div className="lg:col-span-6 space-y-6">
                <div
                  className="rounded-3xl border-2 p-6 sm:p-7 shadow-sm transition-all"
                  style={{
                    borderColor: currentPartner.borderColor,
                    backgroundColor: currentPartner.accentBg,
                  }}
                >
                  <div className="flex items-center gap-3 border-b pb-5" style={{ borderColor: `${currentPartner.primaryColor}25` }}>
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-2xl font-black text-xl shadow-sm text-white"
                      style={{ backgroundColor: currentPartner.primaryColor }}
                    >
                      {currentPartner.label.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-slate-900">
                        Configuração: {currentPartner.label}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">{currentPartner.tagline}</p>
                    </div>
                  </div>

                  {/* Links Oficiais com botão Copiar */}
                  <div className="mt-5 space-y-3">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700">Links Oficiais para Credenciamento:</span>
                    
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs">
                        <div className="min-w-0 pr-2">
                          <span className="block text-[11px] font-bold text-slate-500 uppercase">Acesso Lojista</span>
                          <a
                            href={currentPartner.portalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-xs font-bold text-indigo-600 hover:underline"
                          >
                            {currentPartner.portalName} ↗
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(currentPartner.portalUrl, `portal-${currentPartner.id}`)}
                          className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                        >
                          {copiedLink === `portal-${currentPartner.id}` ? "Copiado!" : "Copiar"}
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs">
                        <div className="min-w-0 pr-2">
                          <span className="block text-[11px] font-bold text-slate-500 uppercase">Portal Developer / API</span>
                          <a
                            href={currentPartner.docsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-xs font-bold text-indigo-600 hover:underline"
                          >
                            {currentPartner.docsName} ↗
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(currentPartner.docsUrl, `docs-${currentPartner.id}`)}
                          className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                        >
                          {copiedLink === `docs-${currentPartner.id}` ? "Copiado!" : "Copiar"}
                        </button>
                      </div>
                    </div>

                    {currentPartner.activationUrl && (
                      <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 p-3 shadow-xs">
                        <div className="min-w-0 pr-2">
                          <span className="block text-[11px] font-bold text-amber-700 uppercase">Link Direto de Ativação</span>
                          <a
                            href={currentPartner.activationUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="block truncate text-xs font-bold text-amber-900 hover:underline"
                          >
                            🔑 {currentPartner.activationName} ↗
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(currentPartner.activationUrl!, `act-${currentPartner.id}`)}
                          className="shrink-0 rounded-lg bg-amber-200/60 px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-300/60"
                        >
                          {copiedLink === `act-${currentPartner.id}` ? "Copiado!" : "Copiar"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Instruções passo a passo detalhadas */}
                  <div className="mt-6">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                      O Que Você Deve Fazer (Passo a Passo):
                    </span>
                    <ol className="mt-3 space-y-2.5">
                      {currentPartner.instructions.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-3 rounded-2xl bg-white/90 p-3.5 border border-white shadow-xs">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xl text-xs font-black text-white shadow-xs"
                            style={{ backgroundColor: currentPartner.primaryColor }}
                          >
                            {idx + 1}
                          </span>
                          <span className="text-xs leading-relaxed text-slate-700 font-medium">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Ações Rápidas */}
                  <div className="mt-6 flex flex-wrap gap-2 border-t pt-4" style={{ borderColor: `${currentPartner.primaryColor}20` }}>
                    <button
                      type="button"
                      onClick={testCurrentPlatformHealth}
                      disabled={testingHealth || !savedConfig}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-sm border border-slate-200 hover:bg-slate-50 disabled:opacity-50 transition"
                    >
                      {testingHealth ? "⏳ Validando Conexão..." : "🩺 Testar Conexão / Validar Saúde"}
                    </button>
                    <button
                      type="button"
                      onClick={syncCurrentPlatform}
                      disabled={saving || !savedConfig}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-indigo-700 shadow-sm border border-indigo-100 hover:bg-indigo-50 disabled:opacity-50 transition"
                    >
                      🔄 Sincronizar Catálogo Agora
                    </button>
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Formulário de Credenciais com visual Dark/Clean */}
              <div className="lg:col-span-6">
                <form
                  onSubmit={savePlatform}
                  className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-black text-slate-900">
                        Credenciais & Chaves de API
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Armazenadas com isolamento estrito e criptografia AES-256 no seu tenant.
                      </p>
                    </div>

                    <div className={`rounded-full border px-3 py-1 text-xs font-bold ${integrationStatusBadge(savedConfig?.health_status || savedConfig?.status).bg} ${integrationStatusBadge(savedConfig?.health_status || savedConfig?.status).text}`}>
                      {integrationStatusBadge(savedConfig?.health_status || savedConfig?.status).label}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <label>
                      <span className={labelClass}>Merchant ID / ID da Loja</span>
                      <input
                        placeholder="Identificador da loja no parceiro"
                        className={fieldClass}
                        value={credentials.merchant_id}
                        onChange={(e) => setCredentials({ ...credentials, merchant_id: e.target.value })}
                      />
                      <span className="mt-1 block text-[11px] text-slate-500">
                        💡 {currentPartner.merchantIdHint}
                      </span>
                    </label>

                    <label>
                      <span className={labelClass}>Client ID / Application ID / App Key</span>
                      <input
                        placeholder="Identificador da aplicação gerado no Developer Portal"
                        className={fieldClass}
                        value={credentials.client_id}
                        onChange={(e) => setCredentials({ ...credentials, client_id: e.target.value })}
                      />
                      <span className="mt-1 block text-[11px] text-slate-500">
                        💡 {currentPartner.clientIdHint}
                      </span>
                    </label>

                    <label>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Client Secret / Private Secret</span>
                        <button
                          type="button"
                          onClick={() => setShowSecret(!showSecret)}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                        >
                          {showSecret ? "Ocultar" : "Mostrar"}
                        </button>
                      </div>
                      <input
                        type={showSecret ? "text" : "password"}
                        placeholder={savedConfig?.credentials_secured ? "•••••••••••••••• (Cifrado e Protegido)" : "Informe o Client Secret"}
                        className={fieldClass}
                        value={credentials.client_secret}
                        onChange={(e) => setCredentials({ ...credentials, client_secret: e.target.value })}
                      />
                      <span className="mt-1 block text-[11px] text-slate-500">
                        💡 {currentPartner.secretHint}
                      </span>
                    </label>

                    <label>
                      <span className={labelClass}>API Key / Token Permanente (opcional)</span>
                      <input
                        type="password"
                        placeholder="Token adicional ou Bearer Key (caso exigido)"
                        className={fieldClass}
                        value={credentials.api_key}
                        onChange={(e) => setCredentials({ ...credentials, api_key: e.target.value })}
                      />
                    </label>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label>
                        <span className={labelClass}>Modalidade Logística</span>
                        <select
                          className={fieldClass}
                          value={logisticsMode}
                          onChange={(e) => setLogisticsMode(e.target.value as "propria" | "plataforma")}
                        >
                          <option value="propria">🛵 Frota Própria (Seus entregadores)</option>
                          <option value="plataforma">📦 Logística do Parceiro ({currentPartner.label})</option>
                        </select>
                      </label>

                      <label>
                        <span className={labelClass}>Agente IA de Pedidos (Opcional)</span>
                        <select
                          className={fieldClass}
                          value={credentials.n8n_order_agent_id}
                          onChange={(e) => setCredentials({ ...credentials, n8n_order_agent_id: e.target.value })}
                        >
                          <option value="">Nenhum agente vinculado</option>
                          {agents.map((agent) => (
                            <option key={agent.agent_id} value={agent.agent_id}>
                              🤖 {agent.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-5 flex items-center justify-end gap-3">
                    <button
                      type="submit"
                      disabled={saving}
                      style={{
                        backgroundColor: currentPartner.primaryColor,
                        color: currentPartner.textColor,
                      }}
                      className="rounded-xl px-6 py-3 text-sm font-bold shadow-md hover:opacity-95 active:scale-95 disabled:opacity-50 transition"
                    >
                      {saving ? "Salvando e Conectando..." : `💾 Salvar e Validar ${currentPartner.label}`}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 2: CHECKLISTS OFICIAIS DE REQUISITOS (DOCUMENTAÇÃO E CNAE)          */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "checklists" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              <h2 className="text-xl font-black text-slate-900">Requisitos Oficiais e Documentação por Plataforma</h2>
              <p className="mt-1 text-sm text-slate-500">
                A contratação, envio de documentação e aprovação das contas nos parceiros de delivery são responsabilidade da Matriz. O AlEx Grid automatiza toda a gestão e o despacho.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {checklists.map((item) => {
                const meta = PARTNER_DETAILS[item.platform] || PARTNER_DETAILS.IFOOD;
                return (
                  <div
                    key={item.platform}
                    className="flex flex-col justify-between rounded-3xl border-2 bg-white p-6 shadow-sm"
                    style={{ borderColor: meta.borderColor }}
                  >
                    <div>
                      <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: `${meta.primaryColor}20` }}>
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-black text-white"
                            style={{ backgroundColor: meta.primaryColor }}
                          >
                            {item.platform_name.charAt(0)}
                          </span>
                          <h3 className="font-extrabold text-slate-900">{item.platform_name}</h3>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                          {item.cnae_required}
                        </span>
                      </div>

                      <div className="mt-4 space-y-3">
                        <div>
                          <span className="text-[11px] font-bold text-slate-500 uppercase">Documentos Exigidos:</span>
                          <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                            {item.required_documents.map((doc, idx) => (
                              <li key={idx} className="flex items-center gap-2">
                                <span className="text-emerald-500">✓</span>
                                <span>{doc}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <span className="text-[11px] font-bold text-slate-500 uppercase">Opções de Logística:</span>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {item.logistics_options.map((opt, idx) => (
                              <span key={idx} className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                {opt}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 border border-slate-100">
                          <span className="font-bold text-slate-800">Status no AlEx Grid: </span>
                          {item.system_automation_status}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4">
                      {item.partner_portal_url && (
                        <a
                          href={item.partner_portal_url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 rounded-xl bg-slate-900 py-2.5 text-center text-xs font-bold text-white hover:bg-slate-800 transition"
                        >
                          Acessar Portal ↗
                        </a>
                      )}
                      {item.api_docs_url && (
                        <a
                          href={item.api_docs_url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                        >
                          Docs API
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 3: ENTREGA PRÓPRIA                                                 */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "own-delivery" && (
          <div className="max-w-4xl mx-auto rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl font-black text-slate-900">Configuração de Entrega Própria & Frota da Loja</h2>
            <p className="mt-1 text-sm text-slate-500">
              Defina o raio de atendimento, taxa fixa base e custo por quilômetro rodado para pedidos entregues pela sua equipe.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSaving(true);
                DeliveryPlatformManager.saveOwnDeliverySettings(ownDelivery)
                  .then(() => setNotice("Configurações de entrega própria salvas com sucesso."))
                  .catch((err) => setError(err instanceof Error ? err.message : "Falha ao salvar."))
                  .finally(() => setSaving(false));
              }}
              className="mt-6 space-y-5"
            >
              <div className="flex items-center gap-3 rounded-2xl bg-indigo-50/70 p-4 border border-indigo-100">
                <input
                  type="checkbox"
                  id="active-own-delivery"
                  checked={ownDelivery.active}
                  onChange={(e) => setOwnDelivery({ ...ownDelivery, active: e.target.checked })}
                  className="h-5 w-5 rounded-md text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="active-own-delivery" className="font-bold text-sm text-indigo-950">
                  Habilitar Entrega Própria no Cardápio Público e nos Canais
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label>
                  <span className={labelClass}>Raio Máximo de Atendimento (km)</span>
                  <input
                    type="number"
                    step="0.5"
                    className={fieldClass}
                    value={ownDelivery.maxDistanceKm}
                    onChange={(e) => setOwnDelivery({ ...ownDelivery, maxDistanceKm: Number(e.target.value) })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Taxa Base de Saída (R$)</span>
                  <input
                    type="number"
                    step="0.5"
                    className={fieldClass}
                    value={ownDelivery.baseFee}
                    onChange={(e) => setOwnDelivery({ ...ownDelivery, baseFee: Number(e.target.value) })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Valor Adicional por Km (R$)</span>
                  <input
                    type="number"
                    step="0.25"
                    className={fieldClass}
                    value={ownDelivery.feePerKm}
                    onChange={(e) => setOwnDelivery({ ...ownDelivery, feePerKm: Number(e.target.value) })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Frete Grátis a Partir de (R$)</span>
                  <input
                    type="number"
                    step="1"
                    placeholder="Deixe vazio para sem frete grátis"
                    className={fieldClass}
                    value={ownDelivery.freeDeliveryMinTotal ?? ""}
                    onChange={(e) => setOwnDelivery({ ...ownDelivery, freeDeliveryMinTotal: e.target.value ? Number(e.target.value) : null })}
                  />
                </label>
              </div>

              <div className="flex justify-end pt-4 border-t border-slate-100">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-bold text-white hover:bg-slate-800 transition"
                >
                  {saving ? "Salvando..." : "Salvar Configurações de Entrega Própria"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 4: COMPARADOR DE COTAÇÕES EM TEMPO REAL                            */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "carriers" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              <h2 className="text-xl font-black text-slate-900">Comparador de Cotações & Despacho de Corridas</h2>
              <p className="mt-1 text-sm text-slate-500">
                Otimize o custo de cada entrega comparando em tempo real Entrega Própria, Uber Direct, Rappiboy, 99Moto e Keeta.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {deliveryQuotes.map((quote, idx) => (
                <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between border-b pb-3">
                    <span className="font-bold text-sm text-slate-800">{quote.platform}</span>
                    <span className="text-lg font-black text-indigo-600">
                      {quote.delivery_fee != null ? `R$ ${quote.delivery_fee.toFixed(2)}` : "Sob Consulta"}
                    </span>
                  </div>
                  <div className="mt-3 text-xs text-slate-500 space-y-1">
                    <p>Tempo estimado: <span className="font-bold text-slate-700">{quote.estimated_minutes ?? 25} min</span></p>
                    <p>Status: <span className="font-bold text-slate-700">{quote.quote_status}</span></p>
                    <p className="text-[11px] text-slate-400">{quote.message}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 5: TENDÊNCIAS DE MERCADO (RAG)                                     */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "trends" && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
              <h2 className="text-xl font-black text-slate-900">Análise de Mercado & Tendências Gastronômicas (RAG)</h2>
              <p className="mt-1 text-sm text-slate-500">
                Insights alimentados por IA analisando pratos mais pedidos, margens médias e buscas na sua região.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {marketTrends.map((trend, idx) => (
                <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700">
                      {trend.product_category}
                    </span>
                    <span className="text-xs font-bold text-emerald-600">
                      +{trend.trending_growth_pct}% busca
                    </span>
                  </div>
                  <h3 className="mt-3 font-bold text-base text-slate-900">{trend.keyword}</h3>
                  <p className="mt-1 text-xs text-slate-500">{trend.recommended_action}</p>
                  <div className="mt-4 border-t pt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Canal: {trend.platform}</span>
                    <span className="font-bold text-slate-700">Score: {trend.search_volume_score}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 6: PRODUTOS & CATÁLOGO                                             */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "products" && <DeliveryCatalogView />}

        {/* ══════════════════════════════════════════════════════════════════════ */}
        {/* ABA 7: ONBOARDING / DADOS CADASTRAIS                                   */}
        {/* ══════════════════════════════════════════════════════════════════════ */}
        {tab === "onboarding" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSaving(true);
              DeliveryPlatformManager.saveOnboarding(onboarding)
                .then(() => setNotice("Dados cadastrais salvos com sucesso."))
                .catch((err) => setError(err instanceof Error ? err.message : "Falha ao salvar."))
                .finally(() => setSaving(false));
            }}
            className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6"
          >
            <div>
              <h2 className="text-xl font-black text-slate-900">Cadastro Empresarial da Matriz</h2>
              <p className="mt-1 text-sm text-slate-500">Dados cadastrais centralizados utilizados para credenciamento junto aos parceiros.</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>CNPJ</span>
                <input required maxLength={18} className={fieldClass} value={onboarding.cnpj} onChange={(e) => setOnboarding({ ...onboarding, cnpj: formatCnpj(e.target.value) })} />
              </label>
              <label>
                <span className={labelClass}>CNAE Principal</span>
                <input required className={fieldClass} value={onboarding.cnae} onChange={(e) => setOnboarding({ ...onboarding, cnae: e.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Razão Social</span>
                <input required className={fieldClass} value={onboarding.razao_social} onChange={(e) => setOnboarding({ ...onboarding, razao_social: e.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Nome Fantasia</span>
                <input required className={fieldClass} value={onboarding.nome_fantasia} onChange={(e) => setOnboarding({ ...onboarding, nome_fantasia: e.target.value })} />
              </label>
              <label>
                <span className={labelClass}>CEP</span>
                <input required maxLength={9} className={fieldClass} value={onboarding.cep} onChange={(e) => setOnboarding({ ...onboarding, cep: e.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Cidade - UF</span>
                <input required className={fieldClass} value={`${onboarding.cidade} - ${onboarding.estado}`} onChange={(e) => setOnboarding({ ...onboarding, cidade: e.target.value })} />
              </label>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-slate-900 px-6 py-3 text-sm font-bold text-white hover:bg-slate-800 transition"
              >
                {saving ? "Salvando..." : "Salvar Dados Cadastrais"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
