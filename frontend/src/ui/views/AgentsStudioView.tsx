import React, { useEffect, useRef, useState } from "react";
import { TenantAgentsManager, TenantAgent } from "../../modules/agents/TenantAgentsManager";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { isDemoMode } from "../../modules/delivery/DeliveryMockService";

const DEFAULT_WEBHOOK = "http://n8n:5678/webhook/alex-grid-n8n-test";

const MOCK_AGENTS: TenantAgent[] = [
  {
    agent_id: "demo-agt-001",
    name: "Atendimento ao Cliente",
    role: "Responde dúvidas sobre cardápio, preços, horários e formas de pagamento. Orienta clientes sobre como fazer pedidos e acompanhar entregas. Tom cordial e objetivo.",
    webhook_url: DEFAULT_WEBHOOK,
    tenant_id: "demo-tenant",
    created_at: Date.now() - 2 * 24 * 3600_000,
  },
  {
    agent_id: "demo-agt-002",
    name: "Gestão de Pedidos iFood",
    role: "Monitora pedidos recebidos no iFood, confirma automaticamente pedidos de produtos disponíveis, notifica sobre falta de estoque e gera relatório diário de vendas.",
    webhook_url: DEFAULT_WEBHOOK,
    tenant_id: "demo-tenant",
    created_at: Date.now() - 5 * 24 * 3600_000,
  },
  {
    agent_id: "demo-agt-003",
    name: "Assistente de Vendas RAG",
    role: "Sugere produtos com base no histórico de compras e tendências do cardápio. Usa RAG para consultar o catálogo em tempo real e recomendar combos personalizados.",
    webhook_url: DEFAULT_WEBHOOK,
    tenant_id: "demo-tenant",
    created_at: Date.now() - 10 * 24 * 3600_000,
  },
];

const MOCK_RESPONSES: Record<string, string[]> = {
  "demo-agt-001": [
    "Olá! Nosso horário de funcionamento é de segunda a sexta, das 11h às 22h, e sábados e domingos das 11h às 23h. Posso ajudar com mais alguma informação? 😊",
    "Aceitamos pagamento via PIX, cartão de crédito/débito nas principais bandeiras e dinheiro na entrega. O troco é preparado com antecedência.",
    "Sim, temos opções vegetarianas e veganas! Confira a seção 'Pratos Especiais' no cardápio. Posso listar os itens disponíveis se preferir.",
  ],
  "demo-agt-002": [
    "✅ Pedido #iFood-4521 confirmado. Cliente: João Silva. Total: R$ 67,90. Tempo estimado de preparo: 25 minutos. Entregador já acionado.",
    "⚠️ Atenção: O item 'Pizza Margherita' está com estoque baixo (2 unidades restantes). Recomendo atualizar a disponibilidade no painel.",
    "📊 Relatório do dia: 23 pedidos, ticket médio R$ 58,40, faturamento R$ 1.343,20. Plataforma com maior volume: iFood (65%).",
  ],
  "demo-agt-003": [
    "Com base no histórico de compras, clientes que pedem X-Burguer frequentemente também adicionam Fritas Rústicas. Sugestão de combo com 10% de desconto pode aumentar o ticket médio em ~18%.",
    "Tendência detectada no RAG: 'smash burger' teve 52% de crescimento nas buscas esta semana na sua região. Considere adicionar ao cardápio.",
    "Os 5 produtos mais vendidos esta semana: 1. Pizza Margherita, 2. X-Burguer, 3. Açaí Premium, 4. Fritas Rústicas, 5. Suco Natural.",
  ],
};

function getDemoReply(agentId: string): string {
  const replies = MOCK_RESPONSES[agentId] ?? ["Processando com Ollama local + RAG do negócio…"];
  return replies[Math.floor(Math.random() * replies.length)];
}

