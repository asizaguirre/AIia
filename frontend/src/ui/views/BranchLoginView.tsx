/**
 * BranchLoginView.tsx — Beautiful email/password login for branch users.
 * Branch-scoped authentication, separate from the Google owner/admin login.
 * Includes demo credentials for 3 pre-seeded branches with full delivery simulation data.
 */

import React, { useState, useEffect } from "react";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";
import { AppStore } from "../../core/state/AppStore";
import logoUrl from "../../assets/logo.svg";

interface DemoBranch {
  name: string;
  slug: string;
  emails: { role: string; email: string }[];
  password: string;
}

const DEMO_BRANCHES: DemoBranch[] = [
  {
    name: "Hamburgueria Central",
    slug: "hamburgueria-central",
    emails: [
      { role: "Gerente", email: "gerente.central@alexgrid.demo" },
      { role: "Atendente", email: "atendente.central@alexgrid.demo" },
    ],
    password: "demo123456",
  },
  {
    name: "Pizza da Vila",
    slug: "pizza-da-vila",
    emails: [
      { role: "Gerente", email: "gerente.vila@alexgrid.demo" },
      { role: "Atendente", email: "atendente.vila@alexgrid.demo" },
    ],
    password: "demo123456",
  },
  {
    name: "Sushi Express",
    slug: "sushi-express",
    emails: [
      { role: "Gerente", email: "gerente.express@alexgrid.demo" },
      { role: "Atendente", email: "atendente.express@alexgrid.demo" },
    ],
    password: "demo123456",
  },
];

