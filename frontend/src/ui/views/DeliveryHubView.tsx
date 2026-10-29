import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppStore } from "../../core/state/AppStore";
import {
  ConfiguredDeliveryPlatform,
  DeliveryChecklist,
  DeliveryOnboardingPayload,
  DeliveryPlatform,
  DeliveryPlatformManager,
  IfoodAuthorizationRequest,
  IfoodConnectionTest,
  IfoodMerchant,
  MarketTrend,
  OwnDeliverySettings,
  PlatformConfigPayload,
  UberEatsAuthorizationStart,
  UberEatsAuthorizedStore,
  UberEatsConnectionTest,
} from "../../modules/delivery/DeliveryPlatformManager";
import { TenantAgent, TenantAgentsManager } from "../../modules/agents/TenantAgentsManager";
import { DeliveryCatalogView } from "./DeliveryCatalogView";
import { MOCK_PLATFORMS, MOCK_TRENDS, MOCK_CHECKLISTS, isDemoMode, getPlatformAccessInfo } from "../../modules/delivery/DeliveryMockService";

type HubTab = "onboarding" | "checklists" | "integrations" | "own-delivery" | "carriers" | "trends" | "products" | "orders";

const PLATFORMS: Array<{ id: DeliveryPlatform; label: string; color: string; badgeBg: string; border: string }> = [
  { id: "IFOOD", label: "iFood", color: "#ea1d2c", badgeBg: "bg-red-50 text-red-700 border-red-200", border: "border-red-400" },
  { id: "99FOOD", label: "99Food", color: "#eab308", badgeBg: "bg-amber-50 text-amber-800 border-amber-300", border: "border-amber-400" },
  { id: "RAPPI", label: "Rappi", color: "#f97316", badgeBg: "bg-orange-50 text-orange-800 border-orange-200", border: "border-orange-400" },
  { id: "UBER_EATS", label: "Uber Eats / Direct", color: "#10b981", badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-200", border: "border-emerald-400" },
  { id: "KEETA", label: "Keeta", color: "#8b5cf6", badgeBg: "bg-purple-50 text-purple-800 border-purple-200", border: "border-purple-400" },
];

const UBER_WEEKDAYS = [
  { id: "monday", label: "Segunda-feira" },
  { id: "tuesday", label: "Terça-feira" },
  { id: "wednesday", label: "Quarta-feira" },
  { id: "thursday", label: "Quinta-feira" },
  { id: "friday", label: "Sexta-feira" },
  { id: "saturday", label: "Sábado" },
  { id: "sunday", label: "Domingo" },
] as const;

type UberDayHours = { closed: boolean; start_time: string; end_time: string };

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

export const DeliveryHubView: React.FC = () => {
  const [tab, setTab] = useState<HubTab>("onboarding");
  const [onboarding, setOnboarding] = useState<DeliveryOnboardingPayload>(EMPTY_ONBOARDING);
  const [platforms, setPlatforms] = useState<ConfiguredDeliveryPlatform[]>([]);
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [checklists, setChecklists] = useState<DeliveryChecklist[]>([]);
  const [platform, setPlatform] = useState<DeliveryPlatform>("IFOOD");
  const [ownDelivery, setOwnDelivery] = useState<OwnDeliverySettings>(EMPTY_OWN_DELIVERY);
  const [ownPreviewDistance, setOwnPreviewDistance] = useState(3.5);
  const [ownPreviewOrderTotal, setOwnPreviewOrderTotal] = useState(50);
  const [marketTrends, setMarketTrends] = useState<MarketTrend[]>([]);
  const [syncingAll, setSyncingAll] = useState(false);

  const [credentials, setCredentials] = useState({
    merchant_id: "",
    client_id: "",
    client_secret: "",
    api_key: "",
    n8n_order_agent_id: "",
  });
  const [loading, setLoading] = useState(true);
  const [ownDeliveryLoading, setOwnDeliveryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cepStatus, setCepStatus] = useState("");
  const cepLookupController = useRef<AbortController | null>(null);
  const [ifoodAuthorization, setIfoodAuthorization] = useState<IfoodAuthorizationRequest | null>(null);
  const [ifoodAuthorizationCode, setIfoodAuthorizationCode] = useState("");
  const [ifoodTest, setIfoodTest] = useState<IfoodConnectionTest | null>(null);
  const [ifoodMerchants, setIfoodMerchants] = useState<IfoodMerchant[]>([]);
  const [selectedIfoodMerchant, setSelectedIfoodMerchant] = useState("");
  const [uberEatsConnection, setUberEatsConnection] = useState<UberEatsConnectionTest | null>(null);
  const [uberAuthorization, setUberAuthorization] = useState<UberEatsAuthorizationStart | null>(null);
  const [uberStores, setUberStores] = useState<UberEatsAuthorizedStore[]>([]);
  const [selectedUberStore, setSelectedUberStore] = useState("");
  const uberAuthorizationPopup = useRef<Window | null>(null);
  const [uberHours, setUberHours] = useState<Record<(typeof UBER_WEEKDAYS)[number]["id"], UberDayHours>>(() =>
    Object.fromEntries(UBER_WEEKDAYS.map(({ id }) => [id, {
      closed: true,
      start_time: "09:00",
      end_time: "22:00",
    }])) as Record<(typeof UBER_WEEKDAYS)[number]["id"], UberDayHours>
  );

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

  useEffect(() => () => cepLookupController.current?.abort(), []);

  useEffect(() => {
    const saved = platforms.find((item) => item.platform === platform);
    setCredentials((current) => ({
      ...current,
      merchant_id: saved?.merchant_id || "",
      n8n_order_agent_id: saved?.n8n_order_agent_id || "",
    }));
    setSelectedIfoodMerchant(saved?.merchant_id || "");
    if (platform === "IFOOD" && saved && !isDemoMode()) {
      DeliveryPlatformManager.listIfoodMerchants()
        .then((merchants) => {
          setIfoodMerchants(merchants);
          setSelectedIfoodMerchant(merchants.some((merchant) => merchant.merchant_id === saved.merchant_id)
            ? saved.merchant_id
            : "");
        })
        .catch(() => {
          setIfoodMerchants([]);
        });
    } else if (platform === "IFOOD") {
      setIfoodMerchants([]);
    }
    if (platform === "UBER_EATS") {
      const savedAvailability = new Map(
        (saved?.service_availability || []).map((day) => [day.day_of_week, day.time_periods[0]])
      );
      setUberHours(Object.fromEntries(UBER_WEEKDAYS.map(({ id }) => {
        const period = savedAvailability.get(id);
        return [id, {
          closed: !period,
          start_time: period?.start_time || "09:00",
          end_time: period?.end_time || "22:00",
        }];
      })) as Record<(typeof UBER_WEEKDAYS)[number]["id"], UberDayHours>);
      if (saved) {
        DeliveryPlatformManager.listUberEatsAuthorizedStores()
          .then((stores) => {
            setUberStores(stores);
            setSelectedUberStore(stores.some((store) => store.store_id === saved.merchant_id)
              ? saved.merchant_id
              : "");
          })
          .catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : "Não foi possível carregar as lojas autorizadas Uber Eats.");
          });
      } else {
        setUberStores([]);
        setSelectedUberStore("");
      }
    }
  }, [platform, platforms]);

  useEffect(() => {
    const handleUberOAuthMessage = (event: MessageEvent<{
      type?: string;
      code?: string | null;
      state?: string | null;
      error?: string | null;
    }>) => {
      if (event.origin !== window.location.origin
          || event.source !== uberAuthorizationPopup.current
          || event.data?.type !== "alex-grid:uber-eats-oauth") return;
      uberAuthorizationPopup.current = null;
      const callbackState = event.data.state || "";
      if (!uberAuthorization || callbackState !== uberAuthorization.state) {
        setError("O state do retorno Uber Eats não corresponde à autorização iniciada.");
        return;
      }
      if (event.data.error) {
        setError(`A autorização Uber Eats não foi concedida: ${event.data.error}.`);
        return;
      }
      if (!event.data.code) {
        setError("A Uber Eats retornou sem um código de autorização.");
        return;
      }
      setSaving(true);
      setError(null);
      setNotice(null);
      void DeliveryPlatformManager.completeUberEatsAuthorization(event.data.code, callbackState)
        .then(async (stores) => {
          setUberStores(stores);
          setSelectedUberStore("");
          setUberAuthorization(null);
          setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
          setNotice(`Autorização concluída. ${stores.length} loja(s) disponível(is); selecione a loja para vincular.`);
        })
        .catch((reason: unknown) => {
          setError(reason instanceof Error ? reason.message : "Não foi possível concluir a autorização Uber Eats.");
        })
        .finally(() => setSaving(false));
    };
    window.addEventListener("message", handleUberOAuthMessage);
    return () => window.removeEventListener("message", handleUberOAuthMessage);
  }, [uberAuthorization]);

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
      setError("Modo demonstração: nenhuma credencial é salva e nenhuma plataforma é conectada.");
      return;
    }
    if (platform === "IFOOD" && (!credentials.client_id.trim() || !credentials.client_secret.trim())) {
      setError("Para configurar o iFood, informe o Client ID e o Client Secret da aplicação distribuída.");
      return;
    }
    const alreadyConfigured = platforms.some((item) => item.platform === platform);
    if (platform === "UBER_EATS"
      && (!credentials.client_id.trim() || (!credentials.client_secret && !alreadyConfigured))) {
      setError("Para configurar o Uber Eats, informe o Application ID e o Client Secret. Depois do primeiro salvamento, o segredo fica protegido no Back-Node.");
      return;
    }
    if (!credentials.client_id.trim() && !credentials.client_secret.trim() && !credentials.api_key.trim()) {
      setError("Informe pelo menos uma credencial de API ou sandbox antes de salvar.");
      return;
    }
    if (platform === "UBER_EATS" && UBER_WEEKDAYS.some(({ id }) => {
      const hours = uberHours[id];
      return !hours.closed && hours.start_time >= hours.end_time;
    })) {
      setError("Em cada dia aberto, o encerramento deve ser posterior à abertura.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const config: PlatformConfigPayload = {
      platform,
      merchant_id: credentials.merchant_id.trim(),
      logistics_mode: "propria",
      n8n_order_agent_id: credentials.n8n_order_agent_id || undefined,
      ...(credentials.client_id.trim() ? { client_id: credentials.client_id.trim() } : {}),
      ...(credentials.client_secret ? { client_secret: credentials.client_secret } : {}),
      ...(credentials.api_key ? { api_key: credentials.api_key } : {}),
      ...(platform === "UBER_EATS" && UBER_WEEKDAYS.some(({ id }) => !uberHours[id].closed)
        ? {
            service_availability: UBER_WEEKDAYS
              .filter(({ id }) => !uberHours[id].closed)
              .map(({ id }) => ({
                day_of_week: id,
                time_periods: [{
                  start_time: uberHours[id].start_time,
                  end_time: uberHours[id].end_time,
                }],
              })),
          }
        : {}),
    };
    try {
      await DeliveryPlatformManager.configurePlatform(config);
      setCredentials((current) => ({ ...current, client_secret: "", api_key: "" }));

      // Se for iFood e tiver credenciais salvas, autentica automaticamente via Centralized Flow (client_credentials)
      if (platform === "IFOOD") {
        try {
          const authRes = await DeliveryPlatformManager.authenticateIfoodCentralized();
          setNotice(`Configuração ${platform} salva e autenticada com sucesso! Token iFood (validade 6h) gerado via client_credentials.`);
        } catch (authErr) {
          setNotice(`Configuração ${platform} salva. Clique no botão de autenticação centralizada caso deseje validar o token imediatamente.`);
        }
      } else {
        setNotice(`Configuração ${platform} salva com sucesso em modo seguro.`);
      }

      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a integração.");
    } finally {
      setSaving(false);
    }
  };

  const handleCentralizedAuth = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: autenticação real do iFood está desativada.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await DeliveryPlatformManager.authenticateIfoodCentralized();
      try {
        const merchants = await DeliveryPlatformManager.listIfoodMerchants();
        setIfoodMerchants(merchants);
        setSelectedIfoodMerchant(merchants.some((merchant) => merchant.merchant_id === credentials.merchant_id)
          ? credentials.merchant_id
          : "");
        setNotice(`${res.message} Selecione a loja autorizada para vincular.`);
      } catch {
        setIfoodMerchants([]);
        setNotice(`${res.message} A lista de lojas ainda não pôde ser carregada.`);
      }
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na autenticação centralizada.");
    } finally {
      setSaving(false);
    }
  };

  const testUberEatsConnection = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: a API real do Uber Eats está desativada.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.testUberEatsConnection();
      setUberEatsConnection(result);
      setNotice(result.message);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao validar a conexão Uber Eats.");
    } finally {
      setSaving(false);
    }
  };

  const startUberEatsAuthorization = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: autorização real do Uber Eats está desativada.");
      return;
    }
    if (!credentials.client_id.trim()) {
      setError("Informe o Application ID e salve a integração antes de iniciar a autorização Uber Eats.");
      return;
    }
    const popup = window.open("about:blank", "uber-eats-authorization", "popup,width=560,height=760");
    if (!popup) {
      setError("O navegador bloqueou a janela de autorização. Permita pop-ups para este frontend local.");
      return;
    }
    uberAuthorizationPopup.current = popup;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const redirect = new URL("/", window.location.origin);
      redirect.searchParams.set("uber_eats_callback", "1");
      const authorization = await DeliveryPlatformManager.startUberEatsAuthorization(redirect.toString());
      setUberAuthorization(authorization);
      popup.location.replace(authorization.authorization_url);
      popup.focus();
      setNotice("Conclua o consentimento Uber Eats na janela aberta. O código de uso único não é armazenado no frontend.");
    } catch (reason) {
      popup.close();
      uberAuthorizationPopup.current = null;
      setError(reason instanceof Error ? reason.message : "Não foi possível iniciar a autorização Uber Eats.");
    } finally {
      setSaving(false);
    }
  };

  const selectUberEatsStore = async () => {
    if (!selectedUberStore) {
      setError("Selecione uma loja autorizada Uber Eats.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.selectUberEatsAuthorizedStore(selectedUberStore);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      setUberEatsConnection(null);
      setNotice("Loja autorizada vinculada. Valide o acesso antes de publicar o cardápio.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível vincular a loja Uber Eats.");
    } finally {
      setSaving(false);
    }
  };

  const syncUberEatsCatalog = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: nenhum cardápio Uber Eats é publicado.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.syncCatalog("UBER_EATS");
      setNotice(`${result.items_published} itens publicados no sandbox Uber Eats; ${result.items_omitted_unavailable ?? 0} indisponíveis omitidos.`);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao publicar o cardápio Uber Eats.");
    } finally {
      setSaving(false);
    }
  };

  const startIfoodAuthorization = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: autenticação real do iFood está desativada.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      setIfoodAuthorization(await DeliveryPlatformManager.startIfoodAuthorization());
      setIfoodAuthorizationCode("");
      setIfoodTest(null);
      setNotice("Código temporário gerado no iFood Developer. Autorize a aplicação no Portal do Parceiro.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível iniciar a autorização do iFood.");
    } finally {
      setSaving(false);
    }
  };

  const completeIfoodAuthorization = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode()) {
      setError("Modo demonstração: autenticação real do iFood está desativada.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.completeIfoodAuthorization(ifoodAuthorizationCode);
      setIfoodAuthorizationCode("");
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      try {
        const merchants = await DeliveryPlatformManager.listIfoodMerchants();
        setIfoodMerchants(merchants);
        setSelectedIfoodMerchant(merchants.some((merchant) => merchant.merchant_id === credentials.merchant_id)
          ? credentials.merchant_id
          : "");
        setNotice(`Autorização concluída. ${merchants.length} loja(s) disponível(is); selecione a loja para vincular.`);
      } catch (reason) {
        setIfoodMerchants([]);
        setError(reason instanceof Error
          ? `Autorização concluída, mas não foi possível listar as lojas: ${reason.message}`
          : "Autorização concluída, mas não foi possível listar as lojas.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível concluir a autorização do iFood.");
    } finally {
      setSaving(false);
    }
  };

  const saveIfoodMerchant = async () => {
    if (isDemoMode()) {
      setError("Modo demonstração: lojas reais do iFood não podem ser vinculadas.");
      return;
    }
    if (!selectedIfoodMerchant) return;
    setSaving(true);
    try {
      await DeliveryPlatformManager.selectIfoodMerchant(selectedIfoodMerchant);
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
      setCredentials((current) => ({ ...current, merchant_id: selectedIfoodMerchant }));
      setNotice("Loja autorizada vinculada ao negócio!");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível vincular a loja.");
    } finally {
      setSaving(false);
    }
  };

  const currentPlatformInfo = PLATFORMS.find((p) => p.id === platform) || PLATFORMS[0];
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

      {/* ABA 2: INTEGRAÇÕES E SELETOR COM CORES PERSONALIZADAS POR PARCEIRO */}
      {!loading && tab === "integrations" && (
        <div className="space-y-6">
          {/* Seletor Visual de Plataformas com Tematização */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {PLATFORMS.map((p) => {
              const isSelected = platform === p.id;
              const isConfigured = platforms.some((cfg) => cfg.platform === p.id && cfg.status === "CONNECTED");
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatform(p.id)}
                  className={`flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all shadow-sm ${
                    isSelected ? `${p.border} bg-white ring-2 ring-indigo-500/20` : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow" style={{ backgroundColor: p.color }}>
                    {p.label.charAt(0)}
                  </div>
                  <span className="mt-2 text-sm font-bold text-slate-800">{p.label}</span>
                  <span className={`mt-1 text-[11px] px-2 py-0.5 rounded-full border ${isDemoMode() ? "bg-amber-50 text-amber-800 border-amber-200" : isConfigured ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500 border-slate-200"}`}>
                    {isDemoMode() ? "Demonstração" : isConfigured ? "✓ Conectado" : "Disponível"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Estado de acesso real; os dados de demonstração não são credenciais. */}
          {(() => {
            const sb = getPlatformAccessInfo(platform);
            if (!sb) return null;
            return (
              <div className="rounded-2xl border-2 p-5 space-y-4" style={{ borderColor: sb.color + "40", backgroundColor: sb.color + "08" }}>
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl font-extrabold text-white text-sm shadow" style={{ backgroundColor: sb.color }}>
                    {sb.name.charAt(0)}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">{sb.name}</h3>
                    <p className="text-xs text-slate-600">{sb.accessStatus}</p>
                  </div>
                  <div className="ml-auto flex gap-2">
                    <a href={sb.portalUrl} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg border px-3 py-1.5 text-xs font-bold transition hover:opacity-80"
                      style={{ borderColor: sb.color + "60", color: sb.color }}>
                      Portal ↗
                    </a>
                    <a href={sb.docsUrl} target="_blank" rel="noopener noreferrer"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50">
                      Docs ↗
                    </a>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Estado no AlEx Grid</p>
                    <p className="text-xs text-slate-700">{sb.projectStatus}</p>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Próximos passos</p>
                    <ul className="space-y-1">
                      {sb.nextSteps.map((step) => (
                        <li key={step} className="flex items-start gap-1.5 text-xs text-slate-700">
                          <span className="mt-0.5 flex-shrink-0 text-amber-500">•</span>{step}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Card de Configuração Customizado pela Plataforma Selecionada */}
          <form
            onSubmit={savePlatform}
            className={`space-y-5 rounded-2xl border-2 bg-white p-6 sm:p-8 shadow-sm transition-all ${currentPlatformInfo.border}`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow" style={{ backgroundColor: currentPlatformInfo.color }}>
                  {currentPlatformInfo.label.charAt(0)}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Configuração de Parceria: {currentPlatformInfo.label}</h2>
                  <p className="text-xs text-slate-500">Credenciais fornecidas pelo parceiro; a disponibilidade do adaptador varia por plataforma.</p>
                </div>
              </div>
              {savedConfig && (
                <span className={`text-xs px-3 py-1 rounded-full border font-medium ${currentPlatformInfo.badgeBg}`}>
                  {isDemoMode() ? "Estado ilustrativo — não conectado" : `Status: ${savedConfig.status}`}
                </span>
              )}
            </div>

            {/* Links Guiados de Ajuda Rápida para Obtenção de Credenciais */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2">
              <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <span>📍</span> Onde encontrar as informações do {currentPlatformInfo.label}?
              </span>
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                {platform === "IFOOD" && (
                  <>
                    <a href="https://developer.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-indigo-700 font-semibold underline hover:text-indigo-900">
                      1. Portal Developer iFood (App Key / Client ID & Secret) ↗
                    </a>
                    <a href="https://portal.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-indigo-700 font-semibold underline hover:text-indigo-900">
                      2. Portal do Parceiro iFood (Merchant ID da Loja de Teste) ↗
                    </a>
                    <a href="https://portal.ifood.com.br/apps/code" target="_blank" rel="noopener noreferrer" className="text-indigo-700 font-semibold underline hover:text-indigo-900">
                      3. Ativação de Apps / Código no Portal ↗
                    </a>
                  </>
                )}
                {platform === "RAPPI" && (
                  <>
                    <a href="https://developer.rappi.com" target="_blank" rel="noopener noreferrer" className="text-orange-700 font-semibold underline hover:text-orange-900">
                      1. Rappi Developer Portal (Client ID & API Key) ↗
                    </a>
                    <a href="https://restaurantes.rappi.com.br" target="_blank" rel="noopener noreferrer" className="text-orange-700 font-semibold underline hover:text-orange-900">
                      2. Portal Parceiros Rappi ↗
                    </a>
                  </>
                )}
                {platform === "99FOOD" && (
                  <>
                    <a href="https://open.99app.com" target="_blank" rel="noopener noreferrer" className="text-amber-800 font-semibold underline hover:text-amber-950">
                      1. 99 Open Platform (Credenciais de Integração) ↗
                    </a>
                    <a href="https://food.99app.com/pt-BR/store" target="_blank" rel="noopener noreferrer" className="text-amber-800 font-semibold underline hover:text-amber-950">
                      2. Portal 99Food Estabelecimentos ↗
                    </a>
                  </>
                )}
                {platform === "UBER_EATS" && (
                  <>
                    <a href="https://developer.uber.com/docs/eats" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-semibold underline hover:text-emerald-950">
                      1. Uber Developer Dashboard (OAuth & Secret) ↗
                    </a>
                    <a href="https://merchants.ubereats.com" target="_blank" rel="noopener noreferrer" className="text-emerald-800 font-semibold underline hover:text-emerald-950">
                      2. Uber Eats Merchant Portal ↗
                    </a>
                  </>
                )}
                {platform === "KEETA" && (
                  <>
                    <a href="https://developer.keeta.com" target="_blank" rel="noopener noreferrer" className="text-purple-800 font-semibold underline hover:text-purple-950">
                      1. Keeta Open Platform (App Key & Secret) ↗
                    </a>
                    <a href="https://www.keeta.com/merchant" target="_blank" rel="noopener noreferrer" className="text-purple-800 font-semibold underline hover:text-purple-950">
                      2. Portal Keeta Merchant ↗
                    </a>
                  </>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <div className="flex items-center justify-between">
                  <span className={labelClass}>Merchant ID / ID da Loja</span>
                  {platform === "IFOOD" && (
                    <a href="https://portal.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 underline">
                      Copiar no Portal do Parceiro ↗
                    </a>
                  )}
                </div>
                {platform === "UBER_EATS" ? (
                  <>
                    <select
                      className={fieldClass}
                      value={selectedUberStore}
                      onChange={(event) => {
                        setSelectedUberStore(event.target.value);
                        setUberEatsConnection(null);
                      }}
                    >
                      <option value="">Selecione uma loja autorizada</option>
                      {uberStores.map((store) => (
                        <option key={store.store_id} value={store.store_id}>{store.name} ({store.store_id})</option>
                      ))}
                    </select>
                    <span className="mt-1 block text-[11px] text-slate-500">
                      As lojas são listadas após o consentimento OAuth do usuário da Uber.
                    </span>
                  </>
                ) : platform === "IFOOD" ? (
                  <>
                    <select
                      className={fieldClass}
                      value={selectedIfoodMerchant}
                      onChange={(event) => {
                        setSelectedIfoodMerchant(event.target.value);
                        setCredentials((current) => ({ ...current, merchant_id: event.target.value }));
                      }}
                    >
                      <option value="">Selecione uma loja autorizada do iFood</option>
                      {ifoodMerchants.map((merchant) => (
                        <option key={merchant.merchant_id} value={merchant.merchant_id}>
                          {merchant.name} ({merchant.merchant_id})
                        </option>
                      ))}
                    </select>
                    <span className="mt-1 block text-[11px] text-slate-500">
                      O Merchant ID vem das lojas retornadas após autorizar a aplicação.
                    </span>
                  </>
                ) : (
                  <>
                    <input placeholder="Ex: 2fef5241-ea3e-47d5-8d4a-30f051e3597a" className={fieldClass} value={credentials.merchant_id} onChange={(e) => setCredentials({ ...credentials, merchant_id: e.target.value })} />
                    <span className="mt-1 block text-[11px] text-slate-500">Merchant ID / ID da loja, conforme exibido no portal do parceiro. A integração desta plataforma ainda depende de um adaptador oficial.</span>
                  </>
                )}
              </label>

              <label>
                <div className="flex items-center justify-between">
                  <span className={labelClass}>{platform === "UBER_EATS" ? "Application ID / Client ID Uber Eats" : "Client ID / App Key"}</span>
                  {platform === "IFOOD" && (
                    <a href="https://developer.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 underline">
                      Copiar no Developer ↗
                    </a>
                  )}
                </div>
                <input placeholder={platform === "UBER_EATS" ? "Application ID do dashboard Uber" : "Ex: client_id_dev_xyz"} className={fieldClass} value={credentials.client_id} onChange={(e) => {
                  setCredentials({ ...credentials, client_id: e.target.value });
                  if (platform === "UBER_EATS") setUberEatsConnection(null);
                }} />
                <span className="mt-1 block text-[11px] text-slate-500">
                  {platform === "UBER_EATS" ? "Use o Application ID exibido no dashboard como client_id; ele não é o Client Secret." : "Identificador da aplicação gerado no portal developer."}
                </span>
              </label>

              <label>
                <div className="flex items-center justify-between">
                  <span className={labelClass}>{platform === "UBER_EATS" ? "Client Secret Uber Eats" : "Client Secret / Token da API"}</span>
                  {platform === "IFOOD" && (
                    <a href="https://developer.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 underline">
                      Copiar no Developer ↗
                    </a>
                  )}
                </div>
                <input type="password" placeholder="••••••••••••••••" className={fieldClass} value={credentials.client_secret} onChange={(e) => {
                  setCredentials({ ...credentials, client_secret: e.target.value });
                  if (platform === "UBER_EATS") setUberEatsConnection(null);
                }} />
                <span className="mt-1 block text-[11px] text-slate-500">
                  {platform === "UBER_EATS" ? "O segredo não é exibido novamente após salvar; troque-o se foi exposto." : "Segredo privado gerado juntamente ao Client ID. Fica protegido e criptografado."}
                </span>
              </label>

              <label className="sm:col-span-2">
                <span className={labelClass}>Agente n8n de Pedidos (opcional)</span>
                <select className={fieldClass} value={credentials.n8n_order_agent_id} onChange={(e) => setCredentials({ ...credentials, n8n_order_agent_id: e.target.value })}>
                  <option value="">Nenhum agente vinculado</option>
                  {agents.map((ag) => <option key={ag.agent_id} value={ag.agent_id}>{ag.name}</option>)}
                </select>
                <span className="mt-1 block text-[11px] text-slate-500">Agente de IA do n8n que receberá notificações automáticas a cada novo pedido desta plataforma.</span>
              </label>
            </div>

            <div className="flex justify-end pt-4">
              <button disabled={saving} className="rounded-xl px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-90 transition disabled:opacity-50" style={{ backgroundColor: currentPlatformInfo.color }}>
                {saving ? "Salvando..." : `Salvar Integração ${currentPlatformInfo.label}`}
              </button>
            </div>
          </form>

          {/* Seção Extra Específica do iFood se selecionado */}
          {platform === "IFOOD" && (
            <div className="rounded-2xl border border-red-200 bg-red-50/50 p-6 sm:p-8 space-y-4">
              <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                Atenção: o adaptador deste projeto usa os endpoints de produção do iFood. Não use credenciais de sandbox/teste; autenticação, leitura e publicação podem afetar lojas reais.
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-red-900">Autenticação & Autorização OAuth do iFood</h3>
                  <p className="text-xs text-red-700">
                    O iFood suporta aplicações <strong>Centralizadas</strong> (autenticação direta via Client ID/Secret) e <strong>Distribuídas</strong> (código no portal).
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-white border border-red-200 shadow-sm space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase bg-red-100 text-red-800 px-2 py-0.5 rounded">Recomendado</span>
                    <h4 className="text-xs font-bold text-slate-800">Aplicação Centralizada</h4>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Gera tokens diretamente usando seu Client ID e Client Secret cadastrados no portal do desenvolvedor iFood.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCentralizedAuth()}
                    disabled={saving}
                    className="w-full mt-2 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white shadow hover:bg-red-700 disabled:opacity-50 transition"
                  >
                    {saving ? "Autenticando..." : "🔑 Conectar via Centralizada (Client Credentials)"}
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-white border border-red-200 shadow-sm space-y-2">
                  <h4 className="text-xs font-bold text-slate-800">Aplicação Distribuída (User Code)</h4>
                  <p className="text-[11px] text-slate-500">
                    Gera código temporário de 6 dígitos para confirmação manual no Portal do Parceiro.
                  </p>
                  <button
                    type="button"
                    onClick={() => void startIfoodAuthorization()}
                    disabled={saving}
                    className="w-full mt-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 transition"
                  >
                    Gerar Código Temporário
                  </button>
                </div>
              </div>

              {ifoodAuthorization && (
                <div className="rounded-xl bg-white p-4 border border-red-200 shadow-sm">
                  <p className="text-xs text-slate-500">Código temporário gerado:</p>
                  <p className="text-2xl font-mono font-bold text-red-600 my-2">{ifoodAuthorization.user_code}</p>
                  <a href={ifoodAuthorization.verification_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-indigo-600 underline">
                    Abrir Portal do Parceiro iFood ↗
                  </a>
                  <form onSubmit={completeIfoodAuthorization} className="mt-4 flex gap-2">
                    <input placeholder="Cole o código retornado" className={fieldClass} value={ifoodAuthorizationCode} onChange={(e) => setIfoodAuthorizationCode(e.target.value)} />
                    <button type="submit" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white">Confirmar</button>
                  </form>
                </div>
              )}
              {ifoodMerchants.length > 0 && (
                <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-700">
                    {ifoodMerchants.length} loja(s) autorizada(s). Escolha o Merchant ID acima e vincule.
                  </p>
                  <button
                    type="button"
                    onClick={() => void saveIfoodMerchant()}
                    disabled={saving || !selectedIfoodMerchant || selectedIfoodMerchant === savedConfig?.merchant_id}
                    className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    Vincular loja iFood
                  </button>
                </div>
              )}
            </div>
          )}

          {platform === "UBER_EATS" && (
                <div className="space-y-5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 sm:p-8">
                  <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                    Este adaptador usa exclusivamente o sandbox Uber Eats. Autorize o acesso do usuário e selecione uma loja antes de validar a conexão. A publicação substitui o cardápio da loja; pedidos, webhooks e produção não estão habilitados.
                  </div>
                  <div>
                    <h3 className="font-bold text-emerald-950">Uber Eats sandbox — conexão e cardápio</h3>
                    <p className="mt-1 text-xs text-emerald-900">
                      O Client Secret é enviado apenas ao Back-Node local e cifrado. O consentimento usa o escopo <code>eats.pos_provisioning</code>; a API de cardápio usa <code>eats.store</code>.
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-white p-4">
                    <h4 className="text-sm font-bold text-slate-800">1. Redirect URI para registrar no dashboard</h4>
                    <code className="mt-2 block break-all rounded bg-slate-50 p-2 text-xs text-slate-700">
                      {`${window.location.origin}/?uber_eats_callback=1`}
                    </code>
                    <p className="mt-2 text-[11px] text-slate-600">
                      Cadastre esta URL exatamente em Redirect URIs no app Uber. Se usar um túnel ngrok com endereço temporário, ele precisa coincidir com a URL cadastrada; um domínio estável simplifica a configuração.
                    </p>
                    <button
                      type="button"
                      onClick={() => void startUberEatsAuthorization()}
                      disabled={saving || !platforms.some((item) => item.platform === "UBER_EATS")}
                      className="mt-3 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {saving ? "Aguarde..." : "2. Autorizar usuário Uber e listar lojas"}
                    </button>
                    {!platforms.some((item) => item.platform === "UBER_EATS") && (
                      <p className="mt-2 text-[11px] text-amber-800">Salve primeiro Application ID e Client Secret.</p>
                    )}
                  </div>

                  <div>
                    <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Funcionamento semanal do cardápio</h4>
                    <div className="space-y-2">
                      {UBER_WEEKDAYS.map(({ id, label }) => (
                        <div key={id} className="grid items-center gap-2 rounded-lg border border-emerald-100 bg-white p-3 sm:grid-cols-[1fr_auto_auto]">
                          <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                            <input
                              type="checkbox"
                              checked={!uberHours[id].closed}
                              onChange={(event) => setUberHours((current) => ({
                                ...current,
                                [id]: { ...current[id], closed: !event.target.checked },
                              }))}
                            />
                            {label}
                          </label>
                          <label className="text-xs text-slate-500">
                            Abre
                            <input
                              type="time"
                              disabled={uberHours[id].closed}
                              value={uberHours[id].start_time}
                              onChange={(event) => setUberHours((current) => ({
                                ...current,
                                [id]: { ...current[id], start_time: event.target.value },
                              }))}
                              className="ml-2 rounded border border-slate-300 px-2 py-1 text-slate-900 disabled:bg-slate-100"
                            />
                          </label>
                          <label className="text-xs text-slate-500">
                            Fecha
                            <input
                              type="time"
                              disabled={uberHours[id].closed}
                              value={uberHours[id].end_time}
                              onChange={(event) => setUberHours((current) => ({
                                ...current,
                                [id]: { ...current[id], end_time: event.target.value },
                              }))}
                              className="ml-2 rounded border border-slate-300 px-2 py-1 text-slate-900 disabled:bg-slate-100"
                            />
                          </label>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-600">
                      Se aceita um intervalo por dia, sem atravessar a meia-noite. Salve a integração novamente após alterar os horários.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => void selectUberEatsStore()}
                      disabled={saving || !selectedUberStore || selectedUberStore === credentials.merchant_id}
                      className="rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      Vincular loja selecionada
                    </button>
                    <button
                      type="button"
                      onClick={() => void testUberEatsConnection()}
                      disabled={saving}
                      className="rounded-xl border border-emerald-700 bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      {saving ? "Validando..." : "3. Validar acesso à loja"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void syncUberEatsCatalog()}
                      disabled={saving
                        || uberEatsConnection?.merchant_id !== credentials.merchant_id.trim()
                        || !platforms.some((item) => item.platform === "UBER_EATS" && item.status === "ACTIVE")}
                      className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {saving ? "Enviando..." : "Publicar cardápio no sandbox"}
                    </button>
                  </div>
                  {uberEatsConnection && (
                    <p className="rounded-lg border border-emerald-200 bg-white p-3 text-xs text-emerald-900">
                      Loja validada: <strong>{uberEatsConnection.store_name}</strong> ({uberEatsConnection.merchant_id}) — ambiente {uberEatsConnection.environment}.
                    </p>
                  )}
                </div>
              )}
        </div>
      )}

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
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-amber-950">Cotações oficiais em tempo real</h2>
          <p className="mt-2 text-sm leading-6 text-amber-900">
            Nenhuma integração disponível neste projeto retorna cotações reais de entregadores. iFood tem integração de catálogo e Uber Eats está limitada ao sandbox de cardápio; nenhuma delas fornece preço de entrega por API neste adaptador.
          </p>
          <p className="mt-3 text-sm leading-6 text-amber-900">
            Conforme solicitado, tarifas calculadas localmente e valores demonstrativos foram removidos desta comparação. Quando um provedor com API oficial de cotação for integrado, os valores retornados serão comparados aqui.
          </p>
          <button
            type="button"
            onClick={() => setTab("own-delivery")}
            className="mt-4 rounded-lg border border-amber-400 bg-white px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100"
          >
            Configurar entrega própria
          </button>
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
                Os agentes de IA analisam as buscas no iFood, Rappi, 99Food e Uber Eats para identificar os itens com maior procura e orientar seu cardápio.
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
      {!loading && tab === "products" && <DeliveryCatalogView configuredPlatforms={platforms} />}
    </section>
  );
};
