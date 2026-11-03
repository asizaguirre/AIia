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

type HubTab = "onboarding" | "checklists" | "integrations" | "own-delivery" | "carriers" | "trends" | "products" | "orders";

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
    tagline: "Líder em delivery na América Latina com APIs completas para pedidos e catálogos.",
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
    merchantIdHint: "Use o UUID do campo 'ID da loja' no perfil do Portal do Parceiro. Não use o nome da loja.",
    clientIdHint: "Use o Client ID das credenciais da aplicação no Developer iFood. Não é o ID da loja.",
    secretHint: "Client Secret privado gerado na sua aplicação developer.",
    instructions: [
      "No iFood Developer, abra a aplicação aprovada para integração e copie o Client ID e o Client Secret.",
      "No Portal do Parceiro, abra Perfil da loja e copie o UUID exibido em 'ID da loja'. Esse valor é o Merchant ID.",
      "Preencha Merchant ID com o UUID da loja; Client ID e Client Secret são da aplicação Developer. O nome 'Pizzaria' não substitui o Merchant ID.",
      "Confirme que a aplicação tem acesso à loja no Portal do Parceiro e clique em 'Salvar & Autorizar iFood'."
    ]
  },
  "99FOOD": {
    id: "99FOOD",
    label: "99Food",
    tagline: "Plataforma de delivery da 99 com forte atuação regional e taxas competitivas.",
    primaryColor: "#FF8E00",
    textColor: "#ffffff",
    accentBg: "#FFF7ED",
    borderColor: "#FDBA74",
    badgeBg: "#FFEDD5",
    portalUrl: "https://food.99app.com/pt-BR/store",
    portalName: "Portal do Restaurante 99Food",
    docsUrl: "https://developer.99app.com",
    docsName: "Portal 99 Open Platform",
    merchantIdHint: "ID único do estabelecimento registrado no painel 99Food ou no contrato comercial.",
    clientIdHint: "App ID / Client ID fornecido pela 99 na aprovação da parceria de integração.",
    secretHint: "App Secret seguro emitido pela 99 Open Platform.",
    instructions: [
      "Acesse o Portal do Restaurante 99Food ou entre em contato com o suporte comercial para solicitar integração via API.",
      "Obtenha seu Store ID (Merchant ID) no painel do restaurante.",
      "Gere as chaves de API (App ID e App Secret) no portal de integração 99.",
      "Insira as credenciais abaixo e selecione a modalidade de entrega (Própria ou 99Entrega)."
    ]
  },
  RAPPI: {
    id: "RAPPI",
    label: "Rappi",
    tagline: "Superapp com alcance multinacional, entrega rápida de restaurantes e mercados.",
    primaryColor: "#FF441F",
    textColor: "#ffffff",
    accentBg: "#FFF1EE",
    borderColor: "#FCA598",
    badgeBg: "#FFE4DE",
    portalUrl: "https://partners.rappi.com",
    portalName: "Portal Rappi Partners",
    docsUrl: "https://developer.rappi.com",
    docsName: "Rappi Developer Hub",
    merchantIdHint: "Store ID no Rappi Partners ou ID da filial do restaurante.",
    clientIdHint: "API Client ID ou Username de integração gerado para seu restaurante.",
    secretHint: "Client Secret ou Bearer Token fornecido pelo painel de parceiros.",
    instructions: [
      "Faça login no Rappi Partners e acesse a seção 'Integrações de API'.",
      "Copie o Store ID correspondente à sua loja física ou virtual.",
      "Gere ou copie a API Key / Client Secret autorizada para leitura de pedidos e catálogo.",
      "Preencha as informações e clique em 'Configurar / Autorizar'."
    ]
  },
  UBER_EATS: {
    id: "UBER_EATS",
    label: "Uber Eats / Direct",
    tagline: "Logística urbana de alta escala com Uber Direct e Marketplace Uber Eats.",
    primaryColor: "#06C167",
    textColor: "#ffffff",
    accentBg: "#F0FDF4",
    borderColor: "#86EFAC",
    badgeBg: "#DCFCE7",
    portalUrl: "https://merchants.ubereats.com",
    portalName: "Uber Eats Merchant Dashboard",
    docsUrl: "https://developer.uber.com/docs/eats/introduction",
    docsName: "Uber Eats Developer Platform",
    merchantIdHint: "Store UUID exibido nas configurações da loja no Uber Merchant Dashboard.",
    clientIdHint: "Application Client ID gerado no dashboard de desenvolvedores da Uber.",
    secretHint: "Client Secret gerado na aplicação Uber Developer com escopo 'eats.store'.",
    instructions: [
      "Acesse o Uber Developer Dashboard e crie uma aplicação associada à sua organização.",
      "Adicione as permissões de delivery/eats e obtenha seu Client ID e Client Secret.",
      "No Uber Eats Merchant Dashboard, obtenha o Store UUID da loja.",
      "Cole as chaves abaixo para sincronizar produtos e receber notificações de corrida."
    ]
  },
  KEETA: {
    id: "KEETA",
    label: "Keeta",
    tagline: "Plataforma de delivery com tecnologia de ponta e foco em eficiência e baixo custo.",
    primaryColor: "#FFD000",
    textColor: "#1E293B",
    accentBg: "#FEFCE8",
    borderColor: "#FDE047",
    badgeBg: "#FEF9C3",
    portalUrl: "https://partner.keeta.com",
    portalName: "Portal Keeta Merchant",
    docsUrl: "https://developer.keeta.com",
    docsName: "Keeta Open Platform / API",
    merchantIdHint: "Shop ID fornecido no painel de lojista Keeta.",
    clientIdHint: "App Key concedido no cadastro de parceiro de software Keeta.",
    secretHint: "App Secret correspondente à sua App Key.",
    instructions: [
      "Acesse o Portal Keeta Merchant ou a Open Platform de desenvolvedor.",
      "Localize o Shop ID (ID do estabelecimento parceiro).",
      "Solicite o par de chaves App Key / App Secret com permissões de pedidos e cardápio.",
      "Salve as configurações para habilitar a operação no AlEx Grid."
    ]
  }
};