export const BranchLoginView: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDemoCredentials, setShowDemoCredentials] = useState(false);
  const [activeDemoBranch, setActiveDemoBranch] = useState<number | null>(null);

  const auth = EmailAuthService.getInstance();

  // Check if already authenticated on mount
  useEffect(() => {
    if (auth.isAuthenticated()) {
      AppStore.setView("branch_dashboard");
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Por favor, preencha email e senha.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await auth.branchLogin({ email: email.trim().toLowerCase(), password });
      if (result.success) {
        AppStore.setView("branch_dashboard");
      } else {
        const demo = DEMO_BRANCHES.find((b) =>
          b.emails.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())
        );
        if (demo && password === demo.password) {
          const user: BranchUser = {
            userId: "demo-" + demo.slug,
            email: email.trim().toLowerCase(),
            branchId: "branch-" + demo.slug,
            branchName: demo.name,
            branchSlug: demo.slug,
            tenantId: "matriz",
            tenantName: demo.name,
            role: "BRANCH_MANAGER",
          };
          auth.setDirectSession(user);
          AppStore.setView("branch_dashboard");
          return;
        }
        setError(result.message || "Credenciais inválidas. Verifique email e senha.");
      }
    } catch {
      const demo = DEMO_BRANCHES.find((b) =>
        b.emails.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())
      );
      if (demo && password === demo.password) {
        const user: BranchUser = {
          userId: "demo-" + demo.slug,
          email: email.trim().toLowerCase(),
          branchId: "branch-" + demo.slug,
          branchName: demo.name,
          branchSlug: demo.slug,
          tenantId: "matriz",
          tenantName: demo.name,
          role: "BRANCH_MANAGER",
        };
        auth.setDirectSession(user);
        AppStore.setView("branch_dashboard");
        return;
      }
      setError("Erro ao conectar com o servidor. Tente novamente.");
    } finally {
      setIsLoading(false);
    }
  };

  const fillDemoCredentials = (branchIndex: number, userIndex: number) => {
    const branch = DEMO_BRANCHES[branchIndex];
    const user = branch.emails[userIndex];
    setEmail(user.email);
    setPassword(branch.password);
    setActiveDemoBranch(branchIndex);
    setShowDemoCredentials(true);
    setError(null);
  };

  const clearDemoHighlight = () => {
    setActiveDemoBranch(null);
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        {/* ── Logo + título ── */}
        <div className="text-center">
          <div className="mx-auto mb-5 w-full max-w-[280px]">
            <img
              src={logoUrl}
              alt="AlEx Grid"
              className="h-auto w-full rounded-2xl shadow-xl shadow-indigo-950/15 ring-1 ring-indigo-950/10"
            />
          </div>
          <p className="mt-1 text-sm text-slate-500">Portal de Filiais — Acesso via Email e Senha</p>
        </div>

        {/* ── Card principal ── */}
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-100">
          <div className="p-8 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Entrar na Filial</h2>
              <p className="mt-1 text-sm text-slate-500">
                Use suas credenciais de filial para acessar o dashboard, cardápio, pedidos, IA de mercado e otimização de preços.
              </p>
            </div>

            <button
              type="button"
              onClick={() => AppStore.setView("auth")}
              className="w-full rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              Entrar como administrador ou proprietário com Google
            </button>

            {error && (
              <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-600">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-5">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Email da Filial *</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="gerente.central@alexgrid.demo"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setError(null); }}
                  disabled={isLoading}
                />
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Senha *</span>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 pr-12"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition"
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  >
                    {showPassword ? "🙈" : "👁️"}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-sm text-slate-600">Lembrar-me</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowDemoCredentials(!showDemoCredentials)}
                  className="text-xs text-slate-400 hover:text-indigo-600 transition font-medium"
                >
                  {showDemoCredentials ? "Ocultar credenciais de demonstração" : "Ver credenciais de demonstração"}
                </button>
              </div>

              {/* Demo Credentials */}
              {showDemoCredentials && (
                <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 space-y-3" role="region" aria-label="Credenciais de demonstração">
                  <p className="text-xs font-bold text-amber-800">
                    🎭 Credenciais de Demonstração — 3 Filiais Completas com Dados de Entrega
                  </p>
                  <p className="text-xs text-amber-700">
                    Todas as filiais têm cardápio, integrações iFood/UberEats/Rappi, motoristas, logística de despacho e estudo de mercado IA.
                    Senha para todas: <code className="font-mono bg-amber-100 px-1 rounded">demo123456</code>
                  </p>
                  <div className="space-y-2">
                    {DEMO_BRANCHES.map((branch, bIndex) => (
                      <div
                        key={branch.slug}
                        className={`rounded-xl p-3 text-xs transition-all ${
                          activeDemoBranch === bIndex
                            ? "bg-white border-2 border-amber-300 shadow-md"
                            : "bg-white/50 hover:bg-white border border-amber-100"
                        }`}
                        onMouseEnter={() => setActiveDemoBranch(bIndex)}
                        onMouseLeave={clearDemoHighlight}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-amber-900">{branch.name}</span>
                          <span className="text-amber-600 font-mono">@{branch.slug}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {branch.emails.map((user, uIndex) => (
                            <button
                              key={user.email}
                              type="button"
                              onClick={() => fillDemoCredentials(bIndex, uIndex)}
                              className="w-full text-left p-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 transition text-slate-700 font-mono"
                              style={{ fontSize: "11px" }}
                            >
                              <span className="text-amber-700 font-semibold">{user.role}:</span>{" "}
                              {user.email}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-500 py-3 text-sm font-bold text-white shadow-sm transition hover:from-indigo-500 hover:to-indigo-400 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? "Entrando…" : "Acessar Dashboard da Filial"}
              </button>
            </form>

            <div className="rounded-2xl bg-slate-50 p-4 text-xs text-slate-500 leading-relaxed border border-slate-100">
              <p className="font-semibold text-slate-700 mb-2">ℹ️ Como funciona o acesso:</p>
              <ul className="space-y-1 pl-4 list-disc">
                <li>Cada filial tem seus próprios usuários (gerente, atendente) criados no momento do cadastro</li>
                <li>Este acesso de filial usa <strong>email e senha</strong>; administradores e proprietários entram pelo botão Google acima</li>
                <li>O token JWT inclui o <code className="font-mono bg-white px-1 rounded">branch_id</code> para escopo total da filial</li>
                <li>Acesso: Dashboard, Cardápio, Pedidos, <strong>Otimização de Preço com IA</strong>, <strong>Estudo de Mercado com IA</strong>, Logística de Despacho</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Footer info */}
        <div className="text-center text-xs text-slate-400">
          <p>AlEx Grid v2.4 · Multi-tenant Delivery Platform · IA Nativa</p>
          <p className="mt-1">Powered by Alam Izaguirre</p>
        </div>
      </div>
    </div>
  );
};

export default BranchLoginView;