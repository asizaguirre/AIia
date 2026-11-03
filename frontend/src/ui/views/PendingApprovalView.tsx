import React, { useEffect, useState } from "react";
import { AppStore } from "../../core/state/AppStore";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import { BackConfManager } from "../../core/crypto/BackConfManager";

export const PendingApprovalView: React.FC = () => {
  const state = AppStore.getState();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageType, setMessageType] = useState<"info" | "success" | "error">("info");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [activationCode, setActivationCode] = useState("");
  const [approved, setApproved] = useState(state.registrationStatus === "APPROVED");
  const [savedEnvelopeJson, setSavedEnvelopeJson] = useState<string | null>(null);

  const checkStatus = async () => {
    setChecking(true); setMessage(null);
    try {
      const result = await GoogleAuthService.checkBusinessStatus();
      setApproved(result.status === "APPROVED");
      AppStore.update({ registrationStatus: result.status, pendingProtocol: result.protocol });
      if (result.status === "NONE") { AppStore.setView("auth"); return; }
      if (result.status === "APPROVED") {
        setMessageType("success");
        setMessage("Aprovado! Informe seu PIN para gerar o arquivo de acesso.");
        if (result.tenant_id) {
          const saved = localStorage.getItem(`alex_back_conf_${result.tenant_id}`);
          if (saved) {
            try {
              const env = JSON.parse(saved) as Record<string, unknown>;
              if (env.tenant_id === result.tenant_id) setSavedEnvelopeJson(saved);
            } catch { /* ignora */ }
          }
        }
      } else if (result.status === "PENDING_APPROVAL") {
        setMessageType("info");
        setMessage("Solicitação em análise. Você receberá acesso assim que o administrador aprovar.");
      } else if (result.status === "REJECTED") {
        setMessageType("error");
        setMessage("Solicitação rejeitada. Entre em contato com o administrador.");
      }
    } catch (e) {
      setMessageType("error");
      setMessage(e instanceof Error ? e.message : "Não foi possível consultar o status.");
    } finally { setChecking(false); }
  };

  useEffect(() => { void checkStatus(); }, []);

  const downloadBackConf = async () => {
    setChecking(true); setMessage(null);
    try {
      const { envelope, activation_code: issuedActivationCode } = await GoogleAuthService.requestBackConf(pin);
      const json = JSON.stringify(envelope, null, 2);
      if (!BackConfManager.isValidActivationCode(issuedActivationCode)) {
        throw new Error("O Back-Node retornou uma chave de ativação inválida.");
      }
      setSavedEnvelopeJson(json);
      try { localStorage.setItem(`alex_back_conf_${String(envelope.tenant_id)}`, json); } catch { /* ignora */ }
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `${String(envelope.tenant_id)}.back-conf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setActivationCode(issuedActivationCode);
      setMessageType("success");
      setMessage("Arquivo baixado. Guarde também a chave abaixo: ela não está dentro do arquivo.");
    } catch (e) {
      setMessageType("error");
      setMessage(e instanceof Error ? e.message : "Não foi possível gerar o back-conf.");
    } finally { setChecking(false); }
  };

  const activateSaved = async () => {
    if (!savedEnvelopeJson || !BackConfManager.isValidActivationCode(activationCode)) return;
    setChecking(true); setMessage(null);
    try {
      const session = await BackConfManager.importAndActivate(savedEnvelopeJson, activationCode);
      AppStore.update({ tenantSession: session, registrationStatus: "APPROVED", currentView: "orders_kanban" });
    } catch (e) {
      setMessageType("error");
      setMessage(e instanceof Error ? e.message : "PIN incorreto ou back-conf inválido.");
    } finally { setChecking(false); }
  };

  const isRejected = state.registrationStatus === "REJECTED";
  const isPending = !approved && !isRejected;

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg space-y-6">

        {/* Ícone de status */}
        <div className="text-center">
          <div className={`mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl text-4xl ${
            approved ? "bg-emerald-50 border-2 border-emerald-200" :
            isRejected ? "bg-red-50 border-2 border-red-200" :
            "bg-amber-50 border-2 border-amber-200"
          }`}>
            {approved ? "✅" : isRejected ? "❌" : "⏳"}
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {approved ? "Negócio aprovado!" :
             isRejected ? "Solicitação rejeitada" :
             "Aguardando aprovação"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {isPending && "Sua solicitação está em análise. Assim que o administrador aprovar, você poderá ativar o acesso."}
            {approved && "Tudo certo! Informe seu PIN cadastrado para gerar o arquivo e uma chave segura de ativação."}
            {isRejected && "Esta solicitação não foi aprovada. Entre em contato com o administrador."}
          </p>
          {state.pendingProtocol && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2">
              <span className="text-xs text-slate-500">Protocolo:</span>
              <span className="font-mono text-xs font-bold text-slate-700">{state.pendingProtocol}</span>
            </div>
          )}
        </div>

        {/* Mensagem de feedback */}
        {message && (
          <div className={`rounded-2xl border p-4 text-sm ${
            messageType === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800" :
            messageType === "error"   ? "border-red-100 bg-red-50 text-red-700" :
                                        "border-slate-200 bg-slate-50 text-slate-700"
          }`}>
            {message}
          </div>
        )}

        {/* Seção de ativação (pós-aprovação) */}
        {approved && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-bold text-slate-900">Ativar acesso ao painel</h2>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">PIN cadastrado</span>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm tracking-widest text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                />
                <button type="button" onClick={() => setShowPin(!showPin)}
                  className="absolute right-3 top-3 text-xs text-slate-400 hover:text-slate-600">
                  {showPin ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            </label>

            {savedEnvelopeJson && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Chave segura do back-conf</span>
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={43}
                  placeholder="Chave segura de 43 caracteres"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value)}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Salve esta chave separadamente do arquivo. Um arquivo antigo precisa ser gerado novamente.
                </span>
              </label>
            )}

            <div className="space-y-2">
              {savedEnvelopeJson && (
                <button
                  onClick={() => void activateSaved()}
                  disabled={checking || !BackConfManager.isValidActivationCode(activationCode)}
                  className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {checking ? "Ativando…" : "Ativar painel"}
                </button>
              )}
              <button
                onClick={() => void downloadBackConf()}
                disabled={checking || !navigator.onLine || !/^\d{6,8}$/.test(pin)}
                className="w-full rounded-xl border-2 border-indigo-200 bg-indigo-50 py-3 text-sm font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                {checking ? "Gerando…" : savedEnvelopeJson ? "Baixar novo back-conf" : "Gerar e baixar back-conf"}
              </button>
            </div>
          </div>
        )}

        {/* Ações secundárias */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            onClick={() => void checkStatus()}
            disabled={checking || !navigator.onLine}
            className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
          >
            {checking ? "Verificando…" : "↺ Atualizar status"}
          </button>
          <button
            onClick={() => AppStore.setView("import_back_conf")}
            className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500"
          >
            📂 Importar back-conf
          </button>
        </div>
      </div>
    </div>
  );
};
