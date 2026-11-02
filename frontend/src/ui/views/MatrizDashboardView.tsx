import React, { useEffect, useState } from "react";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import {
  PublicAssistantBehaviorDraft,
  PublicAssistantBehaviorManager,
} from "../../modules/agents/PublicAssistantBehaviorManager";
import { TenantAgent, TenantAgentsManager } from "../../modules/agents/TenantAgentsManager";

const EMPTY_DRAFT: PublicAssistantBehaviorDraft = {
  agent_id: "",
  personality: "",
  policies: "",
  knowledge_base: "",
};

interface MatrizDashboardViewProps {
  systemRole?: string;
}

export const MatrizDashboardView: React.FC<MatrizDashboardViewProps> = ({ systemRole }) => {
  const sessionRole = systemRole ?? BackConfManager.getActiveSession()?.systemRole;
  const [agents, setAgents] = useState<TenantAgent[]>([]);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [published, setPublished] = useState(false);
  const [question, setQuestion] = useState("");
  const [testAnswer, setTestAnswer] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      TenantAgentsManager.listMyAgents(),
      PublicAssistantBehaviorManager.get(),
    ]).then(([availableAgents, behavior]) => {
      if (!active) return;
      setAgents(availableAgents);
      setDraft({
        agent_id: behavior.agent_id || availableAgents[0]?.agent_id || "",
        personality: behavior.personality,
        policies: behavior.policies,
        knowledge_base: behavior.knowledge_base,
      });
      setPublished(behavior.published);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar a configuração.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const updateDraft = (field: keyof PublicAssistantBehaviorDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setNotice("");
  };

  const saveDraft = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await PublicAssistantBehaviorManager.save(draft);
      setDraft({
        agent_id: saved.agent_id,
        personality: saved.personality,
        policies: saved.policies,
        knowledge_base: saved.knowledge_base,
      });
      setPublished(saved.published);
      setNotice("Rascunho salvo. Ele ainda não altera as respostas públicas.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar o rascunho.");
    } finally {
      setBusy(false);
    }
  };

  const testBehavior = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    setError("");
    setTestAnswer("");
    try {
      const result = await PublicAssistantBehaviorManager.test(draft, question.trim());
      setTestAnswer(result.answer);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível testar o assistente.");
    } finally {
      setBusy(false);
    }
  };

  const publishBehavior = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await PublicAssistantBehaviorManager.save(draft);
      const result = await PublicAssistantBehaviorManager.publish();
      setPublished(result.published);
      setNotice("Comportamento publicado. A página pública passará a usá-lo imediatamente.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível publicar o comportamento.");
    } finally {
      setBusy(false);
    }
  };

  if (sessionRole !== "MATRIX") {
    return (
      <section className="mx-auto max-w-3xl p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Este fluxo está disponível somente na sessão administrativa da loja matriz.
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <header className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">Administração da matriz</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Comportamento do assistente público</h1>
        <p className="mt-2 text-sm text-slate-600">
          Configure o atendimento da página pública usando um agente já cadastrado nesta loja.
          Rascunhos não mudam as respostas até serem publicados.
        </p>
        <div className={`mt-4 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
          published ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
        }`}>
          {published ? "Comportamento publicado" : "Ainda não publicado"}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {loading ? (
        <p className="rounded-xl bg-white p-6 text-sm text-slate-500">Carregando configuração e agentes existentes…</p>
      ) : (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">1</span>
              <div>
                <h2 className="font-bold text-slate-900">Agente e personalidade</h2>
                <p className="text-xs text-slate-500">Escolha um agente existente, como AIA ou AIEX, sem criar outro.</p>
              </div>
            </div>
            {agents.length === 0 ? (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Não há agentes cadastrados para este tenant. Cadastre AIA ou AIEX no estúdio de agentes e volte aqui.
              </p>
            ) : (
              <label className="block text-sm font-medium text-slate-700">
                Agente existente
                <select
                  value={draft.agent_id}
                  onChange={(event) => updateDraft("agent_id", event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5"
                >
                  {agents.map((agent) => (
                    <option key={agent.agent_id} value={agent.agent_id}>{agent.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Personalidade e tom de voz
              <textarea
                value={draft.personality}
                onChange={(event) => updateDraft("personality", event.target.value)}
                maxLength={10_000}
                rows={3}
                placeholder="Ex.: cordial, direto e acolhedor; use linguagem simples e emojis com moderação."
                className="mt-1 block w-full rounded-lg border border-slate-300 p-3"
              />
            </label>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">2</span>
              <div>
                <h2 className="font-bold text-slate-900">Políticas de atendimento</h2>
                <p className="text-xs text-slate-500">Defina regras de resposta, limites e quando encaminhar para a equipe.</p>
              </div>
            </div>
            <textarea
              value={draft.policies}
              onChange={(event) => updateDraft("policies", event.target.value)}
              maxLength={10_000}
              rows={4}
              placeholder="Ex.: não confirmar disponibilidade sem consultar o cardápio; nunca inventar prazos; encaminhar reclamações ao atendimento."
              className="block w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">3</span>
              <div>
                <h2 className="font-bold text-slate-900">Base de conhecimento da loja</h2>
                <p className="text-xs text-slate-500">Inclua fatos aprovados, como horário, endereço, pagamentos e regras de troca.</p>
              </div>
            </div>
            <textarea
              value={draft.knowledge_base}
              onChange={(event) => updateDraft("knowledge_base", event.target.value)}
              maxLength={10_000}
              rows={5}
              placeholder="Horário de funcionamento:\nEndereço e área de entrega:\nFormas de pagamento:\nInformações adicionais:"
              className="block w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
            <p className="mt-2 text-xs text-slate-500">
              O assistente também mantém acesso ao catálogo público e aos documentos RAG já vinculados ao tenant.
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">4</span>
              <div>
                <h2 className="font-bold text-slate-900">Testar e publicar</h2>
                <p className="text-xs text-slate-500">Teste o rascunho e publique quando estiver pronto.</p>
              </div>
            </div>
            <form onSubmit={testBehavior} className="space-y-3">
              <label className="block text-sm font-medium text-slate-700">
                Pergunta de teste
                <input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  maxLength={1_000}
                  placeholder="Ex.: Quais são as formas de pagamento?"
                  className="mt-1 block w-full rounded-lg border border-slate-300 p-2.5"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !draft.agent_id || !question.trim()}
                className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Processando…" : "Testar resposta"}
              </button>
            </form>
            {testAnswer && (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
                <p className="mb-1 text-xs font-bold uppercase text-slate-500">Resposta do teste</p>
                <p className="whitespace-pre-wrap">{testAnswer}</p>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-100 pt-5">
              <button
                type="button"
                onClick={() => void saveDraft()}
                disabled={busy || !draft.agent_id || agents.length === 0}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Salvar rascunho
              </button>
              <button
                type="button"
                onClick={() => void publishBehavior()}
                disabled={busy || !draft.agent_id || agents.length === 0}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Salvando…" : "Salvar e publicar"}
              </button>
            </div>
          </section>
        </>
      )}
    </section>
  );
};

export default MatrizDashboardView;
