import { useEffect, useRef, useState } from "react";
import {
  LocalDeployAgentService,
  type AdminDeployAction,
  type AdminDeployJob,
} from "../../core/services/LocalDeployAgentService";

type ActionCard = {
  action: AdminDeployAction;
  title: string;
  description: string;
  target?: string;
  confirmation?: string;
};

const ACTIONS: ActionCard[] = [
  { action: "start", title: "Iniciar sistema", description: "Inicia Data-Node, Back-Node e frontend instalados." },
  { action: "stop", title: "Parar sistema", description: "Para frontend e serviços do Back-Node/Data-Node.", confirmation: "Isso interromperá os serviços deste host. Deseja continuar?" },
  { action: "status", title: "Status", description: "Mostra o estado dos nós, containers e URLs locais." },
  { action: "install", title: "Instalar / configurar", description: "Executa o instalador do nó selecionado; prompts podem solicitar respostas.", target: "all", confirmation: "A instalação altera componentes deste host. Deseja continuar?" },
  { action: "rebuild", title: "Reconstruir Back-Node", description: "Reconstrói e reinicia a API do Back-Node.", target: "back-node", confirmation: "A API será reconstruída e reiniciada. Deseja continuar?" },
  { action: "rebuild", title: "Reconstruir frontend", description: "Gera os assets de produção e atualiza o container Nginx do pacote portátil.", target: "frontend", confirmation: "Os assets e o container frontend serão reconstruídos e atualizados. Continuar?" },
  { action: "tunnel", title: "Publicar via ngrok", description: "Publica o frontend na internet por um túnel HTTPS.", confirmation: "Esta ação tornará o frontend acessível publicamente pela internet. Publicar agora?" },
  { action: "doctor", title: "Diagnóstico", description: "Verifica dependências e requisitos do host." },
  { action: "prepare", title: "Preparar infraestrutura", description: "Verifica portas e, após confirmação, pode parar containers e processos em conflito.", confirmation: "A preparação pode parar containers e encerrar processos que ocupem portas necessárias. Continuar?" },
  { action: "prepare-install", title: "Preparar e instalar tudo", description: "Prepara o host e executa a instalação completa.", confirmation: "Esta ação pode parar processos em portas necessárias e instalar serviços. Continuar?" },
  { action: "logs", title: "Logs da API", description: "Acompanha os logs do Back-Node em tempo real.", target: "back-node" },
  { action: "images", title: "Atualizar imagens", description: "Baixa e reconstrói imagens Docker do nó selecionado.", target: "all", confirmation: "Imagens Docker serão baixadas e reconstruídas. Deseja continuar?" },
  { action: "host", title: "Configurar alias aiex.com", description: "Atualiza /etc/hosts; requer sudo sem prompt configurado.", confirmation: "Esta ação altera /etc/hosts neste host. Deseja continuar?" },
  { action: "admin-agent", title: "Iniciar executor local", description: "Inicia o executor administrativo desta máquina, se ainda não estiver ativo.", target: "start" },
  { action: "admin-agent", title: "Status do executor local", description: "Verifica se o executor administrativo local está ativo.", target: "status" },
  { action: "admin-agent", title: "Parar executor local", description: "Encerra o executor. Para reabri-lo, execute ./scripts/deploy.sh admin-agent start neste host.", target: "stop", confirmation: "O executor local será encerrado e esta tela perderá a conexão. Deseja continuar?" },
];

const INSTALL_TARGETS = ["all", "data-node", "back-node", "frontend"] as const;
const IMAGE_TARGETS = ["all", "data-node", "back-node"] as const;

