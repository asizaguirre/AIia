import React, { useCallback, useEffect, useState } from "react";
import { AppStore } from "../../core/state/AppStore";
import {
  ConfiguredDeliveryPlatform,
  DeliveryChecklist,
  DeliveryOnboardingPayload,
  DeliveryPlatform,
  DeliveryPlatformManager,
  PlatformConfigPayload,
} from "../../modules/delivery/DeliveryPlatformManager";
import { TenantAgent, TenantAgentsManager } from "../../modules/agents/TenantAgentsManager";

type HubTab = "onboarding" | "checklists" | "integrations" | "orders";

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
  logistica: "propria",
  raio_km: 0,
};

const fieldClass =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600";
const labelClass = "mb-1 block text-xs font-medium text-slate-400";

export const DeliveryHubView: React.FC = () => {
  const [tab, setTab] = useState<HubTab>("onboarding");
  const [onboarding, setOnboarding] = useState<DeliveryOnboardingPayload>(EMPTY_ONBOARDING);
  const [platforms, setPlatforms] = useState<ConfiguredDeliveryPlatform[]>([]);
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [checklists, setChecklists] = useState<DeliveryChecklist[]>([]);
  const [platform, setPlatform] = useState<DeliveryPlatform>("IFOOD");
  const [credentials, setCredentials] = useState({
    merchant_id: "",
    client_id: "",
    client_secret: "",
    api_key: "",
    logistics_mode: "propria" as "propria" | "plataforma",
    n8n_order_agent_id: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [savedOnboarding, savedPlatforms, tenantAgents] = await Promise.all([
        DeliveryPlatformManager.getOnboarding(),
        DeliveryPlatformManager.listConfiguredPlatforms(),
        TenantAgentsManager.listMyAgents(),
      ]);
      setOnboarding(savedOnboarding ? { ...EMPTY_ONBOARDING, ...savedOnboarding } : EMPTY_ONBOARDING);
      setPlatforms(savedPlatforms);
      setAgents(tenantAgents);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a configuração de delivery.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const saved = platforms.find((item) => item.platform === platform);
    setCredentials((current) => ({
      ...current,
      merchant_id: saved?.merchant_id || "",
      logistics_mode: saved?.logistics_mode || "propria",
      n8n_order_agent_id: saved?.n8n_order_agent_id || "",
    }));
  }, [platform, platforms]);

  useEffect(() => {
    if (tab !== "checklists") return;
    let cancelled = false;
    Promise.all(PLATFORMS.map(({ id }) => DeliveryPlatformManager.getChecklist(id)))
      .then((results) => {
        if (!cancelled) setChecklists(results);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Falha ao carregar checklists.");
      });
    return () => { cancelled = true; };
  }, [tab]);

  const saveOnboarding = async (event: React.FormEvent) => {
    event.preventDefault();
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

  const savePlatform = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!credentials.client_id.trim() && !credentials.client_secret.trim() && !credentials.api_key.trim()) {
      setError("Informe pelo menos uma credencial de API antes de salvar.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const config: PlatformConfigPayload = {
      platform,
      merchant_id: credentials.merchant_id.trim(),
      logistics_mode: credentials.logistics_mode,
      n8n_order_agent_id: credentials.n8n_order_agent_id || undefined,
      ...(credentials.client_id.trim() ? { client_id: credentials.client_id.trim() } : {}),
      ...(credentials.client_secret ? { client_secret: credentials.client_secret } : {}),
      ...(credentials.api_key ? { api_key: credentials.api_key } : {}),
    };
    try {
      await DeliveryPlatformManager.configurePlatform(config);
      setCredentials((current) => ({ ...current, client_secret: "", api_key: "" }));
      setNotice(
        `Configuração ${platform} salva. Segredos não são devolvidos pela API; workflows n8n ainda não são invocados automaticamente.`
      );
      setPlatforms(await DeliveryPlatformManager.listConfiguredPlatforms());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar a integração.");
    } finally {
      setSaving(false);
    }
  };

  const updateOnboarding = <K extends keyof DeliveryOnboardingPayload>(
    key: K,
    value: DeliveryOnboardingPayload[K]
  ) => setOnboarding((current) => ({ ...current, [key]: value }));

  const savedConfig = platforms.find((item) => item.platform === platform);

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-300">Operação do negócio</p>
          <h1 className="mt-2 text-2xl font-bold text-white">Interoperabilidade de delivery</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Cadastro, checklists de parceiros, credenciais protegidas e vínculo dos registros ao tenant autenticado.
          </p>
        </div>
        <button onClick={() => void loadData()} disabled={loading} className="rounded-lg bg-slate-800 px-4 py-2 text-sm hover:bg-slate-700 disabled:opacity-50">
          {loading ? "Atualizando…" : "Atualizar dados"}
        </button>
      </header>

      <nav aria-label="Seções de delivery" className="my-5 flex gap-2 overflow-x-auto pb-1">
        {([
          ["onboarding", "Cadastro"],
          ["checklists", "Checklists"],
          ["integrations", "APIs e agentes"],
          ["orders", "Pedidos"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => id === "orders" ? AppStore.setView("orders_kanban") : setTab(id)}
            className={`shrink-0 rounded-lg px-4 py-2 text-sm font-medium ${
              tab === id ? "bg-indigo-600 text-white" : "bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</div>}
      {loading && <p className="py-8 text-center text-sm text-slate-400">Carregando dados do negócio…</p>}

      {!loading && tab === "onboarding" && (
        <form onSubmit={saveOnboarding} className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
          <div>
            <h2 className="font-semibold text-white">Cadastro empresarial para parceiros</h2>
            <p className="mt-1 text-xs text-slate-400">Os dados são enviados ao Back-Node autenticados e cifrados no armazenamento do tenant. Não ficam em cache offline.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className={labelClass}>CNPJ</span><input required autoComplete="organization" className={fieldClass} value={onboarding.cnpj} onChange={(e) => updateOnboarding("cnpj", e.target.value)} /></label>
            <label><span className={labelClass}>CNAE principal</span><input required className={fieldClass} value={onboarding.cnae} onChange={(e) => updateOnboarding("cnae", e.target.value)} /></label>
            <label><span className={labelClass}>Vertical</span><select className={fieldClass} value={onboarding.vertical} onChange={(e) => updateOnboarding("vertical", e.target.value as DeliveryOnboardingPayload["vertical"])}><option value="alimentacao">Alimentação</option><option value="mercado">Mercado</option><option value="farmacia">Farmácia</option><option value="pet">Pet</option><option value="conveniencia">Conveniência</option><option value="ecommerce">E-commerce</option></select></label>
            <label><span className={labelClass}>Razão social</span><input required autoComplete="organization" className={fieldClass} value={onboarding.razao_social} onChange={(e) => updateOnboarding("razao_social", e.target.value)} /></label>
            <label><span className={labelClass}>Nome fantasia</span><input required className={fieldClass} value={onboarding.nome_fantasia} onChange={(e) => updateOnboarding("nome_fantasia", e.target.value)} /></label>
            <label><span className={labelClass}>Logística</span><select className={fieldClass} value={onboarding.logistica} onChange={(e) => updateOnboarding("logistica", e.target.value as DeliveryOnboardingPayload["logistica"])}><option value="propria">Própria</option><option value="plataforma">Da plataforma</option><option value="hibrida">Híbrida</option></select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label><span className={labelClass}>Banco (código)</span><input required autoComplete="off" className={fieldClass} value={onboarding.banco_codigo} onChange={(e) => updateOnboarding("banco_codigo", e.target.value)} /></label>
            <label><span className={labelClass}>Agência</span><input required autoComplete="off" className={fieldClass} value={onboarding.banco_agencia} onChange={(e) => updateOnboarding("banco_agencia", e.target.value)} /></label>
            <label><span className={labelClass}>Conta</span><input required autoComplete="off" className={fieldClass} value={onboarding.banco_conta} onChange={(e) => updateOnboarding("banco_conta", e.target.value)} /></label>
            <label><span className={labelClass}>Chave PIX (opcional)</span><input autoComplete="off" className={fieldClass} value={onboarding.pix || ""} onChange={(e) => updateOnboarding("pix", e.target.value)} /></label>
            <label><span className={labelClass}>Raio de entrega (km)</span><input required type="number" min="0" max="500" step="0.1" className={fieldClass} value={onboarding.raio_km || ""} onChange={(e) => updateOnboarding("raio_km", Number(e.target.value))} /></label>
            <label><span className={labelClass}>CEP</span><input required autoComplete="postal-code" className={fieldClass} value={onboarding.cep} onChange={(e) => updateOnboarding("cep", e.target.value)} /></label>
            <label><span className={labelClass}>Logradouro</span><input required autoComplete="street-address" className={fieldClass} value={onboarding.logradouro} onChange={(e) => updateOnboarding("logradouro", e.target.value)} /></label>
            <label><span className={labelClass}>Número</span><input required className={fieldClass} value={onboarding.numero} onChange={(e) => updateOnboarding("numero", e.target.value)} /></label>
            <label><span className={labelClass}>Bairro</span><input required className={fieldClass} value={onboarding.bairro} onChange={(e) => updateOnboarding("bairro", e.target.value)} /></label>
            <label><span className={labelClass}>Cidade</span><input required autoComplete="address-level2" className={fieldClass} value={onboarding.cidade} onChange={(e) => updateOnboarding("cidade", e.target.value)} /></label>
            <label><span className={labelClass}>Estado (UF)</span><input required maxLength={2} autoComplete="address-level1" className={fieldClass} value={onboarding.estado} onChange={(e) => updateOnboarding("estado", e.target.value.toUpperCase())} /></label>
            <label><span className={labelClass}>Responsável legal</span><input required autoComplete="name" className={fieldClass} value={onboarding.responsavel_nome} onChange={(e) => updateOnboarding("responsavel_nome", e.target.value)} /></label>
            <label><span className={labelClass}>CPF do responsável</span><input required autoComplete="off" className={fieldClass} value={onboarding.responsavel_cpf} onChange={(e) => updateOnboarding("responsavel_cpf", e.target.value)} /></label>
          </div>
          <div className="flex justify-end"><button disabled={saving || !navigator.onLine} className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">{saving ? "Salvando…" : "Salvar cadastro"}</button></div>
        </form>
      )}

      {!loading && tab === "checklists" && (
        <div className="grid gap-4 md:grid-cols-2">
          {checklists.map((guide) => (
            <article key={guide.platform} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-semibold text-white">{guide.platform_name || guide.platform}</h2>
                <div className="flex gap-3 text-xs">
                  {guide.partner_portal_url && <a className="text-indigo-300 underline" href={guide.partner_portal_url} target="_blank" rel="noopener noreferrer">Portal parceiro ↗</a>}
                  {guide.api_docs_url && <a className="text-indigo-300 underline" href={guide.api_docs_url} target="_blank" rel="noopener noreferrer">Docs API ↗</a>}
                </div>
              </div>
              <p className="mt-3 text-xs text-slate-300"><strong>CNAE:</strong> {guide.cnae_required}</p>
              <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Documentos e requisitos</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-300">{guide.required_documents?.map((item) => <li key={item}>{item}</li>)}</ul>
              <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Logística disponível</h3>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-slate-300">{guide.logistics_options?.map((item) => <li key={item}>{item}</li>)}</ul>
              <p className="mt-4 rounded-lg bg-slate-950 p-3 text-xs text-amber-200">{guide.system_automation_status}</p>
            </article>
          ))}
        </div>
      )}

      {!loading && tab === "integrations" && (
        <div className="space-y-5">
          <form onSubmit={savePlatform} className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div><h2 className="font-semibold text-white">Configurar API e vínculo do agente</h2><p className="mt-1 text-xs text-slate-400">A API associa o agente escolhido à plataforma para roteamento futuro; não executa workflows n8n no estado atual.</p></div>
              <select aria-label="Plataforma" className={fieldClass} value={platform} onChange={(e) => {
                const next = e.target.value as DeliveryPlatform;
                setPlatform(next);
                const saved = platforms.find((item) => item.platform === next);
                setCredentials((current) => ({
                  ...current,
                  merchant_id: saved?.merchant_id || "",
                  logistics_mode: saved?.logistics_mode || "propria",
                  n8n_order_agent_id: saved?.n8n_order_agent_id || "",
                }));
              }}>{PLATFORMS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
            </div>
            {savedConfig && <p className="rounded-lg border border-emerald-700/50 bg-emerald-950/30 p-3 text-xs text-emerald-200">Integração cadastrada ({savedConfig.status}). Credenciais protegidas: {savedConfig.credentials_secured ? "sim" : "não"}.</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className={labelClass}>ID da loja / merchant</span><input required className={fieldClass} value={credentials.merchant_id} onChange={(e) => setCredentials({ ...credentials, merchant_id: e.target.value })} /></label>
              <label><span className={labelClass}>Modelo logístico</span><select className={fieldClass} value={credentials.logistics_mode} onChange={(e) => setCredentials({ ...credentials, logistics_mode: e.target.value as PlatformConfigPayload["logistics_mode"] })}><option value="propria">Entrega própria</option><option value="plataforma">Entrega pela plataforma</option></select></label>
              <label><span className={labelClass}>Client ID OAuth (opcional)</span><input autoComplete="off" className={fieldClass} value={credentials.client_id} onChange={(e) => setCredentials({ ...credentials, client_id: e.target.value })} /></label>
              <label><span className={labelClass}>Client secret (opcional)</span><input type="password" autoComplete="new-password" className={fieldClass} value={credentials.client_secret} onChange={(e) => setCredentials({ ...credentials, client_secret: e.target.value })} /></label>
              <label><span className={labelClass}>API key (opcional)</span><input type="password" autoComplete="new-password" className={fieldClass} value={credentials.api_key} onChange={(e) => setCredentials({ ...credentials, api_key: e.target.value })} /></label>
              <label><span className={labelClass}>Agente para pedidos (tenant)</span><select className={fieldClass} value={credentials.n8n_order_agent_id} onChange={(e) => setCredentials({ ...credentials, n8n_order_agent_id: e.target.value })}><option value="">Sem agente vinculado</option>{agents.map((agent) => <option key={agent.agent_id} value={agent.agent_id}>{agent.name}</option>)}</select></label>
            </div>
            <p className="text-xs text-slate-500">Os segredos são transmitidos pelo endpoint configurado e cifrados no Back-Node. Eles não são armazenados neste formulário nem podem ser recuperados para exibição.</p>
            <div className="flex justify-end"><button disabled={saving || !navigator.onLine} className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">{saving ? "Salvando…" : "Salvar integração"}</button></div>
          </form>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="font-semibold text-white">Plataformas vinculadas</h2>
            {platforms.length === 0 ? <p className="mt-3 text-sm text-slate-400">Nenhuma plataforma configurada.</p> : (
              <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
                <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Plataforma</th><th>Status</th><th>Logística</th><th>Agente</th><th>Catálogo</th></tr></thead>
                <tbody>{platforms.map((item) => <tr key={item.platform} className="border-t border-slate-800"><td className="py-3 font-medium text-white">{PLATFORMS.find((option) => option.id === item.platform)?.label || item.platform}</td><td className="text-slate-300">{item.status}</td><td className="text-slate-300">{item.logistics_mode}</td><td className="text-slate-300">{agents.find((agent) => agent.agent_id === item.n8n_order_agent_id)?.name || "Não vinculado"}</td><td className="text-slate-300">{item.catalog_synced ? "Sincronizado" : "Aguardando adaptador"}</td></tr>)}</tbody>
              </table></div>
            )}
            <p className="mt-3 text-xs text-amber-200">Os adaptadores oficiais de delivery ainda não estão implementados; o cadastro e o armazenamento das integrações funcionam, mas não há sincronização com os fornecedores.</p>
          </section>
        </div>
      )}
    </section>
  );
};
