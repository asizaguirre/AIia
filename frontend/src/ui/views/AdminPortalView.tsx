import { useCallback, useEffect, useState } from "react";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import {
  AdminPortalService,
  type NodeStatus,
  type PortCheckResult,
  type SystemHealth,
  type SystemMetrics,
} from "../../core/services/AdminPortalService";

function statusStyle(status: string): string {
  if (["RUNNING", "HEALTHY", "UP"].includes(status)) {
    return "bg-emerald-100 text-emerald-800";
  }
  if (["OPTIONAL", "UNAVAILABLE", "DEGRADED"].includes(status)) {
    return "bg-amber-100 text-amber-900";
  }
  return "bg-rose-100 text-rose-800";
}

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

export default function AdminPortalView() {
  const user = GoogleAuthService.getCurrentUser();
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [nodes, setNodes] = useState<NodeStatus[]>([]);
  const [ports, setPorts] = useState<PortCheckResult | null>(null);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextHealth, nextServices, nextPorts, nextMetrics] = await Promise.all([
        AdminPortalService.getSystemHealth(),
        AdminPortalService.getAllServices(),
        AdminPortalService.getPortRegistry(),
        AdminPortalService.getSystemMetrics(),
      ]);
      setHealth(nextHealth);
      setNodes(nextServices);
      setPorts(nextPorts);
      setMetrics(nextMetrics);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a infraestrutura.");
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
  const serviceCount = nodes.reduce((total, node) => total + node.services.length, 0);
  const runningCount = nodes.reduce(
    (total, node) => total + node.services.filter((service) => service.status === "RUNNING").length,
    0
  );

  return (
    <section className="space-y-5" aria-label="Infraestrutura do AlEx Grid">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Infraestrutura</h2>
          <p className="mt-1 text-sm text-slate-600">
            Estado real dos serviços, métricas e portas configuradas do Back-Node.
            Atualização automática a cada 30 segundos.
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
          Falha ao consultar o painel: {error}
        </div>
      )}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Deploy, backup/restauração e controle de serviços ainda não estão conectados a endpoints
        administrativos no Back-Node. Esta tela apresenta somente os dados operacionais disponíveis.
      </div>

      {!error && loading && !health && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          Consultando os serviços do Back-Node…
        </div>
      )}

      {health && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Saúde geral</p>
              <span className={`mt-2 inline-flex rounded-full px-3 py-1 text-sm font-bold ${statusStyle(health.overallStatus)}`}>
                {health.overallStatus}
              </span>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Serviços ativos</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{runningCount} / {serviceCount}</p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Memória do processo API</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {formatBytes(summary.jvmUsedMemoryBytes)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                de {formatBytes(summary.jvmMaxMemoryBytes)} alocados à JVM
              </p>
            </article>
            <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CPU disponível à JVM</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {typeof summary.availableProcessors === "number" ? summary.availableProcessors : "—"}
              </p>
              <p className="mt-1 text-xs text-slate-500">processadores visíveis no container</p>
            </article>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">Serviços do Back-Node</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Estado medido por verificações HTTP ou conexão real ao PostgreSQL. n8n é opcional para o atendente público.
                </p>
              </div>
              <span className="text-xs text-slate-500">Última leitura: {new Date(health.timestamp).toLocaleTimeString()}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {nodes.flatMap((node) =>
                node.services.map((service) => (
                  <article key={`${node.nodeId}-${service.id}`} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-slate-900">{service.name}</h4>
                        <p className="mt-1 text-xs text-slate-500">{node.nodeName}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyle(service.health)}`}>
                        {service.health}
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-slate-600">Verificação: {service.labels.probe}</p>
                    <p className="mt-1 text-xs text-slate-600">Porta publicada: {service.ports || "interna"}</p>
                  </article>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4">
              <h3 className="font-semibold text-slate-900">Registro de portas</h3>
              <p className="mt-1 text-xs text-slate-500">
                Mapeamentos configurados no Compose; não representa uma varredura de processos no host.
              </p>
            </div>
            {ports && (
              <>
                {ports.conflicts.length > 0 && (
                  <div role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
                    Foram encontrados {ports.conflicts.length} conflitos entre portas configuradas.
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Serviço</th>
                        <th className="px-3 py-2">Nó</th>
                        <th className="px-3 py-2">Bind</th>
                        <th className="px-3 py-2">Porta</th>
                        <th className="px-3 py-2">Exposição pública</th>
                        <th className="px-3 py-2">Serviço respondendo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ports.ports.map((port) => (
                        <tr key={port.key}>
                          <td className="px-3 py-3 font-medium text-slate-900">{port.serviceName}</td>
                          <td className="px-3 py-3 text-slate-600">{port.node}</td>
                          <td className="px-3 py-3 font-mono text-xs text-slate-600">{port.bindIp}</td>
                          <td className="px-3 py-3 font-mono text-slate-800">{port.port}</td>
                          <td className="px-3 py-3">{port.publicExposed ? "Sim" : "Não"}</td>
                          <td className="px-3 py-3">
                            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${port.inUse ? statusStyle("RUNNING") : statusStyle("STOPPED")}`}>
                              {port.inUse ? "Sim" : "Não"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            Ações de iniciar/parar/reiniciar, rebuild, alteração de portas, edição de configuração,
            backup e restore continuam desabilitadas até existir um executor de privilégio mínimo
            com autorização e auditoria no servidor. Nenhuma dessas ações é simulada nesta tela.
          </div>
        </>
      )}
    </section>
  );
}
