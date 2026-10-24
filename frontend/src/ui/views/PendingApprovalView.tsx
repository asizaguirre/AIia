import React, { useEffect, useState } from "react";
import { AppStore } from "../../core/state/AppStore";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import { BackConfManager } from "../../core/crypto/BackConfManager";

export const PendingApprovalView: React.FC = () => {
  const state = AppStore.getState();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [approved, setApproved] = useState(state.registrationStatus === "APPROVED");
  const [savedEnvelopeJson, setSavedEnvelopeJson] = useState<string | null>(null);

  const handleCheckStatus = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const result = await GoogleAuthService.checkBusinessStatus();
      setApproved(result.status === "APPROVED");
      AppStore.update({
        registrationStatus: result.status,
        pendingProtocol: result.protocol,
      });
      if (result.status === "NONE") {
        AppStore.setView("auth");
      } else if (result.status === "PENDING_APPROVAL") {
        setSavedEnvelopeJson(null);
        setMessage("Seu cadastro continua em análise pelo Administrador do Sistema.");
      } else if (result.status === "APPROVED") {
        setMessage("Cadastro aprovado. Informe o PIN para ativar seu back-conf.");
        if (result.tenant_id) {
          const saved = localStorage.getItem(`alex_back_conf_${result.tenant_id}`);
          if (saved) {
            try {
              const envelope: unknown = JSON.parse(saved);
              if (
                typeof envelope !== "object"
                || envelope === null
                || !("tenant_id" in envelope)
                || envelope.tenant_id !== result.tenant_id
              ) {
                throw new Error("O arquivo salvo não corresponde ao negócio aprovado.");
              }
              setSavedEnvelopeJson(saved);
            } catch (error) {
              setSavedEnvelopeJson(null);
              setMessage(error instanceof Error
                ? error.message
                : "Não foi possível ler o back-conf salvo neste dispositivo.");
            }
          } else {
            setSavedEnvelopeJson(null);
          }
        }
      } else if (result.status === "REJECTED") {
        setSavedEnvelopeJson(null);
        setMessage("A solicitação foi rejeitada. Entre em contato com o administrador.");
      } else {
        setSavedEnvelopeJson(null);
        setMessage("Não foi encontrada uma solicitação de negócio para esta conta.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível consultar o status.");
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void handleCheckStatus();
  }, []);

  const handleDownloadBackConf = async () => {
    setChecking(true);
    setMessage(null);
    try {
      const envelope = await GoogleAuthService.requestBackConf(pin);
      const envelopeJson = JSON.stringify(envelope, null, 2);
      const session = await BackConfManager.importAndActivate(envelopeJson, pin);
      let cacheSaved = true;
      try {
        localStorage.setItem(`alex_back_conf_${String(envelope.tenant_id)}`, envelopeJson);
        setSavedEnvelopeJson(envelopeJson);
      } catch {
        cacheSaved = false;
        setMessage("O back-conf foi ativado, mas não pôde ser salvo neste dispositivo. Será necessário baixá-lo novamente após reabrir o sistema.");
      }
      const blobUrl = URL.createObjectURL(new Blob([envelopeJson], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `${String(envelope.tenant_id)}.back-conf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1_000);
      AppStore.update({
        tenantSession: session,
        registrationStatus: "APPROVED",
        ...(cacheSaved ? { currentView: "orders_kanban" as const } : {}),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar o back-conf.");
    } finally {
      setChecking(false);
    }
  };

  const handleActivateSavedBackConf = async () => {
    if (!savedEnvelopeJson) return;

    setChecking(true);
    setMessage(null);
    try {
      const session = await BackConfManager.importAndActivate(savedEnvelopeJson, pin);
      AppStore.update({
        tenantSession: session,
        registrationStatus: "APPROVED",
        currentView: "orders_kanban",
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível ativar o back-conf salvo.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-16 text-center">
      {/* Animated Quarantine Icon */}
      <div className="relative inline-block mb-6">
        <div className="w-20 h-20 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 text-3xl mx-auto shadow-xl shadow-amber-500/10 animate-pulse">
          ⏳
        </div>
        <span className="absolute -top-1 -right-1 flex h-4 w-4">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-4 w-4 bg-amber-500"></span>
        </span>
      </div>

      <h2 className="text-2xl font-bold text-white tracking-tight">
        {state.registrationStatus === "REJECTED"
          ? "Solicitação não aprovada"
          : state.registrationStatus === "APPROVED"
            ? "Negócio aprovado"
            : "Aguardando aprovação do administrador"}
      </h2>
      <p className="mt-2 text-slate-400 text-sm max-w-lg mx-auto">
        A sua solicitação de negócio foi registrada no Back-Node e colocada em quarentena segura. Nenhum dado ou token foi liberado até a homologação.
      </p>

      {/* Protocol Badge */}
      <div className="my-6 inline-flex items-center gap-3 bg-slate-900 border border-slate-800 px-5 py-3 rounded-xl">
        <span className="text-xs text-slate-400 uppercase font-mono">Protocolo de Análise:</span>
        <span className="font-mono text-sm text-amber-400 font-bold">
          {state.pendingProtocol || "Aguardando consulta"}
        </span>
      </div>

      {/* Explanatory Quarantine Rules Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 text-left text-xs text-slate-300 space-y-3 mb-8 shadow-inner">
        <div className="font-semibold text-slate-200 text-sm flex items-center gap-2">
          <span>🛡️</span> Regras de Isolamento & Segurança do Grid:
        </div>
        <ul className="space-y-2 list-disc list-inside text-slate-400">
          <li>
            <strong className="text-slate-200">Zero Token Inicial:</strong> O token criptográfico do negócio NÃO existe até a aprovação formal do administrador.
          </li>
          <li>
            <strong className="text-slate-200">Emissão do back-conf:</strong> Após aprovação, o back-node sintetiza o envelope criptografado exclusivo protegido com o PIN que você cadastrou.
          </li>
          <li>
            <strong className="text-slate-200">Isolamento Multi-tenant:</strong> Somente com a posse da chave decifrada o seu terminal poderá interagir com a base RAG, agentes n8n e integrações de delivery.
          </li>
        </ul>
      </div>

      {message && (
        <div className="mb-6 p-4 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-amber-300">
          {message}
        </div>
      )}

      {approved && (
        <div className="max-w-sm mx-auto mb-6 text-left">
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            PIN de ativação cadastrado
          </label>
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white tracking-widest font-mono"
            placeholder="••••••"
          />
          {savedEnvelopeJson && (
            <button
              onClick={handleActivateSavedBackConf}
              disabled={checking || !/^\d{6,8}$/.test(pin)}
              className="w-full mt-3 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-xl transition"
            >
              {checking ? "Ativando configuração salva..." : "Ativar back-conf salvo (sem baixar novamente)"}
            </button>
          )}
          <button
            onClick={handleDownloadBackConf}
            disabled={checking || !navigator.onLine || !/^\d{6,8}$/.test(pin)}
            className="w-full mt-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-xl transition"
          >
            {checking
              ? "Processando configuração segura..."
              : savedEnvelopeJson
                ? "Gerar e baixar novo back-conf"
                : "Gerar, baixar e ativar back-conf"}
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
        <button
          onClick={() => void handleCheckStatus()}
          disabled={checking || !navigator.onLine}
          className="w-full sm:w-auto px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition"
        >
          {checking ? "Consultando Back-Node..." : "🔄 Atualizar Status de Aprovação"}
        </button>

        <button
          onClick={() => AppStore.setView("import_back_conf")}
          className="w-full sm:w-auto px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition shadow-lg shadow-indigo-600/20"
        >
          📂 Já fui aprovado (Importar back-conf)
        </button>
      </div>
    </div>
  );
};
