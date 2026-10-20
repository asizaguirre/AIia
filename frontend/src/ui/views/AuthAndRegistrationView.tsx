import React, { useEffect, useRef, useState } from "react";
import { GoogleAuthService, BusinessRegistrationRequest } from "../../core/auth/GoogleAuthService";
import { AppStore } from "../../core/state/AppStore";
import { apiUrl, readApiResponse } from "../../core/net/ApiClient";

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback(response: GoogleCredentialResponse): void;
      }): void;
      renderButton(element: HTMLElement, options: Record<string, string>): void;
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
  const [isRegistering, setIsRegistering] = useState(false);
  const [googleLoggedIn, setGoogleLoggedIn] = useState(
    () => GoogleAuthService.getCurrentUser() !== null
  );
  const [formData, setFormData] = useState<BusinessRegistrationRequest>({
    name: "",
    segment: "Restaurante & Delivery",
    tier: "pro",
    pin: "",
  });
  const [pinConfirm, setPinConfirm] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const initializeGoogleSignIn = async () => {
      try {
        const configResponse = await fetch(apiUrl("/api/auth/config"), { cache: "no-store" });
        const config = await readApiResponse<{ googleClientId?: string }>(configResponse);
        if (typeof config.googleClientId !== "string" || !config.googleClientId) {
          throw new Error("GOOGLE_CLIENT_ID não foi configurado no Back-Node.");
        }
        if (!window.google) {
          window.alexGoogleScriptPromise ??= new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client";
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error("Falha ao carregar o serviço de autenticação Google."));
            document.head.appendChild(script);
          });
          await window.alexGoogleScriptPromise;
        }
        if (cancelled || !window.google || !googleButtonRef.current) return;

        window.google.accounts.id.initialize({
          client_id: config.googleClientId,
          callback: async ({ credential }) => {
            setIsLoading(true);
            setErrorMsg(null);
            try {
              const user = await GoogleAuthService.authenticateGoogleCredential(credential);
              AppStore.update({ googleUser: user });
              if (user.isAdmin) {
                setGoogleLoggedIn(true);
                AppStore.setView("admin_approvals");
                return;
              }
              const status = await GoogleAuthService.checkBusinessStatus();
              setGoogleLoggedIn(true);
              AppStore.update({
                googleUser: user,
                registrationStatus: status.status,
                pendingProtocol: status.protocol,
              });
              if (status.status === "PENDING_APPROVAL" || status.status === "APPROVED") {
                AppStore.setView("pending_approval");
              }
            } catch (error) {
              setErrorMsg(error instanceof Error ? error.message : "Falha na autenticação Google.");
            } finally {
              setIsLoading(false);
            }
          },
        });
        window.google.accounts.id.renderButton(googleButtonRef.current, {
          theme: "filled_blue",
          size: "large",
          width: "360",
          text: "continue_with",
        });
      } catch (error) {
        if (!cancelled) {
          setErrorMsg(error instanceof Error ? error.message : "Falha ao inicializar a autenticação Google.");
        }
      }
    };
    if (!googleLoggedIn) void initializeGoogleSignIn();
    return () => {
      cancelled = true;
    };
  }, [googleLoggedIn]);

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!/^\d{6,8}$/.test(formData.pin)) {
      setErrorMsg("O PIN de ativação deve conter de 6 a 8 dígitos numéricos.");
      return;
    }

    if (formData.pin !== pinConfirm) {
      setErrorMsg("A confirmação do PIN não confere.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await GoogleAuthService.registerNewBusiness(formData);
      AppStore.update({
        registrationStatus: "PENDING_APPROVAL",
        pendingProtocol: result.protocol,
        currentView: "pending_approval",
      });
    } catch (err: any) {
      setErrorMsg(err.message || "Falha ao registrar novo negócio.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      {/* Header */}
      <div className="text-center mb-10">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 mb-4 shadow-lg shadow-indigo-500/10">
          <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight">
          Acesso Seguro & Gestão de Negócios
        </h1>
        <p className="mt-2 text-slate-400 text-sm max-w-xl mx-auto">
          Autenticação exclusiva via Google OAuth. Todo novo negócio passa por quarentena de aprovação administrativa antes da emissão do token e do back-conf.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
        {/* Etapa 1: Autenticação Google */}
        {!googleLoggedIn ? (
          <div className="space-y-6">
            <h2 className="text-lg font-semibold text-slate-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs flex items-center justify-center">1</span>
              Autenticação de Usuário (Google OAuth)
            </h2>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                {errorMsg}
              </div>
            )}
            <div className="flex justify-center" ref={googleButtonRef} />
            {isLoading && (
              <p className="text-center text-xs text-slate-400">Validando identidade e acesso com o Back-Node...</p>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold">
                  ✓
                </div>
                <div>
                  <p className="text-white font-medium text-sm">Autenticado como {GoogleAuthService.getCurrentUser()?.name}</p>
                  <p className="text-xs text-slate-400">{GoogleAuthService.getCurrentUser()?.email}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  GoogleAuthService.clearCurrentUser();
                  AppStore.update({ googleUser: null, registrationStatus: "NONE", pendingProtocol: undefined });
                  setGoogleLoggedIn(false);
                }}
                className="text-xs text-rose-400 hover:underline"
              >
                Trocar conta
              </button>
            </div>

            {/* Escolha: Cadastrar ou Importar */}
            {!isRegistering ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRegistering(true)}
                  className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-left transition hover:border-indigo-500 group"
                >
                  <div className="w-10 h-10 rounded-lg bg-indigo-600/20 text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-110 transition">
                    🏢
                  </div>
                  <h3 className="font-semibold text-white text-base">Cadastrar Novo Negócio</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Crie uma nova solicitação para o seu estabelecimento. Entrará em análise pelo administrador.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => AppStore.setView("import_back_conf")}
                  className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-left transition hover:border-emerald-500 group"
                >
                  <div className="w-10 h-10 rounded-lg bg-emerald-600/20 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-110 transition">
                    📂
                  </div>
                  <h3 className="font-semibold text-white text-base">Já tenho meu back-conf</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Seu negócio já foi aprovado? Importe o arquivo .enc e digite seu PIN para ativar o terminal.
                  </p>
                </button>
              </div>
            ) : (
              /* Formulário de Cadastro de Novo Negócio */
              <form onSubmit={handleRegisterBusiness} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-white font-semibold text-sm">Formulário de Cadastro do Negócio</h3>
                  <button
                    type="button"
                    onClick={() => setIsRegistering(false)}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Voltar
                  </button>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                    {errorMsg}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Nome Fantasia / Razão do Negócio
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Ex: Pizzaria Forno Nobre"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Segmento</label>
                    <select
                      value={formData.segment}
                      onChange={(e) => setFormData({ ...formData, segment: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
                    >
                      <option>Restaurante & Delivery</option>
                      <option>Mercado & Conveniência</option>
                      <option>Farmácia & Saúde</option>
                      <option>Pet Shop</option>
                      <option>Outros Serviços</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Plano / Escopo</label>
                    <select
                      value={formData.tier}
                      onChange={(e) => setFormData({ ...formData, tier: e.target.value as any })}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
                    >
                      <option value="standard">Standard (1 Unidade)</option>
                      <option value="pro">Pro (Delivery Multicanal + Agentes)</option>
                      <option value="enterprise">Enterprise (Rede / Franquia)</option>
                    </select>
                  </div>
                </div>

                {/* PIN de Ativação Seguro */}
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-amber-400 font-bold text-xs">⚠️ ATENÇÃO:</span>
                    <span className="text-xs text-slate-300">
                      O PIN abaixo será exigido para decifrar o arquivo back-conf quando aprovado.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        PIN de Ativação (mínimo 6 dígitos)
                      </label>
                      <input
                        type="password"
                        required
                        maxLength={8}
                        value={formData.pin}
                        onChange={(e) => setFormData({ ...formData, pin: e.target.value.replace(/\D/g, "") })}
                        placeholder="••••••"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm tracking-widest focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Confirmar PIN
                      </label>
                      <input
                        type="password"
                        required
                        maxLength={8}
                        value={pinConfirm}
                        onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ""))}
                        placeholder="••••••"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm tracking-widest focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl transition shadow-lg shadow-indigo-600/30"
                >
                  {isLoading ? "Enviando solicitação..." : "Submeter para Aprovação do Administrador"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
