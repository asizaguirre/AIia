import React, { useCallback, useEffect, useState } from "react";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import { apiUrl, readApiResponse } from "../../core/net/ApiClient";
import AdminPortalView from "./AdminPortalView";
import { SuperAdminDashboardView } from "./SuperAdminDashboardView";

type AdminSection = "infrastructure" | "global";
type AdminTab = "pending" | "infrastructure" | "demo";

interface AdminApprovalsViewProps {
  initialTab?: AdminTab;
  initialAdminSection?: AdminSection;
}

interface BusinessRequest {
  protocol: string;
  business_name: string;
  owner_email: string;
  owner_name: string;
  segment: string;
  tier_requested: string;
  submitted_at: number;
  status?: string;
}

const TIER_BADGE: Record<string, string> = {
  standard:   "bg-slate-100 text-slate-600 border-slate-200",
  pro:        "bg-indigo-50 text-indigo-700 border-indigo-200",
  enterprise: "bg-amber-50 text-amber-700 border-amber-200",
};
const TIER_LABEL: Record<string, string> = {
  standard: "Standard", pro: "Pro", enterprise: "Enterprise",
};
const SEG_ICON: Record<string, string> = {
  "Restaurante & Delivery": "🍕",
  "Mercado & Conveniência": "🛒",
  "Farmácia & Saúde": "💊",
  "Pet Shop": "🐾",
  "Outros Serviços": "🏢",
};

// Dados do negócio de testes que pode ser cadastrado sem Google OAuth real
const DEMO_BUSINESS = {
  name: "Loja Demonstração AlEx Grid",
  segment: "Restaurante & Delivery",
  tier: "pro",
  owner_name: "Alam Izaguirre",
  owner_email: "",
  pin: "123456",
};

