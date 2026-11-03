import React, { useEffect, useRef, useState } from "react";
import { GoogleAuthService, BusinessRegistrationRequest } from "../../core/auth/GoogleAuthService";
import { AppStore } from "../../core/state/AppStore";
import { apiUrl, readApiResponse } from "../../core/net/ApiClient";
import logoUrl from "../../assets/logo.svg";

interface GoogleCredentialResponse { credential: string; }
interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(opts: { client_id: string; callback(r: GoogleCredentialResponse): void }): void;
      renderButton(el: HTMLElement, opts: Record<string, string>): void;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleIdentityApi;
    alexGoogleScriptPromise?: Promise<void>;
  }
}

export const AuthAndRegistrationView: React.FC = () => {
  const [step, setStep] = useState<"signin" | "choose" | "register">("signin");
  const [formData, setFormData] = useState<BusinessRegistrationRequest>({
    name: "", segment: "Restaurante & Delivery", tier: "pro", pin: "",
  });
  const [pinConfirm, setPinConfirm] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const currentUser = GoogleAuthService.getCurrentUser();

  useEffect(() => {
    if (currentUser) { setStep("choose"); return; }
    let cancelled = false;
    (async () => {
      try {
        const cfg = await fetch(apiUrl("/api/auth/config"), { cache: "no-store" });
        const { googleClientId } = await readApiResponse<{ googleClientId?: string }>(cfg);
        if (!googleClientId) throw new Error("GOOGLE_CLIENT_ID não configurado no back-node.");
        if (!window.google) {
          window.alexGoogleScriptPromise ??= new Promise<void>((res, rej) => {
            const s = document.createElement("script");
            s.src = "https://accounts.google.com/gsi/client";
            s.async = true; s.defer = true;
            s.onload = () => res();
            s.onerror = () => rej(new Error("Falha ao carregar autenticação Google."));
            document.head.appendChild(s);
          });
          await window.alexGoogleScriptPromise;
        }
        if (cancelled || !window.google || !googleButtonRef.current) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: async ({ credential }) => {
            setIsLoading(true); setErrorMsg(null);
            try {
              const user = await GoogleAuthService.authenticateGoogleCredential(credential);
              AppStore.update({ googleUser: user });
              if (user.isAdmin) { AppStore.setView("admin_approvals"); return; }
              const status = await GoogleAuthService.checkBusinessStatus();
              AppStore.update({ googleUser: user, registrationStatus: status.status, pendingProtocol: status.protocol });
              if (status.status === "PENDING_APPROVAL" || status.status === "APPROVED") {
                AppStore.setView("pending_approval");
              } else {
                setStep("choose");
              }
            } catch (e) {
              setErrorMsg(e instanceof Error ? e.message : "Falha na autenticação.");
            } finally {
              setIsLoading(false);
            }
          },
        });
        window.google.accounts.id.renderButton(googleButtonRef.current, {
          theme: "filled_blue", size: "large", width: "320", text: "continue_with",
        });
      } catch (e) {
        if (!cancelled) setErrorMsg(e instanceof Error ? e.message : "Falha ao inicializar Google.");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^\d{6,8}$/.test(formData.pin)) {
      setErrorMsg("O PIN deve ter 6 a 8 dígitos numéricos."); return;
    }
    if (formData.pin !== pinConfirm) {
      setErrorMsg("Os PINs não coincidem."); return;
    }
    setIsLoading(true);
    try {
      const result = await GoogleAuthService.registerNewBusiness(formData);
      AppStore.update({ registrationStatus: "PENDING_APPROVAL", pendingProtocol: result.protocol, currentView: "pending_approval" });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Falha ao registrar.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">

        {/* ── Logo + título ── */}
        <div className="text-center">
          <div className="mx-auto mb-5 w-full max-w-[300px]">
            <img
              src={logoUrl}
              alt="AlEx Grid"
              className="h-auto w-full rounded-2xl shadow-xl shadow-indigo-950/15 ring-1 ring-indigo-950/10"
            />
          </div>
          <p className="mt-1 text-sm text-slate-500">Gestão inteligente de delivery & IA</p>
        </div>

        {/* ── Card principal ── */}
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-100">

          {/* ETAPA 1: Login Google */}
          {step === "signin" && (
            <div className="p-8 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Entrar na plataforma</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Use sua conta Google para acessar o painel do seu negócio.
                </p>
              </div>
              {errorMsg && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
                  {errorMsg}
                </div>
              )}
              <div className="flex justify-center" ref={googleButtonRef} />
              {isLoading && (
                <p className="text-center text-xs text-slate-400">Verificando acesso…</p>
              )}
              <button
                type="button"
                onClick={() => AppStore.setView("branch_login")}
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                Acesso de filial — email e senha
              </button>
              <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 leading-relaxed">
                Administradores autorizados entram no painel administrativo. Novos negócios passam por aprovação antes de receber acesso.
              </div>
            </div>
          )}

          {/* ETAPA 2: Escolha */}
          {step === "choose" && (
            <div className="p-8 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">O que você precisa?</h2>
                  <p className="text-sm text-slate-500">Autenticado como {currentUser?.name}</p>
                </div>
                <button
                  onClick={() => { GoogleAuthService.clearCurrentUser(); AppStore.update({ googleUser: null, registrationStatus: "NONE" }); setStep("signin"); }}
                  className="text-xs text-slate-400 hover:text-red-500 transition"
                >
                  Trocar conta
                </button>
              </div>
              {errorMsg && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  onClick={() => setStep("register")}
                  className="group rounded-2xl border-2 border-slate-100 p-5 text-left transition hover:border-indigo-200 hover:bg-indigo-50"
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-100 text-xl transition group-hover:scale-110">
                    🏢
                  </div>
                  <p className="font-bold text-slate-900">Novo negócio</p>
                  <p className="mt-0.5 text-xs text-slate-500">Cadastrar e aguardar aprovação</p>
                </button>
                <button
                  onClick={() => AppStore.setView("import_back_conf")}
                  className="group rounded-2xl border-2 border-slate-100 p-5 text-left transition hover:border-emerald-200 hover:bg-emerald-50"
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-100 text-xl transition group-hover:scale-110">
                    📂
                  </div>
                  <p className="font-bold text-slate-900">Já tenho back-conf</p>
                  <p className="mt-0.5 text-xs text-slate-500">Importar arquivo e ativar sessão</p>
                </button>
              </div>
            </div>
          )}

          {/* ETAPA 3: Formulário de registro */}
          {step === "register" && (
            <form onSubmit={handleRegister} className="p-8 space-y-5">
              <h2 className="text-lg font-bold text-slate-900">Cadastrar negócio</h2>

              {errorMsg && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
                  {errorMsg}
                </div>
              )}

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do negócio *</span>
                <input
                  required maxLength={120}
                  placeholder="Ex: Pizzaria Forno Nobre"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Segmento</span>
                  <select
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                    value={formData.segment}
                    onChange={(e) => setFormData({ ...formData, segment: e.target.value })}
                  >
                    <option>Restaurante & Delivery</option>
                    <option>Mercado & Conveniência</option>
                    <option>Farmácia & Saúde</option>
                    <option>Pet Shop</option>
                    <option>Outros Serviços</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Plano</span>
                  <select
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                    value={formData.tier}
                    onChange={(e) => setFormData({ ...formData, tier: e.target.value as "standard" | "pro" | "enterprise" })}
                  >
                    <option value="standard">Standard</option>
                    <option value="pro">Pro (Multicanal)</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </label>
              </div>

              <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 space-y-3">
                <p className="text-xs font-bold text-amber-800">
                  ⚠️ PIN de ativação — guarde com segurança
                </p>
                <p className="text-xs text-amber-700">
                  Este PIN será necessário para decifrar o back-conf quando aprovado. Não é possível recuperá-lo.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-amber-800">PIN (6–8 dígitos)</span>
                    <input
                      type="password" required maxLength={8} placeholder="••••••"
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-sm tracking-widest shadow-sm focus:outline-none focus:border-amber-400"
                      value={formData.pin}
                      onChange={(e) => setFormData({ ...formData, pin: e.target.value.replace(/\D/g, "") })}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-amber-800">Confirmar PIN</span>
                    <input
                      type="password" required maxLength={8} placeholder="••••••"
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-sm tracking-widest shadow-sm focus:outline-none focus:border-amber-400"
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ""))}
                    />
                  </label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setErrorMsg(null);
                    setStep("choose");
                  }}
                  className="w-full rounded-2xl border border-slate-300 bg-white py-3 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ← Voltar
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
                >
                  {isLoading ? "Enviando…" : "Enviar para aprovação"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