export const AgentsStudioView: React.FC = () => {
  const session = BackConfManager.getActiveSession();
  const demo = isDemoMode() || !session;

  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("Atendente Inteligente & Suporte Delivery");
  const [newWebhook, setNewWebhook] = useState(DEFAULT_WEBHOOK);

  const [testAgent, setTestAgent] = useState<TenantAgent | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ sender: "user" | "agent"; text: string }>>([]);
  const [isSending, setIsSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatLog]);

  const load = async () => {
    if (demo) { setAgents(MOCK_AGENTS); return; }
    setLoading(true); setErrorMsg(null);
    try { setAgents(await TenantAgentsManager.listMyAgents()); }
    catch (e: unknown) { setErrorMsg(e instanceof Error ? e.message : "Falha ao carregar agentes."); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  const createAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setErrorMsg(null);
    try {
      if (demo) {
        const fakeAgent: TenantAgent = {
          agent_id: `demo-agt-${Date.now()}`,
          name: newName,
          role: newRole,
          webhook_url: newWebhook,
          tenant_id: "demo-tenant",
          created_at: Date.now(),
        };
        setAgents((prev) => [...prev, fakeAgent]);
      } else {
        await TenantAgentsManager.createAgent(newName, newRole, newWebhook);
        await load();
      }
      setShowCreate(false);
      setNewName(""); setNewRole("Atendente Inteligente & Suporte Delivery"); setNewWebhook(DEFAULT_WEBHOOK);
    } catch (e: unknown) { setErrorMsg(e instanceof Error ? e.message : "Falha ao criar agente."); }
    finally { setSaving(false); }
  };

  const deleteAgent = async (agent: TenantAgent) => {
    if (!window.confirm(`Remover "${agent.name}"?`)) return;
    setDeletingId(agent.agent_id); setErrorMsg(null);
    try {
      if (!demo) await TenantAgentsManager.deleteAgent(agent.agent_id);
      setAgents((prev) => prev.filter((a) => a.agent_id !== agent.agent_id));
      if (testAgent?.agent_id === agent.agent_id) setTestAgent(null);
    } catch (e: unknown) { setErrorMsg(e instanceof Error ? e.message : "Falha ao remover."); }
    finally { setDeletingId(null); }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !testAgent) return;
    const msg = chatInput.trim();
    setChatLog((prev) => [...prev, { sender: "user", text: msg }]);
    setChatInput(""); setIsSending(true);
    try {
      let reply: string;
      if (demo) {
        await new Promise((r) => setTimeout(r, 900 + Math.random() * 800));
        reply = getDemoReply(testAgent.agent_id);
      } else {
        reply = await TenantAgentsManager.executeAgent(testAgent.agent_id, msg);
      }
      setChatLog((prev) => [...prev, { sender: "agent", text: reply }]);
    } catch (e: unknown) {
      setChatLog((prev) => [...prev, { sender: "agent", text: `Erro: ${e instanceof Error ? e.message : "falha."}` }]);
    } finally { setIsSending(false); }
  };

  const openTest = (agent: TenantAgent) => {
    setTestAgent(agent);
    setChatLog([{ sender: "agent", text: `Olá! Sou ${agent.name}. Como posso ajudar?` }]);
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">

      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">Agentes de IA</h1>
            {demo && (
              <span className="rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                🧪 Demo
              </span>
            )}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            {demo
              ? "Agentes simulados para demonstração. Ative uma sessão tenant para usar agentes reais com Ollama + RAG."
              : `Agentes vinculados ao tenant ${session?.tenantId ?? ""}. Execução via Ollama local com RAG isolado.`}
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 active:scale-95"
        >
          + Novo Agente
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">{errorMsg}</div>
      )}

      {/* Grid de agentes */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
        </div>
      ) : agents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center">
          <p className="text-3xl mb-3">🤖</p>
          <p className="font-semibold text-slate-900">Nenhum agente cadastrado</p>
          <p className="mt-1 text-sm text-slate-400">Crie seu primeiro agente de IA para automatizar o atendimento.</p>
          <button onClick={() => setShowCreate(true)}
            className="mt-4 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 transition">
            Criar primeiro agente
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => (
            <div key={agent.agent_id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md hover:border-indigo-200">
              {/* Header do card */}
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-xl">
                    🤖
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-bold text-slate-900">{agent.name}</h3>
                    <p className="font-mono text-[10px] text-slate-400 truncate">{agent.tenant_id}</p>
                  </div>
                </div>
                <button
                  onClick={() => void deleteAgent(agent)}
                  disabled={deletingId !== null}
                  className="flex-shrink-0 rounded-lg p-1.5 text-xs text-red-400 transition hover:bg-red-50 disabled:opacity-40"
                >
                  🗑
                </button>
              </div>

              {/* Descrição */}
              <div className="flex-1 p-4">
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-4">{agent.role}</p>
              </div>

              {/* Footer do card */}
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-600">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Ativo
                </span>
                <button
                  onClick={() => openTest(agent)}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100"
                >
                  💬 Testar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Modal de chat de teste ── */}
      {testAgent && (
        <>
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" onClick={() => setTestAgent(null)} />
          <div className="fixed inset-x-4 bottom-4 top-4 z-50 mx-auto flex max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[560px] sm:w-96">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-indigo-600 to-indigo-500 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/20 text-lg">🤖</div>
                <div>
                  <h3 className="text-sm font-bold text-white">{testAgent.name}</h3>
                  <p className="text-[11px] text-indigo-100">{demo ? "Modo Demo — respostas simuladas" : "Ollama + RAG tenant"}</p>
                </div>
              </div>
              <button onClick={() => setTestAgent(null)} className="flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-white/20">✕</button>
            </div>

            {/* Mensagens */}
            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4 text-xs">
              {chatLog.map((msg, i) => (
                <div key={i} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    msg.sender === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-white text-slate-800 shadow-sm"
                  }`}>
                    {msg.text}
                  </div>
                </div>
              ))}
              {isSending && (
                <div className="flex justify-start">
                  <div className="flex gap-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:0ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:150ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:300ms]" />
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <form onSubmit={(e) => void sendMessage(e)} className="flex gap-2 border-t border-slate-100 bg-white p-3">
              <input
                type="text" value={chatInput} onChange={(e) => setChatInput(e.target.value)} maxLength={500}
                placeholder="Digite uma pergunta ou instrução…"
                className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-indigo-400 focus:outline-none"
              />
              <button type="submit" disabled={isSending || !chatInput.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-600 text-sm text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-40">
                ➤
              </button>
            </form>
          </div>
        </>
      )}

      {/* ── Modal de criação ── */}
      {showCreate && (
        <>
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" onClick={() => setShowCreate(false)} />
          <div className="fixed inset-x-4 top-1/2 z-50 mx-auto max-w-md -translate-y-1/2">
            <form onSubmit={(e) => void createAgent(e)}
              className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 p-5">
                <h3 className="font-bold text-slate-900">Novo agente de IA</h3>
                <button type="button" onClick={() => setShowCreate(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100">✕</button>
              </div>
              <div className="space-y-4 p-5">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Nome do agente *</span>
                  <input required value={newName} onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex: Agente de Atendimento iFood"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Papel e instruções *</span>
                  <textarea required rows={4} value={newRole} onChange={(e) => setNewRole(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">URL do webhook n8n</span>
                  <input type="url" required value={newWebhook} onChange={(e) => setNewWebhook(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-xs focus:border-indigo-500 focus:outline-none" />
                  <p className="mt-1 text-[11px] text-slate-400">Referência apenas — a execução usa Ollama local.</p>
                </label>
              </div>
              <div className="flex gap-2 border-t border-slate-100 p-4">
                <button type="button" onClick={() => setShowCreate(false)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                  Cancelar
                </button>
                <button type="submit" disabled={saving}
                  className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50">
                  {saving ? "Criando…" : "Criar agente"}
                </button>
              </div>
            </form>
          </div>
        </>
      )}
    </section>
  );
};
