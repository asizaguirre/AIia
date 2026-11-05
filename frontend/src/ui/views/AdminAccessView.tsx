import { useCallback, useEffect, useState } from "react";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import {
  AdminAccessService,
  type AdminAccessRequest,
  type AdminBusinessRegistration,
  type AdminUserAccess,
} from "../../core/services/AdminAccessService";

export default function AdminAccessView() {
  const admin = GoogleAuthService.getCurrentUser();
  const [users, setUsers] = useState<AdminUserAccess[]>([]);
  const [requests, setRequests] = useState<AdminAccessRequest[]>([]);
  const [businesses, setBusinesses] = useState<AdminBusinessRegistration[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nextUsers, nextRequests, nextBusinesses] = await Promise.all([
        AdminAccessService.getUsers(),
        AdminAccessService.getRequests(),
        AdminAccessService.getPendingBusinesses(),
      ]);
      setUsers(nextUsers);
      setRequests(nextRequests);
      setBusinesses(nextBusinesses);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar os acessos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (admin?.isAdmin) void refresh();
  }, [admin?.isAdmin, refresh]);

  if (!admin?.isAdmin) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <h2 className="text-lg font-semibold">Acesso restrito</h2>
        <p className="mt-2 text-sm">Esta área é exclusiva para administradores autenticados.</p>
      </section>
    );
  }

  const addUser = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("add");
    setError("");
    setNotice("");
    try {
      await AdminAccessService.addUser(email.trim(), name.trim());
      setEmail("");
      setName("");
      setNotice("Acesso concedido.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível conceder o acesso.");
    } finally {
      setBusy(null);
    }
  };

  const reviewRequest = async (request: AdminAccessRequest, approve: boolean) => {
    const action = approve ? "aprovar" : "recusar";
    if (!window.confirm(`Confirma ${action} o acesso de ${request.email}?`)) return;
    setBusy(request.id);
    setError("");
    setNotice("");
    try {
      if (approve) await AdminAccessService.approveRequest(request.id);
      else await AdminAccessService.rejectRequest(request.id);
      setNotice(approve ? `Acesso concedido a ${request.email}.` : `Solicitação de ${request.email} recusada.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Não foi possível ${action} o acesso.`);
    } finally {
      setBusy(null);
    }
  };

  const revokeUser = async (user: AdminUserAccess) => {
    if (!window.confirm(`Revogar o acesso de ${user.email}? A ação não pode ser desfeita.`)) return;
    setBusy(user.id);
    setError("");
    setNotice("");
    try {
      await AdminAccessService.revokeUser(user.id);
      setNotice(`Acesso de ${user.email} revogado.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível revogar o acesso.");
    } finally {
      setBusy(null);
    }
  };

  const reviewBusiness = async (business: AdminBusinessRegistration, approve: boolean) => {
    const action = approve ? "aprovar" : "rejeitar";
    const confirmation = approve
      ? `Aprovar o cadastro de ${business.business_name} (${business.owner_email})? Isso provisionará o tenant e permitirá gerar o back-conf.`
      : `Rejeitar o cadastro de ${business.business_name} (${business.owner_email})?`;
    if (!window.confirm(confirmation)) return;
    setBusy(business.protocol);
    setError("");
    setNotice("");
    try {
      if (approve) await AdminAccessService.approveBusiness(business.protocol);
      else await AdminAccessService.rejectBusiness(business.protocol);
      setNotice(
        approve
          ? `Cadastro de ${business.business_name} aprovado. O proprietário deve atualizar o status e gerar o back-conf com o PIN cadastrado.`
          : `Cadastro de ${business.business_name} rejeitado.`,
      );
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Não foi possível ${action} o cadastro.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-5" aria-label="Gerenciamento de acessos">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Acessos</h2>
          <p className="mt-1 text-sm text-slate-600">
            Conceda, aprove ou revogue acesso à plataforma. Administradores definidos em ADMIN_EMAILS são gerenciados na configuração do servidor.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

      <form onSubmit={(event) => void addUser(event)} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_1fr_auto]">
        <label className="text-xs font-semibold text-slate-700">
          E-mail
          <input
            required
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Nome
          <input
            type="text"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={busy !== null || loading}
          className="self-end rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy === "add" ? "Concedendo…" : "Conceder acesso"}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-slate-900">Solicitações pendentes</h3>
            <p className="mt-1 text-xs text-slate-500">{requests.length} solicitação(ões)</p>
          </div>
        </div>
        {requests.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Nenhuma solicitação pendente.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900">{request.name || request.email}</p>
                  <p className="text-sm text-slate-600">{request.email}</p>
                  <p className="mt-1 text-xs text-slate-400">{new Date(request.createdAt).toLocaleString("pt-BR")}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void reviewRequest(request, true)}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Aprovar
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void reviewRequest(request, false)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                  >
                    Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
        <div className="mb-3">
          <h3 className="font-semibold text-slate-900">Cadastros de negócio pendentes</h3>
          <p className="mt-1 text-xs text-slate-500">
            Aprovação necessária para provisionar o negócio. É diferente de conceder acesso à plataforma.
            {` ${businesses.length} cadastro(s)`}
          </p>
        </div>
        {businesses.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Nenhum cadastro de negócio pendente.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {businesses.map((business) => (
              <li key={business.protocol} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-900">{business.business_name}</p>
                  <p className="text-sm text-slate-600">{business.owner_name} · {business.owner_email}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Protocolo {business.protocol} · {business.segment} · Plano {business.tier_requested} ·{" "}
                    {new Date(business.submitted_at).toLocaleString("pt-BR")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void reviewBusiness(business, true)}
                    className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Aprovar cadastro
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void reviewBusiness(business, false)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                  >
                    Rejeitar cadastro
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3">
          <h3 className="font-semibold text-slate-900">Acessos concedidos</h3>
          <p className="mt-1 text-xs text-slate-500">{users.length} usuário(s)</p>
        </div>
        {users.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Nenhum acesso concedido manualmente.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {users.map((user) => {
              const isSelf = user.email.toLowerCase() === admin.email.toLowerCase();
              return (
                <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-slate-900">{user.name || user.email}</p>
                    <p className="text-sm text-slate-600">{user.email}</p>
                    <p className="mt-1 text-xs text-slate-400">Concedido em {new Date(user.createdAt).toLocaleString("pt-BR")}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null || isSelf}
                    title={isSelf ? "Não é possível revogar o acesso da sessão administrativa atual." : undefined}
                    onClick={() => void revokeUser(user)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Revogar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </section>
  );
}