export default function AdminDeployView() {
  const [job, setJob] = useState<AdminDeployJob | null>(null);
  const [selectedInstallTarget, setSelectedInstallTarget] = useState<(typeof INSTALL_TARGETS)[number]>("all");
  const [selectedImageTarget, setSelectedImageTarget] = useState<(typeof IMAGE_TARGETS)[number]>("all");
  const [input, setInput] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const outputRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!job || job.status !== "RUNNING") return;
    let active = true;
    const poll = async () => {
      try {
        const latest = await LocalDeployAgentService.getJob(job.id);
        if (active) setJob(latest);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Não foi possível consultar a operação.");
      }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    void poll();
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [job?.id, job?.status]);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [job?.output]);

  const runAction = async (card: ActionCard) => {
    if (busy || job?.status === "RUNNING") return;
    if (card.confirmation && !window.confirm(card.confirmation)) return;
    const target = card.action === "install"
      ? selectedInstallTarget
      : card.action === "images"
        ? selectedImageTarget
        : card.target;
    setBusy(true);
    setError("");
    setInput("");
    try {
      const nextJob = await LocalDeployAgentService.startAction(card.action, target, Boolean(card.confirmation));
      setJob(nextJob);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível iniciar a operação.");
    } finally {
      setBusy(false);
    }
  };

  const sendInput = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!job || !input || busy) return;
    setBusy(true);
    setError("");
    try {
      await LocalDeployAgentService.sendInput(job.id, input);
      setInput("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar a resposta.");
    } finally {
      setBusy(false);
    }
  };

  const cancelJob = async () => {
    if (!job || job.status !== "RUNNING" || busy) return;
    if (!window.confirm("Interromper esta operação agora?")) return;
    setBusy(true);
    setError("");
    try {
      await LocalDeployAgentService.cancelJob(job.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível interromper a operação.");
    } finally {
      setBusy(false);
    }
  };

  const running = job?.status === "RUNNING";

  return (
    <section className="space-y-5" aria-label="Operações de implantação">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Operações do host</h2>
        <p className="mt-1 text-sm text-slate-600">
          Ações equivalentes ao menu do deploy.sh, executadas somente nesta máquina pelo agente local autenticado.
          Operações destrutivas ou públicas exigem confirmação.
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        O agente deve estar ativo no host. Ele escuta somente em 127.0.0.1, valida cada sessão administrativa com o Back-Node e registra as ações em ~/.alex-grid/admin-agent-audit.jsonl.
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ACTIONS.map((card) => (
          <article key={`${card.action}-${card.target ?? card.title}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="font-semibold text-slate-900">{card.title}</h3>
            <p className="mt-1 min-h-10 text-xs leading-relaxed text-slate-600">{card.description}</p>
            {card.action === "install" && (
              <label className="mt-3 block text-xs font-medium text-slate-600">
                Componente
                <select
                  value={selectedInstallTarget}
                  onChange={(event) => setSelectedInstallTarget(event.target.value as (typeof INSTALL_TARGETS)[number])}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                >
                  {INSTALL_TARGETS.map((target) => <option key={target} value={target}>{target}</option>)}
                </select>
              </label>
            )}
            {card.action === "images" && (
              <label className="mt-3 block text-xs font-medium text-slate-600">
                Nó
                <select
                  value={selectedImageTarget}
                  onChange={(event) => setSelectedImageTarget(event.target.value as (typeof IMAGE_TARGETS)[number])}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                >
                  {IMAGE_TARGETS.map((target) => <option key={target} value={target}>{target}</option>)}
                </select>
              </label>
            )}
            <button
              type="button"
              onClick={() => void runAction(card)}
              disabled={busy || running}
              className="mt-3 w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Aguarde…" : "Executar"}
            </button>
          </article>
        ))}
      </div>

      {job && (
        <section className="overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-sm" aria-label="Saída da operação">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 px-4 py-3">
            <div>
              <h3 className="font-semibold text-white">{job.action}{job.target ? ` · ${job.target}` : ""}</h3>
              <p className="text-xs text-slate-400">
                {job.status} · iniciada {new Date(job.startedAt).toLocaleString("pt-BR")}
                {job.exitCode !== null ? ` · código ${job.exitCode}` : ""}
              </p>
            </div>
            {running && (
              <button
                type="button"
                onClick={() => void cancelJob()}
                disabled={busy}
                className="rounded-lg border border-rose-400 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-950 disabled:opacity-50"
              >
                Interromper operação
              </button>
            )}
          </div>
          <pre
            ref={outputRef}
            className="max-h-80 min-h-32 overflow-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-emerald-200"
            aria-live="polite"
          >
            {job.output || (running ? "Aguardando saída…" : "Operação finalizada sem saída.")}
          </pre>
          {running && (
            <form onSubmit={(event) => void sendInput(event)} className="flex gap-2 border-t border-slate-700 p-3">
              <input
                type={showInput ? "text" : "password"}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                maxLength={4096}
                autoComplete="off"
                aria-label="Resposta para o prompt do instalador"
                placeholder="Resposta para o instalador (entrada oculta)"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowInput((value) => !value)}
                className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200"
              >
                {showInput ? "Ocultar" : "Mostrar"}
              </button>
              <button
                type="submit"
                disabled={!input || busy}
                className="rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Enviar
              </button>
            </form>
          )}
        </section>
      )}
    </section>
  );
}
