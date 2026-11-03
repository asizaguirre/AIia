import React, { useState } from "react";
import { BackConfManager, BackConfEnvelope } from "../../core/crypto/BackConfManager";
import { AppStore } from "../../core/state/AppStore";

export const BackConfImporterView: React.FC = () => {
  const [fileContent, setFileContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [activationCode, setActivationCode] = useState("");
  const [showActivationCode, setShowActivationCode] = useState(false);
  const [envelope, setEnvelope] = useState<BackConfEnvelope | null>(null);
  const [status, setStatus] = useState<"idle" | "decrypting" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) { setErrorMsg("Arquivo excede 1 MB."); return; }
    setFileName(file.name); setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result;
        if (typeof text !== "string") throw new Error("Não foi possível ler o arquivo.");
        const env: BackConfEnvelope = JSON.parse(text);
        if (env.magic !== "ALEXBACK" || !env.tenant_id || !env.version || !env.integrity_sha256)
          throw new Error("Arquivo inválido. O cabeçalho deve ser ALEXBACK.");
        setFileContent(text); setEnvelope(env);
      } catch (err) {
        setErrorMsg("Arquivo inválido: " + (err instanceof Error ? err.message : "formato inesperado."));
        setEnvelope(null);
      }
    };
    reader.readAsText(file);
  };

  const activate = async () => {
    if (!fileContent || !BackConfManager.isValidActivationCode(activationCode)) {
      setErrorMsg("Selecione o arquivo e informe a chave segura de ativação.");
      return;
    }
    setStatus("decrypting"); setErrorMsg(null);
    try {
      const session = await BackConfManager.importAndActivate(fileContent, activationCode);
      setStatus("success");
      AppStore.update({ tenantSession: session, registrationStatus: "APPROVED", currentView: "orders_kanban" });
    } catch (err) {
      setStatus("error");
      setErrorMsg(err instanceof Error ? err.message : "Chave incorreta ou arquivo inválido.");
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">

        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 border border-indigo-200 text-2xl">
            🔐
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Importar back-conf</h1>
          <p className="mt-1 text-sm text-slate-500">
            Valida assinatura, integridade e chave de ativação. Credenciais ficam apenas na memória desta sessão.
          </p>
        </div>

        {/* Card do formulário */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">

          {/* Upload */}
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700">1. Arquivo .back-conf</p>
            <label
              htmlFor="backconf-input"
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${
                envelope ? "border-indigo-300 bg-indigo-50" : "border-slate-200 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50"
              }`}
            >
              <input id="backconf-input" type="file" accept=".back-conf,.enc,.json" onChange={handleFile} className="hidden" />
              <span className="text-2xl">{envelope ? "✅" : "📄"}</span>
              <span className={`text-sm font-medium ${envelope ? "text-indigo-700" : "text-slate-500"}`}>
                {fileName || "Clique para selecionar o arquivo"}
              </span>
            </label>
          </div>

          {/* Metadados do envelope */}
          {envelope && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-1.5 text-slate-600">
              <div className="flex justify-between"><span>Negócio</span><strong className="text-slate-900">{envelope.business_name || "—"}</strong></div>
              <div className="flex justify-between"><span>Proprietário</span><span className="text-slate-700">{envelope.owner_email || "—"}</span></div>
              <div className="flex justify-between"><span>Tenant ID</span><code className="font-mono text-[11px] text-indigo-700">{envelope.tenant_id}</code></div>
              <div className="flex justify-between"><span>Versão</span><code className="font-mono text-[11px]">{envelope.version}</code></div>
            </div>
          )}

          {/* Chave */}
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700">2. Chave de ativação (43 caracteres)</p>
            <div className="relative">
              <input
                type={showActivationCode ? "text" : "password"}
                maxLength={43} autoComplete="off" placeholder="Chave segura"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm tracking-widest text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none"
                value={activationCode}
                onChange={(e) => setActivationCode(e.target.value)}
              />
              <button type="button" onClick={() => setShowActivationCode(!showActivationCode)}
                className="absolute right-3 top-3 text-xs text-slate-400 hover:text-slate-600">
                {showActivationCode ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-100 bg-red-50 p-3 text-xs text-red-600">
              {errorMsg}
            </div>
          )}

          <button
            onClick={() => void activate()}
            disabled={!fileContent || !BackConfManager.isValidActivationCode(activationCode) || status === "decrypting"}
            className="w-full rounded-2xl bg-indigo-600 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
          >
            {status === "decrypting" ? "Decifrando com PBKDF2 + AES-GCM…" : "Validar chave e ativar sessão"}
          </button>
        </div>
      </div>
    </div>
  );
};