const PLATFORMS: Array<{ id: DeliveryPlatform; label: string }> = [
  { id: "IFOOD", label: "iFood" },
  { id: "99FOOD", label: "99Food" },
  { id: "RAPPI", label: "Rappi" },
  { id: "UBER_EATS", label: "Uber Eats / Direct" },
  { id: "KEETA", label: "Keeta" },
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
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 shadow-sm";
const labelClass = "mb-1 block text-xs font-semibold text-slate-700";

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
    return "A API conectada ainda não reconhece a configuração de entrega própria. Atualize/reinicie o Back-Node e recarregue o Frontend.";
  }
  return reason instanceof Error ? reason.message : fallback;
}

function integrationStatusLabel(status: string | undefined): string {
  switch (status) {
    case "ONLINE": return "Online";
    case "OFFLINE": return "Offline";
    case "SANDBOX": return "Sandbox";
    case "AUTH_ERROR": return "Erro de autenticação";
    case "PENDING_APPROVAL": return "Pendente de aprovação";
    case "NOT_IMPLEMENTED": return "Não implementado";
    default: return "Pendente";
  }
}

export const DeliveryHubView: React.FC = () => {
  const [tab, setTab] = useState<HubTab>("onboarding");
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

  const [credentials, setCredentials] = useState({
    merchant_id: "",
    client_id: "",
    client_secret: "",
    api_key: "",
    n8n_order_agent_id: "",
  });
  const [logisticsMode, setLogisticsMode] = useState<"propria" | "plataforma">("propria");
  const [loading, setLoading] = useState(true);
  const [ownDeliveryLoading, setOwnDeliveryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cepStatus, setCepStatus] = useState("");
  const cepLookupController = useRef<AbortController | null>(null);
  const authorizationPopup = useRef<Window | null>(null);
  const authorizationState = useRef<string | null>(null);
  const authorizationPlatform = useRef<string | null>(null);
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
    if (isDemoMode() || (tab !== "integrations" && tab !== "carriers")) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        if (tab === "integrations") {
          const result = await DeliveryPlatformManager.listConfiguredPlatforms();
          if (!cancelled) setPlatforms(result);
        } else {
          const result = await DeliveryPlatformManager.listDeliveryQuotes();
          if (!cancelled) setDeliveryQuotes(result);
        }
      } catch (reason) {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o estado das integrações.");
        }
      }
    };
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [tab]);

  useEffect(() => () => cepLookupController.current?.abort(), []);

  useEffect(() => {
    const saved = platforms.find((item) => item.platform === platform);
    setCredentials((current) => ({
      ...current,
      merchant_id: saved?.merchant_id || "",
      n8n_order_agent_id: saved?.n8n_order_agent_id || "",
    }));
    setLogisticsMode(saved?.logistics_mode || "propria");
  }, [platform, platforms]);

  useEffect(() => {
    const handleAuthorizationMessage = (event: MessageEvent<{
      type?: string;
      platform?: string | null;
      code?: string | null;
      state?: string | null;
      error?: string | null;
    }>) => {
      if (event.origin !== window.location.origin
          || event.source !== authorizationPopup.current
          || event.data?.type !== "delivery-platform-authorization") return;
      authorizationPopup.current = null;
      if (event.data.platform !== authorizationPlatform.current
          || event.data.state !== authorizationState.current) {
        setError("O retorno não corresponde à autorização iniciada.");
        return;
      }
      if (event.data.error || !event.data.code || !authorizationPlatform.current) {
        setError("A autorização não foi concluída.");
        return;
      }
      setSaving(true);
      setError(null);
      setNotice(null);
      void DeliveryPlatformManager.completePlatformAuthorization(
        authorizationPlatform.current,
        event.data.code,
        event.data.state || ""
      ).then(async () => {
        setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
        setNotice("Autorização concluída com sucesso.");
      }).catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Não foi possível concluir a autorização.");
      }).finally(() => {
        authorizationState.current = null;
        authorizationPlatform.current = null;
        setSaving(false);
      });
    };
    window.addEventListener("message", handleAuthorizationMessage);
    return () => window.removeEventListener("message", handleAuthorizationMessage);
  }, []);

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
            if (!cancelled) {
              setError(ownDeliveryRequestError(reason, "Não foi possível carregar a configuração de entrega própria."));
            }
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
          if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar as cotações.");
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
        setNotice("Modo demonstração: nenhuma API externa foi chamada e nenhum catálogo foi publicado.");
        return;
      }
      const res = await DeliveryPlatformManager.publishToAllPlatforms();
      const unsupported = Object.entries(res.platform_details)
        .filter(([, details]) => details.status === "NOT_IMPLEMENTED")
        .map(([name]) => name);
      const unsupportedNotice = unsupported.length
        ? ` Sem adaptador e sem envio real: ${unsupported.join(", ")}.`
        : "";
      setNotice(`Catálogo enviado a ${res.synced_platforms} de ${res.total_platforms} plataformas cadastradas.${unsupportedNotice}`);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao sincronizar plataformas.");
    } finally {
      setSyncingAll(false);
    }
  };

  const saveOnboarding = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode()) {
      setError("Modo demonstração: os dados não são enviados nem salvos no Back-Node.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.saveOnboarding(onboarding);
      setNotice("Cadastro empresarial salvo no Back-Node e associado ao tenant ativo.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar o cadastro empresarial.");
    } finally {
      setSaving(false);
    }
  };

  const saveOwnDelivery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode()) {
      setError("Modo demonstração: configurações de entrega própria não são persistidas.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await DeliveryPlatformManager.saveOwnDeliverySettings(ownDelivery);
      setOwnDelivery(saved);
      setNotice("Configuração de entrega própria salva para este negócio.");
    } catch (reason) {
      setError(ownDeliveryRequestError(reason, "Não foi possível salvar a entrega própria."));
    } finally {
      setSaving(false);
    }
  };

  const savePlatform = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode()) {
      setError("Modo demonstração: as credenciais não são persistidas.");
      return;
    }
    const alreadyConfigured = platforms.some((item) => item.platform === platform);
    if (!credentials.client_id.trim() && !credentials.client_secret.trim() && !credentials.api_key.trim() && !alreadyConfigured) {
      setError("Informe ao menos uma credencial para configurar a integração.");
      return;
    }
    const popup = window.open("about:blank", "delivery-platform-authorization", "popup,width=560,height=760");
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
      setCredentials((current) => ({ ...current, client_secret: "", api_key: "" }));
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      const redirect = new URL("/", window.location.origin);
      redirect.searchParams.set("delivery_auth_callback", "1");
      redirect.searchParams.set("platform", platform);
      const authorization = await DeliveryPlatformManager.startPlatformAuthorization(platform, redirect.toString());
      if (authorization.authorization_url) {
        if (!popup) {
          throw new Error("Permita janelas pop-up para concluir a autorização.");
        }
        authorizationState.current = authorization.state || null;
        authorizationPlatform.current = platform;
        authorizationPopup.current = popup;
        popup.location.replace(authorization.authorization_url);
        popup.focus();
        setNotice("Conclua a autorização na janela aberta.");
      } else {
        popup?.close();
        setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
        setNotice("Integração configurada e autorização concluída.");
      }
    } catch (reason) {
      popup?.close();
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar a integração.");
    } finally {
      setSaving(false);
    }
  };

  const syncCurrentPlatform = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: a sincronização não está disponível.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.syncCatalog(platform);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      setNotice("Sincronização concluída.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível sincronizar a integração.");
    } finally {
      setSaving(false);
    }
  };

  const savedConfig = platforms.find((item) => item.platform === platform);
  const ownDeliveryPreview = ownDelivery.active
    ? ownPreviewDistance > ownDelivery.maxDistanceKm
      ? null
      : ownDelivery.freeDeliveryMinTotal !== null
          && ownPreviewOrderTotal >= ownDelivery.freeDeliveryMinTotal
        ? 0
        : Math.round((ownDelivery.baseFee + ownDelivery.feePerKm * ownPreviewDistance) * 100) / 100
    : null;

  const updateOnboarding = <K extends keyof DeliveryOnboardingPayload>(
    key: K,
    value: DeliveryOnboardingPayload[K]
  ) => setOnboarding((current) => ({ ...current, [key]: value }));

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 bg-white p-6 rounded-2xl shadow-sm md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200">
              Painel Central de Delivery
            </span>
            {isDemoMode() && (
              <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                🧪 Modo Demo
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Interoperabilidade & Canais de Entrega</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cadastre todas as plataformas, otimize o custo de frete e replique automaticamente o catálogo via RAG.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => void handleSyncAll()}
            disabled={syncingAll}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {syncingAll ? "Publicando em Todas..." : "🚀 Publicar em Todas as Plataformas"}
          </button>
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? "Atualizando…" : "Atualizar"}
          </button>
        </div>
      </header>

      {/* Navegação por abas com design limpo e acessível */}
      <nav aria-label="Seções de delivery" className="my-6 flex gap-2 overflow-x-auto pb-1">
        {([
          ["onboarding", "🏢 Cadastro Empresarial"],
          ["integrations", "🔌 Plataformas & APIs"],
          ["own-delivery", "🛵 Entrega Própria"],
          ["carriers", "🧾 Cotação em Tempo Real"],
          ["trends", "📈 Tendências de Mercado (RAG)"],
          ["checklists", "📋 Requisitos Oficiais"],
          ["products", "🍔 Produtos & Catálogo"],
          ["orders", "📦 Pedidos ao Vivo"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => id === "orders" ? AppStore.setView("orders_kanban") : setTab(id)}
            className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
              tab === id
                ? "bg-indigo-600 text-white shadow"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 shadow-sm">{error}</div>}
      {notice && <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 shadow-sm">{notice}</div>}

      {/* ABA 1: ONBOARDING */}
      {!loading && tab === "onboarding" && (
        <form onSubmit={saveOnboarding} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">Cadastro do Estabelecimento para Parcerias</h2>
            <p className="mt-1 text-sm text-slate-500">Organize os dados do estabelecimento; acesso e homologação são feitos separadamente com cada parceiro.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className={labelClass}>CNPJ</span><input required maxLength={18} className={fieldClass} value={onboarding.cnpj} onChange={(e) => updateOnboarding("cnpj", formatCnpj(e.target.value))} /></label>
            <label><span className={labelClass}>CNAE Principal</span><input required className={fieldClass} value={onboarding.cnae} onChange={(e) => updateOnboarding("cnae", e.target.value)} /></label>
            <label><span className={labelClass}>Vertical do Negócio</span><select className={fieldClass} value={onboarding.vertical} onChange={(e) => updateOnboarding("vertical", e.target.value as DeliveryOnboardingPayload["vertical"])}><option value="alimentacao">Alimentação & Restaurante</option><option value="mercado">Mercado & Mercearia</option><option value="farmacia">Farmácia</option><option value="pet">Pet Shop</option><option value="conveniencia">Conveniência</option></select></label>
            <label><span className={labelClass}>Razão Social</span><input required className={fieldClass} value={onboarding.razao_social} onChange={(e) => updateOnboarding("razao_social", e.target.value)} /></label>
            <label><span className={labelClass}>Nome Fantasia</span><input required className={fieldClass} value={onboarding.nome_fantasia} onChange={(e) => updateOnboarding("nome_fantasia", e.target.value)} /></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 border-t border-slate-100 pt-4">
            <label><span className={labelClass}>Código do Banco</span><input required className={fieldClass} value={onboarding.banco_codigo} onChange={(e) => updateOnboarding("banco_codigo", e.target.value)} /></label>
            <label><span className={labelClass}>Agência</span><input required className={fieldClass} value={onboarding.banco_agencia} onChange={(e) => updateOnboarding("banco_agencia", e.target.value)} /></label>
            <label><span className={labelClass}>Conta Corrente PJ</span><input required className={fieldClass} value={onboarding.banco_conta} onChange={(e) => updateOnboarding("banco_conta", e.target.value)} /></label>
            <label><span className={labelClass}>Chave PIX</span><input className={fieldClass} value={onboarding.pix || ""} onChange={(e) => updateOnboarding("pix", e.target.value)} /></label>
            <label><span className={labelClass}>Raio de Atendimento (km)</span><input required type="number" step="0.5" className={fieldClass} value={onboarding.raio_km || ""} onChange={(e) => updateOnboarding("raio_km", Number(e.target.value))} /></label>
            <label><span className={labelClass}>CEP da Loja</span><input required maxLength={9} className={fieldClass} value={onboarding.cep} onChange={(e) => updateOnboarding("cep", e.target.value)} /></label>
            <label><span className={labelClass}>Logradouro</span><input required className={fieldClass} value={onboarding.logradouro} onChange={(e) => updateOnboarding("logradouro", e.target.value)} /></label>
            <label><span className={labelClass}>Número</span><input required className={fieldClass} value={onboarding.numero} onChange={(e) => updateOnboarding("numero", e.target.value)} /></label>
            <label><span className={labelClass}>Bairro</span><input required className={fieldClass} value={onboarding.bairro} onChange={(e) => updateOnboarding("bairro", e.target.value)} /></label>
            <label><span className={labelClass}>Cidade</span><input required className={fieldClass} value={onboarding.cidade} onChange={(e) => updateOnboarding("cidade", e.target.value)} /></label>
            <label><span className={labelClass}>Estado (UF)</span><input required maxLength={2} className={fieldClass} value={onboarding.estado} onChange={(e) => updateOnboarding("estado", e.target.value.toUpperCase())} /></label>
            <label><span className={labelClass}>Responsável Legal</span><input required className={fieldClass} value={onboarding.responsavel_nome} onChange={(e) => updateOnboarding("responsavel_nome", e.target.value)} /></label>
            <label><span className={labelClass}>CPF do Responsável</span><input required maxLength={14} className={fieldClass} value={onboarding.responsavel_cpf} onChange={(e) => updateOnboarding("responsavel_cpf", formatCpf(e.target.value))} /></label>
          </div>
          <div className="flex justify-end pt-4"><button disabled={saving} className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition">{saving ? "Salvando…" : "Salvar Dados Cadastrais"}</button></div>
        </form>
      )}

      {/* ABA 2: INTEGRAÇÕES */}
      {!loading && tab === "integrations" && (() => {
        const currentPartner = PARTNER_DETAILS[platform] || PARTNER_DETAILS.IFOOD;

        return (
          <div className="space-y-6">
            {/* Seletor visual de parceiros caracterizado pela cor de cada um */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {PLATFORMS.map((item) => {
                const isSelected = platform === item.id;
                const savedPlatform = platforms.find((config) => config.platform === item.id);
                const isConfigured = Boolean(savedPlatform);
                const meta = PARTNER_DETAILS[item.id];
                const activeColor = meta?.primaryColor || "#4F46E5";

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPlatform(item.id)}
                    style={{
                      borderColor: isSelected ? activeColor : undefined,
                      boxShadow: isSelected ? `0 0 0 3px ${activeColor}25` : undefined,
                      backgroundColor: isSelected ? meta?.accentBg : "#ffffff",
                    }}
                    className={"group flex flex-col items-center justify-center rounded-2xl border-2 p-4 shadow-sm transition hover:scale-[1.02] " + (!isSelected ? "border-slate-200 hover:border-slate-300" : "")}
                  >
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-xl font-black text-lg shadow-md transition group-hover:rotate-3"
                      style={{
                        backgroundColor: activeColor,
                        color: meta?.textColor || "#ffffff",
                      }}
                    >
                      {item.label.charAt(0)}
                    </div>
                    <span className="mt-2.5 text-sm font-bold text-slate-800">{item.label}</span>
                    <span
                      className={"mt-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold " + (isDemoMode() ? "border-amber-200 bg-amber-50 text-amber-800" : isConfigured ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-500")}
                    >
                      {isDemoMode()
                        ? "Demonstração"
                        : savedPlatform
                          ? integrationStatusLabel(savedPlatform.health_status || savedPlatform.status)
                          : "Não configurado"}
                    </span>
                  </button>
                );
              })}
            </div>

            {isDemoMode() && (
              <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Modo demonstração: configurações e operações são apenas ilustrativas.
              </div>
            )}

            {/* Guia & Links Oficiais de Configuração da Plataforma Selecionada */}
            <div
              className="rounded-2xl border-2 p-5 sm:p-6 shadow-sm transition-all"
              style={{
                borderColor: currentPartner.borderColor,
                backgroundColor: currentPartner.accentBg,
              }}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4" style={{ borderColor: `${currentPartner.primaryColor}30` }}>
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-xl font-bold shadow-sm text-base"
                    style={{ backgroundColor: currentPartner.primaryColor, color: currentPartner.textColor }}
                  >
                    {currentPartner.label.charAt(0)}
                  </span>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      Como configurar e autorizar o {currentPartner.label}
                    </h3>
                    <p className="text-xs text-slate-600">{currentPartner.tagline}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={currentPartner.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition hover:bg-slate-50 border border-slate-200 text-slate-800"
                  >
                    🏢 {currentPartner.portalName} ↗
                  </a>
                  <a
                    href={currentPartner.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-bold shadow-sm transition hover:bg-slate-50 border border-slate-200 text-slate-800"
                  >
                    📖 {currentPartner.docsName} ↗
                  </a>
                  {currentPartner.activationUrl && (
                    <a
                      href={currentPartner.activationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold shadow-sm transition hover:opacity-95 text-white"
                      style={{ backgroundColor: currentPartner.primaryColor }}
                    >
                      🔑 {currentPartner.activationName} ↗
                    </a>
                  )}
                </div>
              </div>

              {/* Instruções passo a passo rápidas */}
              <div className="mt-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Passo a passo rápido:</span>
                <ol className="mt-2 grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
                  {currentPartner.instructions.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2 rounded-xl bg-white/80 p-2.5 border border-white shadow-xs">
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white"
                        style={{ backgroundColor: currentPartner.primaryColor }}
                      >
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Formulário de Credenciais com Dicas Dinâmicas por Parceiro */}
            <form onSubmit={savePlatform} className="space-y-5 rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: currentPartner.primaryColor }}
                    />
                    <h2 className="text-lg font-bold text-slate-900">
                      Credenciais: {currentPartner.label}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    Insira as chaves obtidas no portal oficial. Elas são criptografadas com segurança no AlEx Grid.
                  </p>
                </div>
                {savedConfig && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                    {isDemoMode() ? "Estado ilustrativo" : integrationStatusLabel(savedConfig.health_status || savedConfig.status)}
                  </span>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label>
                  <span className={labelClass}>Merchant ID / ID da Loja (UUID do Portal do Parceiro)</span>
                  <input
                    placeholder="Identificador da loja"
                    className={fieldClass}
                    value={credentials.merchant_id}
                    onChange={(event) => setCredentials({ ...credentials, merchant_id: event.target.value })}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">
                    💡 {currentPartner.merchantIdHint}
                  </span>
                </label>

                <label>
                  <span className={labelClass}>Application ID / Client ID (credencial do Developer)</span>
                  <input
                    placeholder="Identificador da aplicação"
                    className={fieldClass}
                    value={credentials.client_id}
                    onChange={(event) => setCredentials({ ...credentials, client_id: event.target.value })}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">
                    💡 {currentPartner.clientIdHint}
                  </span>
                </label>

                <label>
                  <span className={labelClass}>Client Secret</span>
                  <input
                    type="password"
                    placeholder="••••••••••••••••"
                    className={fieldClass}
                    value={credentials.client_secret}
                    onChange={(event) => setCredentials({ ...credentials, client_secret: event.target.value })}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">
                    💡 {currentPartner.secretHint}
                  </span>
                </label>

                <label>
                  <span className={labelClass}>API Key / Token (opcional)</span>
                  <input
                    type="password"
                    placeholder="••••••••••••••••"
                    className={fieldClass}
                    value={credentials.api_key}
                    onChange={(event) => setCredentials({ ...credentials, api_key: event.target.value })}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">
                    Utilizado caso a plataforma forneça Bearer Token ou token permanente adicional.
                  </span>
                </label>

                <label className="sm:col-span-2">
                  <span className={labelClass}>Agente n8n de Pedidos (opcional)</span>
                  <select className={fieldClass} value={credentials.n8n_order_agent_id} onChange={(event) => setCredentials({ ...credentials, n8n_order_agent_id: event.target.value })}>
                    <option value="">Nenhum agente vinculado</option>
                    {agents.map((agent) => <option key={agent.agent_id} value={agent.agent_id}>{agent.name}</option>)}
                  </select>
                </label>

                <label className="sm:col-span-2">
                  <span className={labelClass}>Modalidade logística</span>
                  <select className={fieldClass} value={logisticsMode} onChange={(event) => setLogisticsMode(event.target.value as "propria" | "plataforma")}>
                    <option value="propria">Entrega própria (seus entregadores)</option>
                    <option value="plataforma">Entrega pela plataforma parceira ({currentPartner.label})</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => void syncCurrentPlatform()}
                  disabled={saving || !savedConfig || isDemoMode()}
                  className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {saving ? "Aguarde…" : `Sincronizar cardápio no ${currentPartner.label}`}
                </button>
                <button
                  disabled={saving || isDemoMode()}
                  style={{
                    backgroundColor: currentPartner.primaryColor,
                    color: currentPartner.textColor,
                  }}
                  className="rounded-xl px-6 py-2.5 text-sm font-bold shadow-sm hover:opacity-95 disabled:opacity-50 transition"
                >
                  {saving ? "Configurando…" : `Salvar & Autorizar ${currentPartner.label}`}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ABA 3: ENTREGA PRÓPRIA */}
      {!loading && tab === "own-delivery" && (
        <form onSubmit={saveOwnDelivery} className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">Configuração da Entrega Própria</h2>
            <p className="mt-1 text-sm text-slate-600">
              Configure cobertura, tarifa e prazo dos entregadores do estabelecimento. Os dados ficam isolados por negócio.
            </p>
          </div>
          {isDemoMode() && (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              Modo demonstração: a configuração é apenas ilustrativa e não será salva.
            </div>
          )}
          {ownDeliveryLoading ? (
            <p className="text-sm text-slate-500">Carregando configuração…</p>
          ) : (
            <>
              <label className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <input
                  type="checkbox"
                  checked={ownDelivery.active}
                  onChange={(event) => setOwnDelivery((current) => ({ ...current, active: event.target.checked }))}
                />
                <span>
                  <strong className="block text-sm text-slate-900">Entrega própria ativa</strong>
                  <span className="text-xs text-slate-600">Desative para suspender esta modalidade sem apagar as tarifas.</span>
                </span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label>
                  <span className={labelClass}>Raio máximo (km)</span>
                  <input
                    required min="0.1" max="200" step="0.1" type="number" className={fieldClass}
                    value={ownDelivery.maxDistanceKm}
                    onChange={(event) => setOwnDelivery((current) => ({ ...current, maxDistanceKm: Number(event.target.value) }))}
                  />
                </label>
                <label>
                  <span className={labelClass}>Taxa base (R$)</span>
                  <input
                    required min="0" step="0.01" type="number" className={fieldClass}
                    value={ownDelivery.baseFee}
                    onChange={(event) => setOwnDelivery((current) => ({ ...current, baseFee: Number(event.target.value) }))}
                  />
                </label>
                <label>
                  <span className={labelClass}>Adicional por km (R$)</span>
                  <input
                    required min="0" step="0.01" type="number" className={fieldClass}
                    value={ownDelivery.feePerKm}
                    onChange={(event) => setOwnDelivery((current) => ({ ...current, feePerKm: Number(event.target.value) }))}
                  />
                </label>
                <label>
                  <span className={labelClass}>Frete grátis a partir de (R$)</span>
                  <input
                    min="0" step="0.01" type="number" className={fieldClass}
                    value={ownDelivery.freeDeliveryMinTotal ?? ""}
                    onChange={(event) => setOwnDelivery((current) => ({
                      ...current,
                      freeDeliveryMinTotal: event.target.value === "" ? null : Number(event.target.value),
                    }))}
                  />
                  <span className="mt-1 block text-[11px] text-slate-500">Deixe vazio para não oferecer frete grátis por valor mínimo.</span>
                </label>
                <label>
                  <span className={labelClass}>Prazo mínimo (minutos)</span>
                  <input
                    required min="1" max="720" step="1" type="number" className={fieldClass}
                    value={ownDelivery.minDeliveryTimeMin}
                    onChange={(event) => setOwnDelivery((current) => ({ ...current, minDeliveryTimeMin: Number(event.target.value) }))}
                  />
                </label>
                <label>
                  <span className={labelClass}>Prazo máximo (minutos)</span>
                  <input
                    required min={ownDelivery.minDeliveryTimeMin} max="720" step="1" type="number" className={fieldClass}
                    value={ownDelivery.maxDeliveryTimeMin}
                    onChange={(event) => setOwnDelivery((current) => ({ ...current, maxDeliveryTimeMin: Number(event.target.value) }))}
                  />
                </label>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                <h3 className="text-sm font-bold text-indigo-950">Prévia da taxa da entrega própria</h3>
                <p className="mt-1 text-xs text-indigo-900">
                  Simulação da regra local configurada; não é cotação de um operador externo.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className={labelClass}>Distância (km)</span>
                    <input
                      min="0" step="0.1" type="number" className={fieldClass}
                      value={ownPreviewDistance}
                      onChange={(event) => setOwnPreviewDistance(Number(event.target.value))}
                    />
                  </label>
                  <label>
                    <span className={labelClass}>Valor do pedido (R$)</span>
                    <input
                      min="0" step="0.01" type="number" className={fieldClass}
                      value={ownPreviewOrderTotal}
                      onChange={(event) => setOwnPreviewOrderTotal(Number(event.target.value))}
                    />
                  </label>
                </div>
                <p className="mt-3 text-sm font-semibold text-indigo-950">
                  {!ownDelivery.active
                    ? "Ative a entrega própria para calcular uma prévia."
                    : ownDeliveryPreview === null
                      ? `Fora da área de atendimento (máximo ${ownDelivery.maxDistanceKm} km).`
                      : `Taxa calculada: R$ ${ownDeliveryPreview.toFixed(2)}`}
                </p>
              </div>
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={saving || ownDeliveryLoading || isDemoMode()}
                  className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? "Salvando…" : "Salvar entrega própria"}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* ABA 4: COTAÇÃO DE ENTREGADORES EM TEMPO REAL */}
      {!loading && tab === "carriers" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Cotações de entrega</h2>
              <p className="text-sm text-slate-600">Somente valores retornados por APIs oficiais são exibidos.</p>
            </div>
            <button
              type="button"
              onClick={() => void DeliveryPlatformManager.listDeliveryQuotes()
                .then(setDeliveryQuotes)
                .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Não foi possível atualizar as cotações."))}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Atualizar
            </button>
          </div>
          {isDemoMode() && (
            <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Cotações reais indisponíveis no modo demonstração.
            </p>
          )}
          {deliveryQuotes.length === 0 && !isDemoMode() && (
            <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              Nenhuma integração ativa para consultar.
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {deliveryQuotes.map((quote) => {
              const label = PLATFORMS.find((item) => item.id === quote.platform)?.label || quote.platform;
              return (
                <article key={quote.platform} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-slate-900">{label}</h3>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {integrationStatusLabel(quote.integration_status)}
                    </span>
                  </div>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Custo de entrega</dt>
                      <dd className="font-semibold text-slate-900">
                        {quote.delivery_fee === null
                          ? "Cotação não disponível via API oficial"
                          : new Intl.NumberFormat("pt-BR", { style: "currency", currency: quote.currency }).format(quote.delivery_fee)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Tempo estimado</dt>
                      <dd className="font-medium text-slate-800">
                        {quote.estimated_minutes === null ? "Não informado" : `${quote.estimated_minutes} min`}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">{quote.message}</p>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ABA 4: TENDÊNCIAS DE MERCADO E RAG */}
      {!loading && tab === "trends" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="border-b border-slate-100 pb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200">
                Inteligência Comercial & RAG
              </span>
              <h2 className="mt-2 text-lg font-bold text-slate-900">Produtos com Maior Busca no Comércio Parceiro</h2>
              <p className="text-sm text-slate-500">
                Os agentes de IA analisam as tendências disponíveis nas plataformas conectadas para identificar itens em destaque.
              </p>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {marketTrends.map((trend, i) => (
                <div key={i} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                      Plataforma: {trend.platform}
                    </span>
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      +{trend.trending_growth_pct}% de busca
                    </span>
                  </div>
                  <h4 className="mt-3 font-bold text-slate-900">{trend.keyword}</h4>
                  <p className="text-xs text-slate-600">Categoria: {trend.product_category}</p>
                  <div className="mt-3 rounded-xl bg-white p-3 border border-slate-200 text-xs text-indigo-900">
                    💡 <strong>Ação Recomendada:</strong> {trend.recommended_action}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ABA 5: CHECKLISTS */}
      {!loading && tab === "checklists" && (
        <div className="grid gap-6 md:grid-cols-2">
          {checklists.map((guide) => (
            <article key={guide.platform} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-bold text-slate-900">{guide.platform_name || guide.platform}</h2>
                <div className="flex gap-2 text-xs">
                  {guide.partner_portal_url && <a className="text-indigo-600 underline font-semibold" href={guide.partner_portal_url} target="_blank" rel="noopener noreferrer">Portal ↗</a>}
                  {guide.api_docs_url && <a className="text-indigo-600 underline font-semibold" href={guide.api_docs_url} target="_blank" rel="noopener noreferrer">Docs ↗</a>}
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-600"><strong>CNAE Exigido:</strong> {guide.cnae_required}</p>
              <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-400">Requisitos e Documentos</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-700">{guide.required_documents?.map((item) => <li key={item}>{item}</li>)}</ul>
              <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-400">Opções Logísticas</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-700">{guide.logistics_options?.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          ))}
        </div>
      )}

      {/* ABA 6: PRODUTOS & CATÁLOGO */}
      {!loading && tab === "products" && <DeliveryCatalogView />}
    </section>
  );
};
