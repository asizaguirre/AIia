import React, { useCallback, useEffect, useState } from "react";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";

interface BusinessRequest {
  protocol: string;
  business_name: string;
  owner_email: string;
  owner_name: string;
  segment: string;
  tier_requested: string;
  submitted_at: number;
}

const API_ROOT = (import.meta.env.VITE_BACK_NODE_URL || "").replace(/\/+$/, "");

export const AdminApprovalsView: React.FC = () => {
  const [requests, setRequests] = useState<BusinessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyProtocol, setBusyProtocol] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    const admin = GoogleAuthService.getCurrentUser();
    if (!admin?.isAdmin) throw new Error("Esta tela é exclusiva para administradores.");
    const response = await fetch(`${API_ROOT}/api/admin/business/pending`, {
      headers: { Authorization: `Bearer ${admin.googleToken}` },
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || `Falha ao carregar solicitações (${response.status}).`);
    }
    setRequests(result);
  }, []);

  useEffect(() => {
    setLoading(true);
    loadPending()
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Falha ao consultar pendências."))
      .finally(() => setLoading(false));
  }, [loadPending]);

  const review = async (request: BusinessRequest, action: "approve" | "reject") => {
    const admin = GoogleAuthService.getCurrentUser();
    if (!admin?.isAdmin) {
      setError("Esta sessão não possui permissão administrativa.");
      return;
    }
    setBusyProtocol(request.protocol);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(
        `${API_ROOT}/api/admin/business/${encodeURIComponent(request.protocol)}/${action}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${admin.googleToken}`,
          },
          body: JSON.stringify(action === "approve" ? {} : {
            reason: "Solicitação rejeitada pelo administrador.",
          }),
        }
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || `Falha ao ${action === "approve" ? "aprovar" : "rejeitar"} (${response.status}).`);
      }
      setMessage(
        action === "approve"
          ? `Aprovado: ${request.business_name}. O proprietário poderá obter o back-conf com o PIN.`
          : `Solicitação rejeitada: ${request.business_name}.`
      );
      await loadPending();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao atualizar a solicitação.");
    } finally {
      setBusyProtocol(null);
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Aprovação de negócios</h1>
          <p className="text-sm text-slate-400 mt-1">
            Aprovações são transacionais no PostgreSQL. O token nunca é exibido nesta tela.
          </p>
        </div>
        <button
          onClick={() => {
            setLoading(true);
            loadPending()
              .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Falha ao atualizar."))
              .finally(() => setLoading(false));
          }}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-sm"
        >
          Atualizar
        </button>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">{error}</div>}
      {message && <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm">{message}</div>}

      {loading ? (
        <p className="text-slate-400">Carregando solicitações…</p>
      ) : requests.length === 0 ? (
        <div className="p-8 rounded-xl border border-slate-800 bg-slate-900 text-center text-slate-400">
          Não há negócios pendentes.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <article key={request.protocol} className="p-5 rounded-xl border border-slate-800 bg-slate-900">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-white">{request.business_name}</h2>
                  <p className="text-sm text-slate-300">{request.owner_name} · {request.owner_email}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {request.segment} · plano {request.tier_requested} · protocolo {request.protocol}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Enviado {new Date(request.submitted_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => void review(request, "approve")}
                    disabled={busyProtocol !== null}
                    className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-sm text-white"
                  >
                    {busyProtocol === request.protocol ? "Processando…" : "Aprovar"}
                  </button>
                  <button
                    onClick={() => void review(request, "reject")}
                    disabled={busyProtocol !== null}
                    className="px-4 py-2 rounded-lg bg-rose-900 hover:bg-rose-800 disabled:opacity-50 text-sm text-white"
                  >
                    Rejeitar
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
