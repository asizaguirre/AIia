import React, { useEffect, useRef, useState } from "react";
import {
  DeliveryCatalogItem,
  DeliveryCalculationResult,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface PublicMenu {
  title: string;
  description: string;
  accent_color: string;
  logo_url: string | null;
  items: DeliveryCatalogItem[];
  pickup_location?: {
    address: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    cep?: string;
    notes?: string;
  };
  category_pickups?: Array<{
    category: string;
    address: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    cep?: string;
    notes?: string;
  }>;
  agent_name?: string;
}

interface ChatMessage {
  sender: "user" | "agent";
  text: string;
  poweredByAi?: boolean;
}

interface CurrentOrder {
  id: string;
  status: string;
}

const DELIVERY_PROVIDER_LABELS: Record<string, string> = {
  IFOOD: "iFood",
  UBER_EATS: "Uber Eats",
  RAPPI: "Rappi",
  "99FOOD": "99Food",
  KEETA: "Keeta",
};

// ─── Ícone de rosto amigável (SVG inline) ─────────────────────────────────────
const FriendlyFaceIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = "",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Rosto */}
    <circle cx="18" cy="18" r="16" fill="currentColor" opacity="0.15" />
    <circle cx="18" cy="18" r="14" fill="white" opacity="0.9" />
    {/* Olhos */}
    <circle cx="13" cy="15" r="2.2" fill="currentColor" />
    <circle cx="23" cy="15" r="2.2" fill="currentColor" />
    {/* Brilho nos olhos */}
    <circle cx="14" cy="14" r="0.7" fill="white" />
    <circle cx="24" cy="14" r="0.7" fill="white" />
    {/* Sorriso */}
    <path
      d="M11.5 21.5 Q18 27 24.5 21.5"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      fill="none"
    />
    {/* Bochechas */}
    <circle cx="10.5" cy="21" r="2.5" fill="currentColor" opacity="0.18" />
    <circle cx="25.5" cy="21" r="2.5" fill="currentColor" opacity="0.18" />
  </svg>
);

// ─── Componente principal ─────────────────────────────────────────────────────

