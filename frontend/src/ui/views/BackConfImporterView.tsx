import React, { useState } from "react";
import { BackConfManager, BackConfEnvelope } from "../../core/crypto/BackConfManager";
import { AppStore } from "../../core/state/AppStore";

export const BackConfImporterView: React.FC = () => {
  const [fileContent, setFileContent] = useState<string>("");
  const [fileName, setFileName] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [showPin, setShowPin] = useState<boolean>(false);
  const [parsedEnvelope, setParsedEnvelope] = useState<BackConfEnvelope | null>(null);
  const [status, setStatus] = useState<"IDLE" | "DECRYPTING" | "SUCCESS" | "ERROR">("IDLE");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1_000_000) {
      setErrorMessage("O arquivo excede o limite de 1 MB.");
      setParsedEnvelope(null);
      setFileContent("");
      setFileName("");
      e.target.value = "";
      return;
    }

    setFileName(file.name);
    setErrorMessage(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        if (typeof text !== "string") throw new Error("Não foi possível ler o arquivo como texto.");
        const envelope: BackConfEnvelope = JSON.parse(text);
        if (
          envelope.magic !== "ALEXBACK"
          || typeof envelope.tenant_id !== "string"
          || typeof envelope.version !== "string"
          || typeof envelope.integrity_sha256 !== "string"
        ) {
          throw new Error("Arquivo incompatível. O cabeçalho deve ser ALEXBACK.");
        }
        setFileContent(text);
        setParsedEnvelope(envelope);
      } catch (err) {
        setErrorMessage("Arquivo de configuração inválido: " + (err instanceof Error ? err.message : "conteúdo inesperado."));
        setParsedEnvelope(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDecryptAndActivate = async () => {
    if (!fileContent || !pin) {
      setErrorMessage("Por favor, selecione o arquivo e informe o PIN cadastrado.");
      return;
    }

    setStatus("DECRYPTING");
    setErrorMessage(null);

    try {
      const session = await BackConfManager.importAndActivate(fileContent, pin);

      setStatus("SUCCESS");
      // Atualiza estado do app
      AppStore.update({
        tenantSession: session,
        registrationStatus: "APPROVED",
        currentView: "orders_kanban",
      });
    } catch (err: any) {
      setStatus("ERROR");
      setErrorMessage(err.message || "Falha na decifração. Verifique se o PIN está correto.");
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 mb-3 shadow-lg">
          🔐
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight">
          Importador Seguro do back-conf
        </h2>
        <p className="mt-1 text-slate-400 text-xs max-w-md mx-auto">
          Validação da assinatura, integridade e PIN. As credenciais são mantidas somente na memória desta sessão web e não são gravadas no armazenamento do navegador.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        {/* Upload Zone */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            1. Selecione o arquivo criptografado (.back-conf)
          </label>
          <div className="border-2 border-dashed border-slate-700 hover:border-indigo-500 rounded-xl p-6 text-center transition bg-slate-950/40">
            <input
              type="file"
              accept=".back-conf,.enc,.json"
              onChange={handleFileUpload}
              className="hidden"
              id="backconf-file-input"
            />
            <label htmlFor="backconf-file-input" className="cursor-pointer block">
              <span className="text-3xl block mb-2">📄</span>
              <span className="text-sm font-medium text-indigo-400 hover:text-indigo-300">
                {fileName ? fileName : "Clique para escolher o arquivo <tenant_id>.back-conf"}
              </span>
              <span className="block text-[11px] text-slate-500 mt-1">
                Formato padrão emitido pelo Back-Node após aprovação
              </span>
            </label>
          </div>
        </div>

        {/* Envelope Metadata Card */}
        {parsedEnvelope && (
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-2">
            <div className="flex items-center justify-between text-slate-400 border-b border-slate-800/80 pb-2">
              <span>Tenant ID: <strong className="text-white font-mono">{parsedEnvelope.tenant_id}</strong></span>
              <span>Versão: <strong className="text-indigo-400 font-mono">{parsedEnvelope.version}</strong></span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-400 pt-1">
              <div>Negócio: <span className="text-slate-200 font-medium">{parsedEnvelope.business_name}</span></div>
              <div>Proprietário: <span className="text-slate-200">{parsedEnvelope.owner_email}</span></div>
              <div className="col-span-2 text-[11px] text-slate-500 font-mono truncate">
                Hash SHA-256: {parsedEnvelope.integrity_sha256}
              </div>
            </div>
          </div>
        )}

        {/* PIN Entry */}
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-2">
            2. Digite o PIN de Ativação cadastrado
          </label>
          <div className="relative">
            <input
              type={showPin ? "text" : "password"}
              maxLength={8}
              value={pin}
              inputMode="numeric"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              placeholder="••••••"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-white text-base tracking-widest focus:outline-none focus:border-indigo-500 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowPin(!showPin)}
              className="absolute right-3 top-3.5 text-xs text-slate-400 hover:text-slate-200"
            >
              {showPin ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
            <span>❌</span>
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          onClick={handleDecryptAndActivate}
          disabled={!fileContent || !pin || status === "DECRYPTING"}
          className={`w-full py-3.5 rounded-xl font-semibold text-sm transition shadow-lg ${
            !fileContent || !pin || status === "DECRYPTING"
              ? "bg-slate-800 text-slate-500 cursor-not-allowed"
              : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30"
          }`}
        >
          {status === "DECRYPTING"
            ? "Derivando chave PBKDF2 e decifrando AES-GCM..."
            : "Validar e ativar nesta sessão"}
        </button>
      </div>
    </div>
  );
};
