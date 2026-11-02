import { useCallback, useEffect, useState } from "react";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import {
  AdminPortalService,
  type SystemHealth,
  type SystemMetrics,
} from "../../core/services/AdminPortalService";

export const SuperAdminDashboardView = () => {
  const user = GoogleAuthService.getCurrentUser();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextHealth, nextMetrics] = await Promise.all([
        AdminPortalService.getSystemHealth(),
        AdminPortalService.getSystemMetrics(),
      ]);
      setHealth(nextHealth);
      setMetrics(nextMetrics);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível consultar a visão global.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.isAdmin) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [refresh, user?.isAdmin]);

  if (!user?.isAdmin) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <h2 className="text-lg font-semibold">Acesso restrito</h2>
        <p className="mt-2 text-sm">Esta área é exclusiva para administradores autenticados.</p>
      </section>
    );
  }

  const summary = metrics?.summary ?? {};
  const services = health?.nodes.flatMap((node) => node.services) ?? [];
  const runningCount = services.filter((service) => service.status === "RUNNING").length;

  return (
    <section className="space-y-5" aria-label="Visão global do sistema">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Visão Global</h2>
          <p className="mt-1 text-sm text-slate-600">
            Saúde do Back-Node e métricas reais do processo da API. Dados atualizados a cada 30 segundos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "Atualizando…" : "Atualizar agora"}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Falha ao consultar a visão global: {error}
        </div>
      )}

      {health && metrics && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Estado do nó</p>
              <p className="mt-2 text-xl font-bold text-slate-900">{health.overallStatus}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Serviços respondendo</p>
              <p className="mt-2 text-xl font-bold text-slate-900">{runningCount} / {services.length}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Memória JVM em uso</p>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {formatBytes(summary.jvmUsedMemoryBytes)}
              </p>
              <p className="mt-1 text-xs text-slate-500">máximo {formatBytes(summary.jvmMaxMemoryBytes)}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tempo ligado da API</p>
              <p className="mt-2 text-xl font-bold text-slate-900">
                {typeof summary.jvmUptimeMs === "number"
                  ? `${Math.floor(summary.jvmUptimeMs / 60_000)} min`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {typeof summary.availableProcessors === "number"
                  ? `${summary.availableProcessors} CPUs visíveis`
                  : "CPU indisponível"}
              </p>
            </article>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="font-semibold text-slate-900">Resumo por nó</h3>
            <div className="mt-3 divide-y divide-slate-100">
              {metrics.nodes.map((node) => (
                <div key={node.nodeId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-slate-900">{node.nodeName}</p>
                    <p className="text-xs text-slate-500">
                      {node.healthyCount} serviço(s) saudáveis de {node.serviceCount}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    {node.installed ? "Instalado" : "Não instalado"}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              O painel mede o processo da API e as dependências acessíveis pelo Back-Node; não representa métricas de host, rede ou outros nós remotos.
            </p>
          </section>
        </>
      )}

      {!error && loading && !health && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          Carregando dados reais do Back-Node…
        </div>
      )}
    </section>
  );
};

function formatBytes(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = value / 1024;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return `${amount.toFixed(1)} ${units[unitIndex]}`;
}
