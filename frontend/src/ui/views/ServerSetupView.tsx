/**
 * ServerSetupView.tsx — Configuração do servidor backend para APK Android.
 *
 * Exibida automaticamente na primeira execução da APK quando nenhuma URL
 * de backend está configurada. Também acessível em Configurações.
 */

import React, { useState, useEffect } from "react";
import { ServerConfigStore } from "../../core/config/ServerConfigStore";
import { AppStore } from "../../core/state/AppStore";
import logoUrl from "../../assets/logo.svg";

type TestState = "idle" | "testing" | "ok" | "error";

interface ServerSetupViewProps {
  /** Se true, mostra botão "Voltar" (modo configurações, não primeira execução) */
  showBack?: boolean;
}

export const ServerSetupView: React.FC<ServerSetupViewProps> = ({ showBack = false }) => {
  const [url, setUrl] = useState("");
  const [testState, setTestState] = useState<TestState>("idle");
  const [testMessage, setTestMessage] = useState("");
  const [saving, setSaving] = useState(false);

  // Pré-preencher com URL atual (se já existir)
  useEffect(() => {
    ServerConfigStore.get().then((current) => {
      if (current) setUrl(current);
    }).catch(() => {});
  }, []);

  const isValidUrl = (value: string): boolean => {
    try {
      const parsed = new URL(value.trim());
      return parsed.protocol === "https:" ||
        (parsed.protocol === "http:" &&
          ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname));
    } catch {
      return false;
    }
  };

  const handleTest = async () => {
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) {
      setTestState("error");
      setTestMessage("URL inválida. Use https:// ou http://localhost");
      return;
    }
    setTestState("testing");
    setTestMessage("");
    try {
      const name = await ServerConfigStore.testConnection(trimmed);
      setTestState("ok");
      setTestMessage(`Conectado — ${name}`);
    } catch (err) {
      setTestState("error");
      setTestMessage(
        err instanceof Error && err.name === "AbortError"
          ? "Tempo esgotado. Verifique o endereço e a conexão."
          : `Servidor não alcançável. ${err instanceof Error ? err.message : ""}`
      );
    }
  };

  const handleSave = async () => {
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) return;
    setSaving(true);
    try {
      await ServerConfigStore.set(trimmed);
      // Redirecionar para auth após salvar
      AppStore.setView("branch_login");
    } catch {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    await ServerConfigStore.clear();
    setUrl("");
    setTestState("idle");
    setTestMessage("");
  };

  const urlValid = isValidUrl(url.trim());

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-sm space-y-6">

        {/* Logo */}
        <div className="flex flex-col items-center gap-3">
          <img src={logoUrl} alt="AlEx Grid" className="h-14 w-auto" />
          <div className="text-center">
            <h1 className="text-xl font-extrabold text-white">Configurar Servidor</h1>
            <p className="mt-1 text-sm text-slate-400">
              Informe o endereço do backend AlEx Grid
            </p>
          </div>
        </div>

        {/* Card */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-5">

          {/* Instrução */}
          <div className="rounded-2xl border border-indigo-900 bg-indigo-950/50 p-4 text-xs text-indigo-300 leading-relaxed">
            <p className="font-bold text-indigo-200 mb-1">💡 Como encontrar o endereço</p>
            <ul className="space-y-1 pl-3 list-disc text-indigo-300/80">
              <li>Peça ao administrador a URL do servidor AlEx Grid</li>
              <li>Formato: <code className="font-mono bg-indigo-900/50 px-1 rounded">https://seu-servidor.com:3001</code></li>
              <li>Em rede local: <code className="font-mono bg-indigo-900/50 px-1 rounded">http://192.168.1.10:3001</code></li>
            </ul>
          </div>

          {/* Campo URL */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">
              URL do Servidor Backend
            </label>
            <div className="relative">
              <input
                type="url"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setTestState("idle");
                  setTestMessage("");
                }}
                placeholder="https://api.meudominio.com:3001"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition"
                style={{ minHeight: 48 }}
              />
              {url && (
                <button
                  type="button"
                  onClick={() => { setUrl(""); setTestState("idle"); setTestMessage(""); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition"
                  aria-label="Limpar"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Feedback do teste */}
          {testState !== "idle" && (
            <div className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
              testState === "testing"
                ? "border-slate-700 bg-slate-800 text-slate-300"
                : testState === "ok"
                ? "border-emerald-800 bg-emerald-950/50 text-emerald-300"
                : "border-red-800 bg-red-950/50 text-red-300"
            }`}>
              {testState === "testing" && (
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent"/>
                  Testando conexão…
                </span>
              )}
              {testState === "ok" && <span>✅ {testMessage}</span>}
              {testState === "error" && <span>❌ {testMessage}</span>}
            </div>
          )}

          {/* Botão testar */}
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={!urlValid || testState === "testing"}
            className="w-full rounded-2xl border border-indigo-700 bg-indigo-900/40 py-3 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-900/70 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ minHeight: 48 }}
          >
            {testState === "testing" ? "Testando…" : "Testar conexão"}
          </button>

          {/* Botão salvar */}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!urlValid || saving}
            className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-indigo-500 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-900/40 transition hover:from-indigo-500 hover:to-indigo-400 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ minHeight: 48 }}
          >
            {saving ? "Salvando…" : "Usar este servidor"}
          </button>

          {/* Opções extras */}
          <div className="flex items-center justify-between pt-1">
            {showBack && (
              <button
                type="button"
                onClick={() => AppStore.setView("branch_login")}
                className="text-xs text-slate-500 hover:text-slate-300 transition"
              >
                ← Voltar
              </button>
            )}
            {url && (
              <button
                type="button"
                onClick={() => void handleClear()}
                className="ml-auto text-xs text-slate-600 hover:text-red-400 transition"
              >
                Limpar configuração
              </button>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-slate-600">
          AlEx Grid v2.4 · Powered by Alam Izaguirre A.I.
        </p>
      </div>
    </div>
  );
};

export default ServerSetupView;
