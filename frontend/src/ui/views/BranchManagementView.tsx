import { useCallback, useEffect, useState } from "react";
import { AdminAccessService, AdminBranch, AdminBranchUser, CreateBranchUserRequest, UpdateBranchRequest } from "../../core/services/AdminAccessService";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";

type BranchTab = "list" | "users";

interface BranchManagementViewProps {
  initialTab?: BranchTab;
}

export const BranchManagementView: React.FC<BranchManagementViewProps> = ({
  initialTab = "list",
}) => {
  const admin = GoogleAuthService.getCurrentUser();
  const [branches, setBranches] = useState<AdminBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<AdminBranch | null>(null);
  const [branchUsers, setBranchUsers] = useState<AdminBranchUser[]>([]);
  const [tab, setTab] = useState<BranchTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Forms
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState<UpdateBranchRequest>({});
  const [newUserForm, setNewUserForm] = useState<CreateBranchUserRequest>({
    email: "",
    password: "",
    role: "BRANCH_MANAGER",
  });
  const [busy, setBusy] = useState<string | null>(null);

  const refreshBranches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await AdminAccessService.getBranches();
      setBranches(data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar as filiais.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBranchDetails = useCallback(async (branch: AdminBranch) => {
    setSelectedBranch(branch);
    setEditMode(false);
    setEditForm({});
    setBranchUsers([]);
    setError("");
    setNotice("");
    try {
      const users = await AdminAccessService.getBranchUsers(branch.branchId);
      setBranchUsers(users);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar usuários da filial.");
    }
  }, []);

  const handleEditBranch = async (branch: AdminBranch) => {
    setEditForm({
      name: branch.name,
      slug: branch.slug,
      title: branch.title,
      description: branch.description,
      pickupAddress: branch.pickupAddress,
      pickupNeighborhood: branch.pickupNeighborhood,
      pickupCity: branch.pickupCity,
      pickupState: branch.pickupState,
      pickupCep: branch.pickupCep,
      pickupNotes: branch.pickupNotes,
      businessSegment: branch.businessSegment,
      businessSegmentOther: branch.businessSegmentOther,
      specialties: branch.specialties,
      keyIngredients: branch.keyIngredients,
      targetAudience: branch.targetAudience,
      targetTicket: branch.targetTicket,
      targetMargin: branch.targetMargin,
      businessTone: branch.businessTone,
      marketFocus: branch.marketFocus,
      inheritMatrizSegment: branch.inheritMatrizSegment,
      isActive: branch.isActive,
    });
    setEditMode(true);
  };

  const saveBranch = async () => {
    if (!selectedBranch) return;
    setBusy("save");
    setError("");
    setNotice("");
    try {
      const updated = await AdminAccessService.updateBranch(selectedBranch.branchId, editForm);
      setNotice("Filial atualizada com sucesso.");
      setEditMode(false);
      await refreshBranches();
      const refreshedBranch = branches.find(b => b.branchId === selectedBranch.branchId);
      if (refreshedBranch) loadBranchDetails(refreshedBranch);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível atualizar a filial.");
    } finally {
      setBusy(null);
    }
  };

  const deleteBranch = async (branch: AdminBranch) => {
    if (!window.confirm(`Excluir a filial "${branch.name}"? Esta ação não pode ser desfeita.`)) return;
    setBusy(branch.branchId);
    setError("");
    setNotice("");
    try {
      await AdminAccessService.deleteBranch(branch.branchId);
      setNotice(`Filial "${branch.name}" excluída.`);
      setSelectedBranch(null);
      await refreshBranches();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível excluir a filial.");
    } finally {
      setBusy(null);
    }
  };

  const createBranchUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranch) return;
    setBusy("createUser");
    setError("");
    setNotice("");
    try {
      await AdminAccessService.createBranchUser(selectedBranch.branchId, newUserForm);
      setNotice("Usuário da filial criado com sucesso.");
      setNewUserForm({ email: "", password: "", role: "BRANCH_MANAGER" });
      const users = await AdminAccessService.getBranchUsers(selectedBranch.branchId);
      setBranchUsers(users);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar o usuário.");
    } finally {
      setBusy(null);
    }
  };

  const resetUserPassword = async (user: AdminBranchUser) => {
    if (!selectedBranch) return;
    if (!window.confirm(`Gerar token de redefinição de senha para ${user.email}?`)) return;
    setBusy(user.userId);
    setError("");
    setNotice("");
    try {
      const result = await AdminAccessService.requestPasswordResetForUser(selectedBranch.branchId, user.userId);
      setNotice(`Token de redefinição gerado: ${result.resetToken} (expira em ${result.expiresAt}). Em produção, seria enviado por e-mail.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível gerar token de redefinição.");
    } finally {
      setBusy(null);
    }
  };

  const deactivateBranchUser = async (user: AdminBranchUser) => {
    if (!selectedBranch) return;
    if (!window.confirm(`Desativar o usuário ${user.email}?`)) return;
    setBusy(user.userId);
    setError("");
    setNotice("");
    try {
      await AdminAccessService.deactivateBranchUser(selectedBranch.branchId, user.userId);
      setNotice(`Usuário ${user.email} desativado.`);
      const users = await AdminAccessService.getBranchUsers(selectedBranch.branchId);
      setBranchUsers(users);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível desativar o usuário.");
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (admin?.isAdmin) void refreshBranches();
  }, [admin?.isAdmin, refreshBranches]);

  if (!admin?.isAdmin) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <h2 className="text-lg font-semibold">Acesso restrito</h2>
        <p className="mt-2 text-sm">Esta área é exclusiva para administradores autenticados.</p>
      </section>
    );
  }

  return (
    <section className="space-y-5" aria-label="Gerenciamento de Filiais">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Gerenciamento de Filiais</h2>
          <p className="mt-1 text-sm text-slate-600">
            Cadastre, edite e exclua filiais. Gerencie usuários e redefina senhas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshBranches()}
          disabled={loading}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

      <nav className="flex flex-wrap gap-2" aria-label="Abas de gerenciamento">
        <button
          type="button"
          aria-current={tab === "list" ? "page" : undefined}
          onClick={() => setTab("list")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            tab === "list"
              ? "bg-indigo-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          <span aria-hidden="true">🏪</span> Filiais ({branches.length})
        </button>
        <button
          type="button"
          aria-current={tab === "users" ? "page" : undefined}
          onClick={() => setTab("users")}
          disabled={!selectedBranch}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            tab === "users"
              ? "bg-indigo-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          }`}
        >
          <span aria-hidden="true">👥</span> Usuários
        </button>
      </nav>

      {tab === "list" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3">
            <h3 className="font-semibold text-slate-900">Lista de Filiais</h3>
            <p className="mt-1 text-xs text-slate-500">{branches.length} filial(is) cadastrada(s)</p>
          </div>
          {branches.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 text-center">Nenhuma filial cadastrada.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="pb-3 pr-4">Nome</th>
                    <th className="pb-3 pr-4">Slug</th>
                    <th className="pb-3 pr-4">Cidade/Estado</th>
                    <th className="pb-3 pr-4">Segmento</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 pr-4">Usuários</th>
                    <th className="pb-3 pr-4">PINs Pendentes</th>
                    <th className="pb-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branches.map((branch) => (
                    <tr key={branch.branchId} className={selectedBranch?.branchId === branch.branchId ? "bg-indigo-50" : ""}>
                      <td className="py-3 pr-4 font-medium text-slate-900">{branch.name}</td>
                      <td className="py-3 pr-4 text-slate-600 font-mono text-xs">{branch.slug}</td>
                      <td className="py-3 pr-4 text-slate-600">
                        {branch.pickupCity}/{branch.pickupState}
                      </td>
                      <td className="py-3 pr-4 text-slate-600 capitalize">{branch.businessSegment}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          branch.isActive ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                        }`}>
                          {branch.isActive ? "Ativa" : "Inativa"}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{branch.activeUsers}</td>
                      <td className="py-3 pr-4 text-slate-600">{branch.pendingPins}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => loadBranchDetails(branch)}
                            disabled={busy !== null}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                            title="Ver detalhes e gerenciar usuários"
                          >
                            {selectedBranch?.branchId === branch.branchId ? "Selecionada" : "Gerenciar"}
                          </button>
                          {selectedBranch?.branchId === branch.branchId && !editMode && (
                            <button
                              type="button"
                              onClick={() => handleEditBranch(branch)}
                              disabled={busy !== null}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              title="Editar filial"
                            >
                              Editar
                            </button>
                          )}
                          {selectedBranch?.branchId === branch.branchId && editMode && (
                            <>
                              <button
                                type="button"
                                onClick={saveBranch}
                                disabled={busy !== null}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                Salvar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditMode(false)}
                                disabled={busy !== null}
                                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                Cancelar
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteBranch(branch)}
                            disabled={busy !== null || selectedBranch?.branchId === branch.branchId}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Excluir filial (soft delete)"
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "users" && selectedBranch && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Usuários da Filial: {selectedBranch.name}</h3>
                <p className="mt-1 text-xs text-slate-500">Slug: {selectedBranch.slug} • {branchUsers.length} usuário(s)</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBranch(null)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ← Voltar às filiais
              </button>
            </div>

            {editMode && (
              <form onSubmit={saveBranch} className="mb-5 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-semibold text-slate-700">
                  Nome
                  <input
                    type="text"
                    value={editForm.name || ""}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Slug
                  <input
                    type="text"
                    value={editForm.slug || ""}
                    onChange={(e) => setEditForm({ ...editForm, slug: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Título
                  <input
                    type="text"
                    value={editForm.title || ""}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Cidade
                  <input
                    type="text"
                    value={editForm.pickupCity || ""}
                    onChange={(e) => setEditForm({ ...editForm, pickupCity: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Endereço de Retirada
                  <input
                    type="text"
                    value={editForm.pickupAddress || ""}
                    onChange={(e) => setEditForm({ ...editForm, pickupAddress: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Estado
                  <input
                    type="text"
                    value={editForm.pickupState || ""}
                    onChange={(e) => setEditForm({ ...editForm, pickupState: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    maxLength={2}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  CEP
                  <input
                    type="text"
                    value={editForm.pickupCep || ""}
                    onChange={(e) => setEditForm({ ...editForm, pickupCep: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Segmento
                  <select
                    value={editForm.businessSegment || ""}
                    onChange={(e) => setEditForm({ ...editForm, businessSegment: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="comercio_geral">Comércio Geral</option>
                    <option value="alimenticio">Alimentício</option>
                    <option value="moda">Moda</option>
                    <option value="beleza">Beleza</option>
                    <option value="saude">Saúde</option>
                    <option value="tecnologia">Tecnologia</option>
                    <option value="servicos">Serviços</option>
                    <option value="outros">Outros</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select
                    value={String(editForm.isActive ?? true)}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.value === "true" })}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="true">Ativa</option>
                    <option value="false">Inativa</option>
                  </select>
                </label>
              </form>
            )}

            <form onSubmit={createBranchUser} className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_1fr_auto_auto]">
              <label className="text-xs font-semibold text-slate-700">
                E-mail
                <input
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={254}
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  placeholder="usuario@filial.com"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Senha (mín. 8 caracteres)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                  placeholder="••••••••"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Função
                <select
                  value={newUserForm.role}
                  onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value as "BRANCH_MANAGER" | "BRANCH_STAFF" })}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                >
                  <option value="BRANCH_MANAGER">Gerente da Filial</option>
                  <option value="BRANCH_STAFF">Equipe da Filial</option>
                </select>
              </label>
              <button
                type="submit"
                disabled={busy !== null || !newUserForm.email || !newUserForm.password}
                className="self-end rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy === "createUser" ? "Criando…" : "Criar Usuário"}
              </button>
            </form>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3">
                <h4 className="font-semibold text-slate-900">Usuários Cadastrados</h4>
                <p className="mt-1 text-xs text-slate-500">{branchUsers.length} usuário(s)</p>
              </div>
              {branchUsers.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 text-center">Nenhum usuário cadastrado nesta filial.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {branchUsers.map((user) => (
                    <li key={user.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-medium text-slate-900">{user.email}</p>
                        <p className="text-sm text-slate-600">
                          {user.role} • {user.isActive ? "Ativo" : "Inativo"}
                          {user.lastLoginAt && ` • Último login: ${new Date(user.lastLoginAt).toLocaleString("pt-BR")}`}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">Criado em {new Date(user.createdAt).toLocaleString("pt-BR")}</p>
                      </div>
                      <div className="flex gap-2">
                        {user.isActive && (
                          <>
                            <button
                              type="button"
                              onClick={() => resetUserPassword(user)}
                              disabled={busy !== null}
                              className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                              title="Gerar token de redefinição de senha"
                            >
                              Reset Senha
                            </button>
                            <button
                              type="button"
                              onClick={() => deactivateBranchUser(user)}
                              disabled={busy !== null}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                              title="Desativar usuário"
                            >
                              Desativar
                            </button>
                          </>
                        )}
                        {!user.isActive && (
                          <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-500">
                            Inativo
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </section>
        </>
      )}

      {tab === "users" && !selectedBranch && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-amber-800">
          <h3 className="font-semibold">Selecione uma filial</h3>
          <p className="mt-2 text-sm">Clique em "Gerenciar" na aba Filiais para ver e gerenciar os usuários.</p>
        </section>
      )}
    </section>
  );
};

export default BranchManagementView;