export const AdminApprovalsView: React.FC<AdminApprovalsViewProps> = ({
  initialTab = "pending",
  initialAdminSection = "infrastructure",
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [adminSection, setAdminSection] = useState<AdminSection>(initialAdminSection);
  const [requests, setRequests] = useState<BusinessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyProtocol, setBusyProtocol] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Cadastro rápido de loja de testes
  const [demoForm, setDemoForm] = useState<{
    name: string; segment: string; tier: string;
    owner_name: string; owner_email: string; pin: string;
  }>(() => ({
    ...DEMO_BUSINESS,
    owner_email: GoogleAuthService.getCurrentUser()?.email ?? "",
  }));
  const [demoSaving, setDemoSaving] = useState(false);
  const [demoResult, setDemoResult] = useState<{ protocol?: string; tenant_id?: string; message: string; type: "success" | "error" } | null>(null);

  const loadPending = useCallback(async () => {
    const admin = GoogleAuthService.getCurrentUser();
    if (!admin?.isAdmin) throw new Error("Esta tela é exclusiva para administradores.");
    const res = await fetch(apiUrl("/api/admin/business/pending"), {
      headers: { Authorization: `Bearer ${admin.googleToken}` },
    });
    const data = await readApiResponse<BusinessRequest[]>(res);
    setRequests(data);
  }, []);

  useEffect(() => {
    setLoading(true);
    loadPending()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Falha ao carregar pendências."))
      .finally(() => setLoading(false));
  }, [loadPending]);

  const review = async (req: BusinessRequest, action: "approve" | "reject") => {
    const admin = GoogleAuthService.getCurrentUser();
    if (!admin?.isAdmin) { setError("Sem permissão administrativa."); return; }
    setBusyProtocol(req.protocol); setError(null); setNotice(null);
    try {
      const res = await fetch(
        apiUrl(`/api/admin/business/${encodeURIComponent(req.protocol)}/${action}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${admin.googleToken}` },
          body: JSON.stringify(action === "reject" ? { reason: "Rejeitado pelo administrador." } : {}),
        }
      );
      await readApiResponse(res);
      setNotice(action === "approve"
        ? `✅ "${req.business_name}" aprovado. O proprietário pode gerar o back-conf com o PIN.`
        : `❌ "${req.business_name}" rejeitado.`);
      await loadPending();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao processar.");
    } finally { setBusyProtocol(null); }
  };

  const createDemoBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setDemoSaving(true); setDemoResult(null);
    try {
      const admin = GoogleAuthService.getCurrentUser();
      if (!admin?.isAdmin || !admin.googleToken) {
        throw new Error("Somente administradores autenticados podem criar lojas de demonstração.");
      }
      if (demoForm.owner_email.trim().toLowerCase() !== admin.email.toLowerCase()) {
        throw new Error("Use o e-mail da conta autenticada para poder gerar e importar o back-conf.");
      }
      const res = await fetch(apiUrl("/api/admin/business/demo"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${admin.googleToken}`,
        },
        body: JSON.stringify({
          business_name: demoForm.name,
          owner_name: demoForm.owner_name,
          owner_email: demoForm.owner_email,
          segment: demoForm.segment,
          tier: demoForm.tier,
          pin: demoForm.pin,
        }),
      });
      const result = await readApiResponse<{ protocol?: string; tenant_id?: string; message?: string }>(res);
      setDemoResult({
        protocol: result.protocol,
        tenant_id: result.tenant_id,
        message: result.message ?? `Loja "${demoForm.name}" criada e aprovada.`,
        type: "success",
      });
    } catch (e) {
      setDemoResult({
        message: e instanceof Error ? e.message : "Não foi possível criar a loja de demonstração.",
        type: "error",
      });
    } finally { setDemoSaving(false); }
  };

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-5">

      {/* Cabeçalho */}
      <div className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-lg">🛡</span>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Painel Administrativo</h1>
              <p className="text-xs text-slate-500">Gerencie solicitações e crie ambientes de demonstração</p>
            </div>
          </div>
        </div>
        {/* Branding */}
        <div className="hidden items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-1.5 sm:flex">
          <span className="text-[10px] text-slate-400">Powered by</span>
          <span className="text-xs font-bold text-slate-700">Alam Izaguirre</span>
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[8px] font-black text-white">AI</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setTab("pending")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            tab === "pending" ? "bg-indigo-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <span>⏳</span>
          Pendentes
          {requests.length > 0 && (
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${tab === "pending" ? "bg-white text-indigo-600" : "bg-indigo-600 text-white"}`}>
              {requests.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setTab("infrastructure")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            tab === "infrastructure" ? "bg-indigo-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <span>🛠️</span>
          Infraestrutura
        </button>
        <button
          onClick={() => setTab("demo")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            tab === "demo" ? "bg-indigo-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          <span>🧪</span>
          Loja de Testes
        </button>
      </div>

      {error && <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* ═══ ABA PENDENTES ═══ */}
      {tab === "pending" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-500">
              {loading ? "Carregando…" : `${requests.length} solicitação(ões) aguardando revisão`}
            </p>
            <button
              onClick={() => { setLoading(true); loadPending().catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro.")).finally(() => setLoading(false)); }}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? "…" : "↺ Atualizar"}
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
            </div>
          ) : requests.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
              <p className="text-3xl mb-3">🎉</p>
              <p className="font-semibold text-slate-900">Nenhuma solicitação pendente</p>
              <p className="mt-1 text-sm text-slate-400">
                Novas solicitações aparecerão aqui. Use a aba <strong>Loja de Testes</strong> para criar um ambiente de demonstração.
              </p>
            </div>
          ) : (
            requests.map((req) => (
              <article key={req.protocol}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base">{SEG_ICON[req.segment] ?? "🏢"}</span>
                      <h2 className="font-bold text-slate-900">{req.business_name}</h2>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TIER_BADGE[req.tier_requested] ?? TIER_BADGE.standard}`}>
                        {TIER_LABEL[req.tier_requested] ?? req.tier_requested}
                      </span>
                      <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">
                        {req.segment}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">
                      {req.owner_name} · <span className="text-slate-400">{req.owner_email}</span>
                    </p>
                    <p className="font-mono text-xs text-slate-400">
                      {req.protocol} · {new Date(req.submitted_at).toLocaleString("pt-BR")}
                    </p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      onClick={() => void review(req, "approve")}
                      disabled={busyProtocol !== null}
                      className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {busyProtocol === req.protocol ? "…" : "✓ Aprovar"}
                    </button>
                    <button
                      onClick={() => void review(req, "reject")}
                      disabled={busyProtocol !== null}
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      ✕ Rejeitar
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* ═══ ABA LOJA DE TESTES ═══ */}
      {tab === "demo" && (
        <div className="space-y-5">
          {/* Explicação */}
          <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-5 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xl">🧪</span>
              <h2 className="font-bold text-slate-900">Cadastro de Comércio de Testes</h2>
            </div>
            <p className="text-sm text-slate-600">
              Cria uma loja pré-aprovada para apresentação. O catálogo e as integrações são de demonstração;
              não libera acesso real aos sandboxes de parceiros.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {["Loja pré-aprovada", "Catálogo de demonstração", "Modo demo local"].map((f) => (
                <span key={f} className="rounded-full bg-indigo-100 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  ✓ {f}
                </span>
              ))}
            </div>
          </div>

          {/* Resultado */}
          {demoResult && (
            <div className={`rounded-2xl border p-4 text-sm ${
              demoResult.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-100 bg-red-50 text-red-700"
            }`}>
              <p className="font-semibold">{demoResult.message}</p>
              {demoResult.tenant_id && (
                <p className="mt-1 font-mono text-xs opacity-80">Tenant ID: {demoResult.tenant_id}</p>
              )}
              {demoResult.type === "success" && (
                <p className="mt-2 text-xs text-emerald-700">
                  PIN configurado: <strong className="font-mono">{demoForm.pin}</strong> — use-o para importar o back-conf gerado.
                </p>
              )}
            </div>
          )}

          {/* Formulário */}
          <form onSubmit={(e) => void createDemoBusiness(e)}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-3">Dados da loja de testes</h3>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do negócio</span>
                <input required maxLength={120}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={demoForm.name}
                  onChange={(e) => setDemoForm({ ...demoForm, name: e.target.value })}
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do responsável</span>
                <input required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={demoForm.owner_name}
                  onChange={(e) => setDemoForm({ ...demoForm, owner_name: e.target.value })}
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">E-mail da conta autenticada</span>
                <input required type="email"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={demoForm.owner_email}
                  onChange={(e) => setDemoForm({ ...demoForm, owner_email: e.target.value })}
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Segmento</span>
                <select
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={demoForm.segment}
                  onChange={(e) => setDemoForm({ ...demoForm, segment: e.target.value })}
                >
                  <option>Restaurante & Delivery</option>
                  <option>Mercado & Conveniência</option>
                  <option>Farmácia & Saúde</option>
                  <option>Pet Shop</option>
                  <option>Outros Serviços</option>
                </select>
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Plano</span>
                <select
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={demoForm.tier}
                  onChange={(e) => setDemoForm({ ...demoForm, tier: e.target.value })}
                >
                  <option value="standard">Standard</option>
                  <option value="pro">Pro (Multicanal)</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </label>
            </div>

            <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-800 mb-2">PIN de ativação da loja de testes</p>
              <input
                type="text" maxLength={8} pattern="\d{6,8}"
                className="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest focus:border-amber-400 focus:outline-none"
                value={demoForm.pin}
                onChange={(e) => setDemoForm({ ...demoForm, pin: e.target.value.replace(/\D/g, "") })}
              />
              <p className="mt-1 text-[11px] text-amber-700">Este PIN será necessário para importar o back-conf gerado.</p>
            </div>

            <button
              type="submit"
              disabled={demoSaving}
              className="w-full rounded-2xl bg-indigo-600 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
            >
              {demoSaving ? "Criando loja de testes…" : "🧪 Criar e aprovar loja de testes"}
            </button>
          </form>

          {/* Instruções de uso do modo demo no frontend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900 text-sm">Como ativar o Modo Demo completo (sem back-conf)</h3>
            <p className="text-xs text-slate-500">
              Para apresentações que não precisam de autenticação real, adicione
              <code className="mx-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-indigo-700">VITE_DEMO_MODE=true</code>
              ao arquivo <code className="rounded bg-slate-100 px-1 font-mono text-xs">frontend/.env.local</code> e reinicie o frontend.
            </p>
            <div className="rounded-xl bg-slate-900 p-4 font-mono text-xs text-emerald-400">
              <p className="text-slate-400"># frontend/.env.local</p>
              <p>VITE_DEMO_MODE=true</p>
              <p>VITE_BACK_NODE_URL=http://localhost:3001</p>
            </div>
            <p className="text-xs text-slate-500">
              Com o modo demo ativo, o sistema exibe pedidos, catálogo, plataformas e entregadores com dados simulados.
              Nenhuma requisição real é feita às plataformas parceiras.
            </p>
          </div>
        </div>
      )}

      {tab === "infrastructure" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            <button
              onClick={() => setAdminSection("infrastructure")}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                adminSection === "infrastructure"
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Infraestrutura
            </button>
            <button
              onClick={() => setAdminSection("global")}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                adminSection === "global"
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              Visão Global
            </button>
          </div>
          {adminSection === "infrastructure" ? (
            <AdminPortalView />
          ) : (
            <SuperAdminDashboardView />
          )}
        </div>
      )}
    </section>
  );
};
