import React, { useState, useRef, useEffect, useCallback } from "react";
import { HelpIcon } from "./HelpIcon";

interface HelpMeButtonProps {
  /** Current screen/context identifier for the agent */
  screenContext: string;
  /** Additional context data for the agent */
  contextData?: Record<string, any>;
  /** Button variant */
  variant?: "primary" | "secondary" | "outline";
  /** Size */
  size?: "sm" | "md" | "lg";
}

/**
 * HelpMeButton - Opens a full chat interface with the Internal Help Agent.
 * The agent has access to all system data: products, prices, deliveries, inventory, configs.
 */
export const HelpMeButton: React.FC<HelpMeButtonProps> = ({
  screenContext,
  contextData = {},
  variant = "primary",
  size = "md",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Array<{
    id: string;
    sender: "user" | "agent";
    text: string;
    timestamp: number;
    isLoading?: boolean;
  }>>([]);
  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const sizeClasses = {
    sm: "px-3 py-1.5 text-xs",
    md: "px-4 py-2 text-sm",
    lg: "px-5 py-2.5 text-base",
  };

  const variantClasses = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700",
    secondary: "bg-emerald-600 text-white hover:bg-emerald-700",
    outline: "border-2 border-indigo-600 text-indigo-600 hover:bg-indigo-50",
  };

  // Scroll to bottom when messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load initial welcome message when opened
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      // Fetch initial context-aware greeting from agent
      fetchInitialMessage();
    }
  }, [isOpen]);

  const fetchInitialMessage = async () => {
    try {
      const session = (window as any).__ALEX_SESSION__;
      const token = session?.accessToken;

      if (!token) {
        setMessages([{
          id: "welcome",
          sender: "agent",
          text: `Olá! Sou o **Agente Interno AlEx** 🤖\n\nEstou aqui para te ajudar com **${getScreenLabel(screenContext)}**. Tenho acesso completo a todos os dados do sistema: produtos, preços, entregas, estoque, configurações de integração, pedidos e muito mais.\n\nComo posso te ajudar hoje?`,
          timestamp: Date.now(),
        }]);
        return;
      }

      const response = await fetch(`/api/internal/help/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: `USER_STARTED_HELP:${screenContext}`,
          context: { screenContext, ...contextData },
          isNewConversation: true,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.reply) {
          setMessages([{
            id: "welcome",
            sender: "agent",
            text: data.reply,
            timestamp: Date.now(),
          }]);
          return;
        }
      }
    } catch (e) {
      console.warn("Failed to fetch initial help message:", e);
    }

    // Fallback
    setMessages([{
      id: "welcome",
      sender: "agent",
      text: `Olá! Sou o **Agente Interno AlEx** 🤖\n\nEstou aqui para te ajudar com **${getScreenLabel(screenContext)}**. Tenho acesso completo a todos os dados do sistema: produtos, preços, entregas, estoque, configurações de integração, pedidos e muito mais.\n\nComo posso te ajudar hoje?`,
      timestamp: Date.now(),
    }]);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = inputValue.trim();
    if (!msg || isSending) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      sender: "user" as const,
      text: msg,
      timestamp: Date.now(),
    };

    const loadingMsg = {
      id: `loading-${Date.now()}`,
      sender: "agent" as const,
      text: "",
      timestamp: Date.now(),
      isLoading: true,
    };

    setMessages((prev) => [...prev, userMsg, loadingMsg]);
    setInputValue("");
    setIsSending(true);

    try {
      const session = (window as any).__ALEX_SESSION__;
      const token = session?.accessToken;

      if (!token) {
        throw new Error("Sessão não autenticada. Faça login novamente.");
      }

      const response = await fetch(`/api/internal/help/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: msg,
          context: { screenContext, ...contextData },
          conversationHistory: messages.map((m) => ({ sender: m.sender, text: m.text })),
        }),
      });

      if (!response.ok) {
        throw new Error(`Erro ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      if (data.success && data.reply) {
        setMessages((prev) =>
          prev.map((m) => (m.id === loadingMsg.id ? { ...m, text: data.reply, isLoading: false } : m))
        );
      } else {
        throw new Error(data.message || "Resposta inválida do agente");
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Erro ao comunicar com o agente";
      setMessages((prev) =>
        prev.map((m) =>
          m.id === loadingMsg.id
            ? { ...m, text: `❌ ${errorMsg}\n\nTente novamente ou recarregue a página.`, isLoading: false }
            : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleClose = () => {
    setIsOpen(false);
    // Optionally clear messages on close, or keep for session
    // setMessages([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(e);
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`flex items-center gap-2 rounded-xl font-semibold shadow-sm transition ${variantClasses[variant]} ${sizeClasses[size]}`}
        aria-label="Ajuda completa - Abrir Agente Interno"
      >
        <span>🤖</span>
        <span>Help-me</span>
      </button>
    );
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Chat Panel */}
      <div
        className="fixed inset-x-4 bottom-4 top-4 z-50 mx-auto flex max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[600px] sm:w-[480px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-agent-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-indigo-600 to-indigo-500 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/20 text-lg">🤖</div>
            <div>
              <h3 id="help-agent-title" className="text-sm font-bold text-white">Agente Interno AlEx</h3>
              <p className="text-[11px] text-indigo-100">{getScreenLabel(screenContext)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <HelpIcon
              topic={`help-agent-${screenContext}`}
              fallbackExplanation="Este é o Agente Interno AlEx. Ele tem acesso a TODOS os dados do seu negócio: produtos, preços, estoque, pedidos, integrações de delivery, configurações e relatórios. Pergunte qualquer coisa sobre como configurar, otimizar ou solucionar problemas."
              size="sm"
            />
            <button
              onClick={handleClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-white/20 transition"
              aria-label="Fechar ajuda"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Messages */}
        <div
          ref={chatContainerRef}
          className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4 text-xs"
        >
          {messages.map((msg) => (
            <div key={msg.id} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  msg.sender === "user"
                    ? "bg-indigo-600 text-white"
                    : "border border-slate-200 bg-white text-slate-800 shadow-sm"
                } ${msg.isLoading ? "animate-pulse" : ""}`}
              >
                {msg.isLoading ? (
                  <div className="flex gap-1">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:0ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:150ms]" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-slate-300 [animation-delay:300ms]" />
                  </div>
                ) : (
                  msg.text
                )}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {/* Input */}
        <form onSubmit={sendMessage} className="flex gap-2 border-t border-slate-100 bg-white p-3">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={1000}
            placeholder="Pergunte sobre produtos, preços, entregas, estoque, configurações..."
            className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-indigo-400 focus:outline-none"
            disabled={isSending}
            autoFocus
          />
          <button
            type="submit"
            disabled={isSending || !inputValue.trim()}
            className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-600 text-sm text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-40"
            aria-label="Enviar"
          >
            ➤
          </button>
        </form>
      </div>
    </>
  );
};

function getScreenLabel(screenContext: string): string {
  const labels: Record<string, string> = {
    "auth-registration": "Cadastro de Negócio",
    "delivery-onboarding": "Cadastro Empresarial para Delivery",
    "delivery-integrations": "Integrações com Plataformas (iFood, Uber, etc.)",
    "delivery-own": "Configuração de Entrega Própria",
    "delivery-carriers": "Cotação de Entregadores em Tempo Real",
    "delivery-trends": "Tendências de Mercado (RAG)",
    "delivery-checklists": "Requisitos Oficiais das Plataformas",
    "delivery-products": "Produtos & Catálogo",
    "branch-menu": "Gerenciamento de Cardápio",
    "branch-orders": "Gerenciamento de Pedidos",
    "branch-price-optimization": "Otimização de Preços",
    "branch-market-study": "Estudo de Mercado",
    "branch-gamification": "Fidelidade e Promoções da Filial",
    "agents-studio": "Estúdio de Agentes de IA",
    "admin-approvals": "Painel Administrativo",
    "pending-approval": "Aguardando Aprovação",
    "import-back-conf": "Importação de Back-Conf",
    "public-menu-editor": "Editor de Cardápio Público",
  };
  return labels[screenContext] || screenContext;
}

export default HelpMeButton;