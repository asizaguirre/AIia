import React, { useEffect, useState } from "react";
import { TenantAgentsManager, TenantAgent } from "../../modules/agents/TenantAgentsManager";
import { BackConfManager } from "../../core/crypto/BackConfManager";

const DEFAULT_AGENT_WEBHOOK = "http://n8n:5678/webhook/alex-grid-n8n-test";

export const AgentsStudioView: React.FC = () => {
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingAgentId, setDeletingAgentId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Formulário de Criação
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newAgentName, setNewAgentName] = useState("");
  const [newAgentRole, setNewAgentRole] = useState("Atendente Inteligente & Suporte Delivery");
  const [newAgentWebhook, setNewAgentWebhook] = useState(DEFAULT_AGENT_WEBHOOK);

  // Chat de Teste
  const [activeTestAgent, setActiveTestAgent] = useState<TenantAgent | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ sender: "user" | "agent"; text: string }>>([]);
  const [isSending, setIsSending] = useState(false);
  const session = BackConfManager.getActiveSession();

  const loadAgents = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      setAgents(await TenantAgentsManager.listMyAgents());
    } catch (err: any) {
      setErrorMsg(err.message || "Falha ao carregar agentes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgents();
  }, []);

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await TenantAgentsManager.createAgent(newAgentName, newAgentRole, newAgentWebhook);
      setShowCreateModal(false);
      setNewAgentName("");
      setNewAgentRole("Atendente Inteligente & Suporte Delivery");
      setNewAgentWebhook(DEFAULT_AGENT_WEBHOOK);
      await loadAgents();
    } catch (err: any) {
      setErrorMsg(err instanceof Error ? err.message : "Falha ao criar agente.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAgent = async (agent: TenantAgent) => {
    if (!window.confirm(`Remover o agente "${agent.name}" deste negócio?`)) return;
    setDeletingAgentId(agent.agent_id);
    setErrorMsg(null);
    try {
      await TenantAgentsManager.deleteAgent(agent.agent_id);
      setAgents((current) => current.filter((item) => item.agent_id !== agent.agent_id));
      if (activeTestAgent?.agent_id === agent.agent_id) setActiveTestAgent(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Falha ao remover agente.");
    } finally {
      setDeletingAgentId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeTestAgent) return;

    const userText = chatInput.trim();
    setChatLog((prev) => [...prev, { sender: "user", text: userText }]);
    setChatInput("");
    setIsSending(true);

    try {
      const reply = await TenantAgentsManager.executeAgent(activeTestAgent.agent_id, userText);
      setChatLog((prev) => [...prev, { sender: "agent", text: reply }]);
    } catch (err: any) {
      setChatLog((prev) => [
        ...prev,
        {
          sender: "agent",
          text: `[ERRO DE SEGURANÇA]: ${err.message}`,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-slate-800 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <span>🤖</span> Agentes do Negócio
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Agentes e buscas RAG são vinculados ao tenant autenticado ({session?.tenantId}). A execução usa Ollama local; workflows n8n externos não são chamados automaticamente.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/30 transition flex items-center gap-1.5"
        >
          <span>+</span> Novo Agente
        </button>
      </div>

      {errorMsg && (
        <div className="my-4 p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
          {errorMsg}
        </div>
      )}

      {/* Grid de Agentes */}
      {!loading && agents.length === 0 && (
        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
          Nenhum agente foi cadastrado para este negócio.
        </div>
      )}
      {loading && <p className="mt-6 text-sm text-slate-400">Carregando agentes do tenant…</p>}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {agents.map((agent) => (
          <div
            key={agent.agent_id}
            className="p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center font-bold text-lg">
                  🤖
                </div>
                <div>
                  <h3 className="font-semibold text-white text-sm">{agent.name}</h3>
                  <span className="text-[11px] text-slate-400 font-mono">
                    Token Tenant: {agent.tenant_id}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDeleteAgent(agent)}
                disabled={deletingAgentId !== null}
                aria-label={`Remover agente ${agent.name}`}
                className="rounded-lg px-2 py-1 text-xs text-rose-300 hover:bg-rose-950 disabled:opacity-50"
              >
                {deletingAgentId === agent.agent_id ? "Removendo…" : "Remover"}
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed bg-slate-950 p-3 rounded-xl border border-slate-850">
              {agent.role}
            </p>

            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/80">
              <span className="text-[11px] text-emerald-400 font-mono">
                ● Restrito ao tenant
              </span>
              <button
                onClick={() => {
                  setActiveTestAgent(agent);
                  setChatLog([]);
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium transition"
              >
                💬 Testar Agente
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal / Painel de Chat de Teste */}
      {activeTestAgent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full flex flex-col h-[520px] shadow-2xl overflow-hidden">
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">🤖</span>
                <div>
                  <h3 className="text-sm font-semibold text-white">{activeTestAgent.name}</h3>
                  <p className="text-[11px] text-slate-400 font-mono">Assinatura HMAC com Token do Negócio</p>
                </div>
              </div>
              <button
                onClick={() => setActiveTestAgent(null)}
                className="text-slate-400 hover:text-white text-lg"
              >
                ✕
              </button>
            </div>

            {/* Chat Body */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-900/50">
              {chatLog.length === 0 && (
                <div className="text-center py-12 text-slate-500 text-xs">
                  Teste local com Ollama e somente o contexto RAG deste negócio.
                </div>
              )}
              {chatLog.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                      msg.sender === "user"
                        ? "bg-indigo-600 text-white rounded-br-none"
                        : "bg-slate-800 text-slate-200 rounded-bl-none border border-slate-700"
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
            </div>

            {/* Input Bar */}
            <form onSubmit={handleSendMessage} className="p-3 bg-slate-950 border-t border-slate-800 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ex: Simular confirmação de pedido #94812..."
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={isSending || !chatInput.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition"
              >
                {isSending ? "Enviando..." : "Enviar"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Criação de Agente */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAgent}
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="font-semibold text-white text-base">Novo agente do negócio</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Nome do Agente</label>
              <input
                type="text"
                required
                value={newAgentName}
                onChange={(e) => setNewAgentName(e.target.value)}
                placeholder="Ex: Agente Conciliação iFood"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Papel / Descrição das Funções</label>
              <textarea
                rows={3}
                required
                value={newAgentRole}
                onChange={(e) => setNewAgentRole(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">URL de referência do webhook n8n (obrigatória)</label>
              <input
                type="url"
                required
                value={newAgentWebhook}
                onChange={(e) => setNewAgentWebhook(e.target.value)}
                placeholder={DEFAULT_AGENT_WEBHOOK}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-indigo-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                URL armazenada como referência; a execução atual do chat usa Ollama e não chama este webhook.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-indigo-600/30"
              >
                {saving ? "Criando…" : "Criar e Vincular ao Token"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