export const PublicMenuView: React.FC<{ slug: string; isEmbedded?: boolean }> = ({ slug, isEmbedded = false }) => {
  // Dados
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Carrinho: quantidade por item
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  // Entrega
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryCalculationResult | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [customerDistance, setCustomerDistance] = useState<number>(3.5);
  const [selectedDeliveryProvider, setSelectedDeliveryProvider] = useState("");

  // Drawer de checkout
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  // Chat
  const [chatOpen, setChatOpen] = useState(false);
  const [agentName, setAgentName] = useState("Assistente");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [currentOrder, setCurrentOrder] = useState<CurrentOrder | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  // ── Carregar menu ──────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenu(slug)
      .then((result) => {
        if (cancelled) return;
        setMenu(result);
        if (result.agent_name) setAgentName(result.agent_name);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setLoadError(err instanceof Error ? err.message : "Cardápio indisponível.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // ── Calcular frete ao mudar distância ou itens ─────────────────────────────
  const productsSubtotal = menu?.items.reduce(
    (sum, item) => sum + item.price * (quantities[item.id] || 0),
    0
  ) ?? 0;

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setDeliveryOptions(null);
    setDeliveryError(null);
    DeliveryPlatformManager.getPublicDeliveryOptions(slug, customerDistance, productsSubtotal)
      .then((options) => {
        if (!cancelled) {
          setDeliveryOptions(options);
          const availableOptions = options.delivery_options ?? [];
          setSelectedDeliveryProvider((current) =>
            availableOptions.some((option) => option.providerKey === current)
              ? current
              : availableOptions.find((option) => option.logisticsMode === "propria")?.providerKey
                ?? availableOptions[0]?.providerKey
                ?? ""
          );
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setDeliveryError(reason instanceof Error
            ? reason.message
            : "Não foi possível verificar a disponibilidade de entrega.");
        }
      });
    return () => { cancelled = true; };
  }, [slug, customerDistance, productsSubtotal]);

  // ── Chat: scroll automático ────────────────────────────────────────────────
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  // ── Chat: limpar histórico ao abrir ───────────────────────────────────────
  const openChat = () => {
    setChatMessages([
      {
        sender: "agent",
        text: `Olá! Sou ${agentName}. 😊 Pode perguntar à vontade sobre produtos, preços, formas de pagamento, entrega ou qualquer dúvida sobre a loja.`,
      },
    ]);
    setUserQuery("");
    setChatOpen(true);
    setTimeout(() => chatInputRef.current?.focus(), 120);
  };

  // ── Helpers ───────────────────────────────────────────────────────────────
  const money = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

  const changeQty = (itemId: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, Math.min(30, (prev[itemId] || 0) + delta));
      return { ...prev, [itemId]: next };
    });
  };

  const selectedItems = menu?.items.filter((i) => (quantities[i.id] || 0) > 0) ?? [];
  const cartCount = selectedItems.reduce((s, i) => s + quantities[i.id], 0);
  const deliveryChoices = deliveryOptions?.delivery_options ?? [];
  const selectedDeliveryOption = deliveryChoices.find(
    (option) => option.providerKey === selectedDeliveryProvider
  );
  const deliveryAvailable = selectedDeliveryOption !== undefined;
  const deliveryFee = selectedDeliveryOption?.deliveryFee ?? 0;
  const deliveryFeeNeedsConfirmation = selectedDeliveryOption?.quoteStatus === "PENDING";
  const finalTotal = productsSubtotal > 0 ? productsSubtotal + deliveryFee : 0;

  // ── Enviar mensagem no chat ────────────────────────────────────────────────
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = userQuery.trim();
    if (!msg || chatLoading) return;
    setUserQuery("");
    setChatMessages((prev) => [...prev, { sender: "user", text: msg }]);
    setChatLoading(true);
    try {
      const res = await DeliveryPlatformManager.chatWithPublicMenuAgent(
        slug,
        msg,
        customerDistance,
        selectedItems.map((item) => ({ item_id: item.id, quantity: quantities[item.id] })),
        chatMessages.map((message) => ({
          role: message.sender === "agent" ? "assistant" as const : "user" as const,
          content: message.text,
        })),
        currentOrder?.id
      );
      if (res.agent_name) setAgentName(res.agent_name);
      setChatMessages((prev) => [
        ...prev,
        { sender: "agent", text: res.answer, poweredByAi: res.powered_by_ai },
      ]);
    } catch (err) {
      const detail = err instanceof Error ? ` ${err.message}` : "";
      setChatMessages((prev) => [
        ...prev,
        { sender: "agent", text: `Não consegui responder agora.${detail} Tente novamente.` },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // ── Confirmar pedido ──────────────────────────────────────────────────────
  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!menu || selectedItems.length === 0) {
      setOrderError("Adicione pelo menos um produto antes de confirmar.");
      return;
    }
    if (!deliveryAvailable) {
      setOrderError(deliveryError ?? "A loja não possui entrega ativa para esta distância e valor de pedido.");
      return;
    }
    setSending(true);
    setOrderError(null);
    setOrderSuccess(null);
    try {
      const result = await DeliveryPlatformManager.submitPublicMenuOrder(slug, {
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        notes: notes.trim(),
        distance_km: customerDistance,
        delivery_provider: selectedDeliveryProvider,
        items: selectedItems.map((i) => ({ id: i.id, quantity: quantities[i.id] })),
      });
      setCurrentOrder({ id: result.order_id, status: result.status });
      setOrderSuccess(`Pedido recebido! Nº ${result.order_id}`);
      setQuantities({});
      setCustomerName("");
      setCustomerPhone("");
      setNotes("");
      // Fecha o checkout após 3 s para o cliente ler a confirmação
      setTimeout(() => {
        setCheckoutOpen(false);
        setOrderSuccess(null);
      }, 3500);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  };

  // ── Estados de loading / erro ─────────────────────────────────────────────
  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 font-sans">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
          <p className="text-sm">Carregando cardápio…</p>
        </div>
      </main>
    );
  }
  if (!menu) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center font-sans text-slate-700">
        {loadError || "Este cardápio não está disponível."}
      </main>
    );
  }

  // Agrupa itens por categoria
  const groups = menu.items.reduce((map, item) => {
    map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return map;
  }, new Map<string, DeliveryCatalogItem[]>());

  const QUICK_QUESTIONS = [
    "O que vocês têm?",
    "Aceitam PIX?",
    "Qual o frete?",
    "Como faço um pedido?",
  ];

  // ─── RENDER ───────────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-slate-50 pb-32 font-sans text-slate-800">

      {/* ══════════════════════ CABEÇALHO ══════════════════════ */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-4 sm:px-6">
          {menu.logo_url && (
            <img
              src={menu.logo_url}
              alt={menu.title}
              className="h-14 w-14 flex-shrink-0 rounded-2xl border border-slate-100 object-cover shadow-sm"
            />
          )}
          <div className="min-w-0 flex-1">
            <h1
              className="truncate text-xl font-black sm:text-2xl"
              style={{ color: menu.accent_color }}
            >
              {menu.title}
            </h1>
            {menu.description && (
              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 sm:line-clamp-2">
                {menu.description}
              </p>
            )}
          </div>
          {/* Sem botão "Falar com IA" aqui — fica só no FAB flutuante */}
        </div>
      </header>

      {/* ══════════════════════ PRODUTOS ══════════════════════ */}
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">

        {/* Informações de Retirada / Filial caso a página seja específica ou tenha local cadastrado */}
        {menu.pickup_location && menu.pickup_location.address && (
          <div className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="text-2xl">📍</span>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                  Endereço de Retirada & Atendimento Local
                </span>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {menu.pickup_location.address}
                  {menu.pickup_location.neighborhood ? `, ${menu.pickup_location.neighborhood}` : ""}
                  {menu.pickup_location.city ? ` - ${menu.pickup_location.city}` : ""}
                  {menu.pickup_location.state ? `/${menu.pickup_location.state}` : ""}
                </p>
                {menu.pickup_location.notes && (
                  <p className="text-xs text-slate-600 mt-0.5">💡 {menu.pickup_location.notes}</p>
                )}
              </div>
            </div>
            <span className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 border border-indigo-100 shadow-2xs self-start sm:self-auto">
              Retirada no Balcão Disponível
            </span>
          </div>
        )}

        {/* Opções de entrega */}
        {deliveryOptions && (
          <div
            role={deliveryChoices.length === 0 ? "status" : undefined}
            className={`mb-6 rounded-2xl border p-4 shadow-sm ${
              deliveryChoices.length > 0
                ? "border-emerald-200 bg-emerald-50/80"
                : "border-amber-200 bg-amber-50"
            }`}
          >
            <p className={`text-sm font-semibold ${
              deliveryChoices.length > 0 ? "text-emerald-950" : "text-amber-900"
            }`}>
              {deliveryChoices.length > 0
                ? `🚚 Entrega disponível por ${deliveryChoices.length === 1
                  ? "uma modalidade"
                  : `${deliveryChoices.length} modalidades`}.`
                : "Não há entrega própria ou parceiro disponível para esta distância. Ajuste a distância ou consulte a loja."}
            </p>
          </div>
        )}
        {deliveryError && (
          <div role="alert" className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {deliveryError}
          </div>
        )}

        {/* Lista de produtos */}
        {menu.items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-400 shadow-sm">
            <p className="mb-3 text-3xl">🍽️</p>
            <p className="font-semibold">Nenhum produto disponível ainda.</p>
          </div>
        ) : (
          <div className="space-y-10">
            {Array.from(groups.entries()).map(([category, items]) => (
              <section key={category}>
                <h2 className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-2 text-base font-bold text-slate-900">
                  <span
                    className="inline-block h-1 w-5 rounded-full"
                    style={{ backgroundColor: menu.accent_color }}
                  />
                  {category}
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {items.map((item) => {
                    const qty = quantities[item.id] || 0;
                    return (
                      <article
                        key={item.id}
                        className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md hover:border-slate-300"
                      >
                        {item.image_url && (
                          <div className="relative h-44 overflow-hidden bg-slate-100">
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="h-full w-full object-cover transition group-hover:scale-105"
                              loading="lazy"
                            />
                            <div
                              className="absolute bottom-2 right-2 rounded-xl px-2.5 py-1 text-xs font-extrabold text-white shadow"
                              style={{ backgroundColor: menu.accent_color }}
                            >
                              {money(item.price)}
                            </div>
                          </div>
                        )}
                        <div className="p-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-bold leading-snug text-slate-900">{item.name}</h3>
                              {item.description && (
                                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                                  {item.description}
                                </p>
                              )}
                            </div>
                            {!item.image_url && (
                              <strong
                                className="flex-shrink-0 text-base font-extrabold"
                                style={{ color: menu.accent_color }}
                              >
                                {money(item.price)}
                              </strong>
                            )}
                          </div>

                          {/* Controle +/- */}
                          <div className="mt-4 flex items-center justify-between">
                            <span className="text-xs text-slate-400">{item.category}</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label={`Remover ${item.name}`}
                                onClick={() => changeQty(item.id, -1)}
                                disabled={qty === 0}
                                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-30"
                              >
                                −
                              </button>
                              <span className="min-w-[1.5rem] text-center text-sm font-bold text-slate-800">
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Adicionar ${item.name}`}
                                onClick={() => changeQty(item.id, 1)}
                                className="flex h-8 w-8 items-center justify-center rounded-full font-bold text-white shadow-sm transition hover:opacity-90 active:scale-95"
                                style={{ backgroundColor: menu.accent_color }}
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* ══════════════ FAIXA DE RESUMO DO CARRINHO (sticky bottom) ══════════ */}
      {cartCount > 0 && !checkoutOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-2xl backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {/* Badge de itens */}
              <span
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white shadow"
                style={{ backgroundColor: menu.accent_color }}
              >
                {cartCount}
              </span>
              <div className="leading-tight">
                <p className="text-xs text-slate-500">
                  {cartCount === 1 ? "1 item" : `${cartCount} itens`}
                </p>
                <p className="text-sm font-extrabold text-slate-900">{money(productsSubtotal)}</p>
              </div>
            </div>
            <button
              onClick={() => setCheckoutOpen(true)}
              className="rounded-2xl px-6 py-3 text-sm font-bold text-white shadow-lg transition hover:opacity-95 active:scale-95"
              style={{ backgroundColor: menu.accent_color }}
            >
              Ver meu pedido →
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════ DRAWER DE CHECKOUT ═══════════════════ */}
      {checkoutOpen && (
        <>
          {/* Overlay */}
          <div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm"
            onClick={() => setCheckoutOpen(false)}
          />

          {/* Painel deslizante de baixo */}
          <div className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl bg-white shadow-2xl">
            {/* Handle + cabeçalho */}
            <div className="flex-shrink-0 px-5 pt-4 pb-3">
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200" />
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-slate-900">Seu Pedido</h2>
                <button
                  onClick={() => setCheckoutOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Fechar"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Conteúdo com scroll */}
            <div className="flex-1 overflow-y-auto px-5 pb-2">

              {/* Itens selecionados */}
              <ul className="divide-y divide-slate-100 text-sm">
                {selectedItems.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-3">
                    {/* Controle de quantidade inline */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeQty(item.id, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
                      >
                        −
                      </button>
                      <span
                        className="flex h-6 min-w-[1.5rem] items-center justify-center rounded-full px-1 text-xs font-extrabold text-white"
                        style={{ backgroundColor: menu.accent_color }}
                      >
                        {quantities[item.id]}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeQty(item.id, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
                      >
                        +
                      </button>
                    </div>
                    <span className="flex-1 text-slate-800">{item.name}</span>
                    <span className="flex-shrink-0 font-semibold text-slate-900">
                      {money(item.price * quantities[item.id])}
                    </span>
                  </li>
                ))}
              </ul>

              {/* Modalidade de entrega */}
              <fieldset className="mt-4 space-y-2">
                <legend className="mb-2 text-xs font-semibold text-slate-700">Como deseja receber?</legend>
                <label className="block text-xs text-slate-600">
                  Distância estimada
                  <select
                    value={customerDistance}
                    onChange={(event) => setCustomerDistance(Number(event.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm"
                  >
                    <option value={1.5}>Até 2 km</option>
                    <option value={3.5}>Até 4 km</option>
                    <option value={6.0}>Até 6 km</option>
                    <option value={10.0}>Até 10 km</option>
                  </select>
                </label>
                {deliveryOptions && deliveryChoices.length === 0 && (
                  <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Nenhuma modalidade disponível para essa distância.
                  </p>
                )}
                {deliveryChoices.map((option) => {
                  const providerLabel = option.providerKey === "PROPRIA"
                    ? "Entrega própria da loja"
                    : DELIVERY_PROVIDER_LABELS[option.providerKey] ?? option.providerName.replaceAll("_", " ");
                  return (
                    <label
                      key={option.providerKey}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                        selectedDeliveryProvider === option.providerKey
                          ? "border-indigo-400 bg-indigo-50"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <input
                        type="radio"
                        name="delivery-provider"
                        value={option.providerKey}
                        checked={selectedDeliveryProvider === option.providerKey}
                        onChange={() => setSelectedDeliveryProvider(option.providerKey)}
                        className="mt-0.5"
                      />
                      <span className="flex-1">
                        <span className="block text-sm font-semibold text-slate-900">{providerLabel}</span>
                        <span className="mt-0.5 block text-xs text-slate-600">
                          {option.quoteStatus === "PENDING"
                            ? "Frete a confirmar pela loja após o pedido."
                            : `${money(option.deliveryFee ?? 0)}${option.estimatedMinutes
                              ? ` · ${option.estimatedMinutes} min`
                              : ""}`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>

              {/* Totais */}
              <div className="mt-3 space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-800">{money(productsSubtotal)}</span>
                </div>
                {deliveryAvailable && deliveryOptions && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Entrega — {selectedDeliveryOption
                      ? DELIVERY_PROVIDER_LABELS[selectedDeliveryOption.providerKey]
                        ?? selectedDeliveryOption.providerName.replaceAll("_", " ")
                      : ""}</span>
                    <span className="font-semibold">
                      {deliveryFeeNeedsConfirmation ? "A confirmar" : money(deliveryFee)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                  <span>Total</span>
                  <span style={{ color: menu.accent_color }}>
                    {deliveryFeeNeedsConfirmation ? `${money(productsSubtotal)} + frete a confirmar` : money(finalTotal)}
                  </span>
                </div>
              </div>

              {/* Formulário de dados do cliente */}
              <form onSubmit={submitOrder} className="mt-5 space-y-3" id="checkout-form">
                <p className="text-xs font-semibold text-slate-700">Seus dados para entrega</p>

                <label className="block text-xs text-slate-600">
                  Nome completo *
                  <input
                    required
                    maxLength={120}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    placeholder="Como devemos chamar você?"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </label>

                <label className="block text-xs text-slate-600">
                  WhatsApp / Telefone *
                  <input
                    required
                    type="tel"
                    maxLength={20}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    placeholder="(00) 00000-0000"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </label>

                <label className="block text-xs text-slate-600">
                  Endereço / Observações
                  <textarea
                    maxLength={500}
                    rows={2}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    placeholder="Rua, número, complemento, ponto de referência…"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>

                {orderError && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-xs font-medium text-red-600">
                    {orderError}
                  </p>
                )}
                {orderSuccess && (
                  <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700">
                    ✅ {orderSuccess}
                  </p>
                )}
              </form>
            </div>

            {/* Rodapé fixo com botão de confirmar */}
            <div className="flex-shrink-0 border-t border-slate-100 bg-white px-5 py-4">
              <button
                type="submit"
                form="checkout-form"
                disabled={sending || selectedItems.length === 0 || !deliveryAvailable}
                className="w-full rounded-2xl py-3.5 text-sm font-bold text-white shadow-md transition hover:opacity-95 active:scale-95 disabled:opacity-50"
                style={{ backgroundColor: menu.accent_color }}
              >
                {sending ? "Enviando pedido…" : deliveryFeeNeedsConfirmation
                  ? `Confirmar Pedido · ${money(productsSubtotal)} + frete a confirmar`
                  : `Confirmar Pedido · ${money(finalTotal)}`}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-400">
                Pagamento combinado diretamente com a loja na entrega ou retirada.
              </p>
            </div>
          </div>
        </>
      )}

      {/* ══════════════════ FAB DE CHAT (fixo no canto) ══════════════════ */}
      {!chatOpen && (
        <button
          onClick={openChat}
          aria-label="Abrir assistente"
          className={`fixed z-40 flex items-center justify-center rounded-full shadow-2xl transition hover:scale-105 active:scale-95 ${
            cartCount > 0
              ? "bottom-20 right-5 h-12 w-12"   // sobe quando a faixa do carrinho aparece
              : "bottom-6 right-5 h-14 w-14"
          }`}
          style={{ backgroundColor: menu.accent_color }}
        >
          <FriendlyFaceIcon
            size={cartCount > 0 ? 26 : 30}
            className="text-white"
          />
          {/* Badge de "online" */}
          <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-white" />
        </button>
      )}

      {/* ═══════════════════ WIDGET DE CHAT ═══════════════════ */}
      {chatOpen && (
        <div className="fixed bottom-4 right-4 z-50 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl sm:w-96">

          {/* Cabeçalho do chat */}
          <div
            className="flex items-center justify-between p-4"
            style={{
              background: `linear-gradient(135deg, ${menu.accent_color}ee, ${menu.accent_color}99)`,
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm">
                <FriendlyFaceIcon size={26} className="text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">{agentName}</h3>
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
                  <p className="text-[11px] text-white/80">Online — pronto para ajudar</p>
                </div>
              </div>
            </div>
            <button
              onClick={() => setChatOpen(false)}
              aria-label="Fechar chat"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-white/80 transition hover:bg-white/20 hover:text-white"
            >
              ✕
            </button>
          </div>

          {/* Área de mensagens */}
          <div className="flex h-72 flex-col gap-3 overflow-y-auto bg-slate-50 p-4 text-xs">
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    msg.sender === "user"
                      ? "text-white"
                      : "border border-slate-200 bg-white text-slate-800 shadow-sm"
                  }`}
                  style={msg.sender === "user" ? { backgroundColor: menu.accent_color } : {}}
                >
                  {msg.text}
                </div>
                {msg.sender === "agent" && msg.poweredByAi && (
                  <span className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-indigo-400">
                    ✨ IA
                  </span>
                )}
              </div>
            ))}

            {chatLoading && (
              <div className="flex items-start">
                <div className="flex gap-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Sugestões rápidas — só na primeira mensagem */}
          {chatMessages.length <= 1 && (
            <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-white px-4 py-2.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setUserQuery(q);
                    chatInputRef.current?.focus();
                  }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={handleSendMessage}
            className="flex gap-2 border-t border-slate-100 bg-white p-3"
          >
            <input
              ref={chatInputRef}
              type="text"
              placeholder="Pergunte sobre o cardápio ou entrega…"
              className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-1 focus:ring-indigo-400"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              maxLength={500}
            />
            <button
              type="submit"
              disabled={chatLoading || !userQuery.trim()}
              aria-label="Enviar"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-2xl text-sm text-white shadow-sm transition hover:opacity-90 active:scale-95 disabled:opacity-40"
              style={{ backgroundColor: menu.accent_color }}
            >
              ➤
            </button>
          </form>
        </div>
      )}
    </main>
  );
};
