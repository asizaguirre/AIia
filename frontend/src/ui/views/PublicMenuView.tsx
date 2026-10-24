import React, { useEffect, useMemo, useState } from "react";
import {
  DeliveryCatalogItem,
  DeliveryCalculationResult,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";

interface PublicMenu {
  title: string;
  description: string;
  accent_color: string;
  logo_url: string | null;
  items: DeliveryCatalogItem[];
}

interface ChatMessage {
  sender: "user" | "agent";
  text: string;
}

export const PublicMenuView: React.FC<{ slug: string }> = ({ slug }) => {
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Informações de entrega e cálculo inteligente
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryCalculationResult | null>(null);
  const [customerDistance, setCustomerDistance] = useState<number>(3.5);

  // Assistente público baseado nos produtos deste cardápio.
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { sender: "agent", text: "Olá! Posso mostrar produtos e preços, explicar os detalhes cadastrados, estimar a entrega e orientar como pedir. Pergunte também sobre pagamento, retirada, endereço ou horário; se a loja não tiver publicado os dados, aviso você." }
  ]);
  const [userQuery, setUserQuery] = useState("");
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenu(slug)
      .then((result) => {
        if (!cancelled) setMenu(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar este menu.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [slug]);

  const selected = useMemo(
    () => menu?.items.filter((item) => (quantities[item.id] || 0) > 0) || [],
    [menu, quantities]
  );
  const productsSubtotal = selected.reduce((sum, item) => sum + item.price * quantities[item.id], 0);

  // Recalcula frete ao alterar produtos ou distância
  useEffect(() => {
    if (!slug) return;
    DeliveryPlatformManager.getPublicDeliveryOptions(slug, customerDistance, productsSubtotal)
      .then((opts) => setDeliveryOptions(opts))
      .catch(console.error);
  }, [slug, customerDistance, productsSubtotal]);

  const money = (value: number) => new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);

  const deliveryFee = deliveryOptions?.lowest_delivery_fee || 0;
  const finalTotal = productsSubtotal > 0 ? productsSubtotal + deliveryFee : 0;

  const changeQuantity = (itemId: string, delta: number) => {
    setQuantities((current) => {
      const next = Math.max(0, Math.min(30, (current[itemId] || 0) + delta));
      return { ...current, [itemId]: next };
    });
    setSuccess(null);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userQuery.trim() || chatLoading) return;
    const msg = userQuery.trim();
    setUserQuery("");
    setChatMessages((prev) => [...prev, { sender: "user", text: msg }]);
    setChatLoading(true);
    try {
      const res = await DeliveryPlatformManager.chatWithPublicMenuAgent(slug, msg, customerDistance);
      setChatMessages((prev) => [...prev, { sender: "agent", text: res.answer }]);
    } catch (reason) {
      const detail = reason instanceof Error && reason.message.trim()
        ? ` ${reason.message}`
        : "";
      setChatMessages((prev) => [...prev, {
        sender: "agent",
        text: `Desculpe, não consegui obter a resposta no momento.${detail} Por favor tente novamente.`,
      }]);
    } finally {
      setChatLoading(false);
    }
  };

  const submitOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!menu || selected.length === 0) {
      setError("Adicione pelo menos um produto ao pedido.");
      return;
    }
    setSending(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await DeliveryPlatformManager.submitPublicMenuOrder(slug, {
        customer_name: customerName.trim(),
        customer_phone: customerPhone,
        notes: `${notes.trim()}${deliveryOptions ? ` | Entregador Prioritário: ${deliveryOptions.recommended_carrier} (Frete: ${money(deliveryFee)})` : ""}`,
        items: selected.map((item) => ({ id: item.id, quantity: quantities[item.id] })),
      });
      setSuccess(`${result.message} Número do pedido: ${result.order_id}`);
      setQuantities({});
      setCustomerName("");
      setCustomerPhone("");
      setNotes("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 text-slate-600 font-sans">Carregando cardápio…</main>;
  }
  if (!menu) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center text-slate-700 font-sans">{error || "Este cardápio não está disponível."}</main>;
  }

  const groups = menu.items.reduce((result, item) => {
    const group = result.get(item.category) || [];
    group.push(item);
    result.set(item.category, group);
    return result;
  }, new Map<string, DeliveryCatalogItem[]>());

  return (
    <main className="min-h-screen bg-slate-50 text-slate-800 font-sans pb-20">
      {/* Cabeçalho do Cardápio com Cores Claras e Acolhedoras */}
      <header className="border-b border-slate-200 bg-white shadow-sm sticky top-0 z-30">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <div className="flex items-center gap-4">
            {menu.logo_url && <img src={menu.logo_url} alt="" className="h-16 w-16 rounded-2xl object-cover shadow-sm border border-slate-100" />}
            <div>
              <h1 className="text-2xl font-black text-slate-900" style={{ color: menu.accent_color }}>{menu.title}</h1>
              {menu.description && <p className="mt-0.5 max-w-2xl text-xs sm:text-sm text-slate-500">{menu.description}</p>}
            </div>
          </div>

          {/* Botão para Acionar o Agente de Dúvidas */}
          <button
            onClick={() => setChatOpen(!chatOpen)}
            className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-100 transition"
          >
            <span>🤖</span>
            <span className="hidden sm:inline">Dúvidas com Agente de IA</span>
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_370px] sm:px-6">
        {/* Seção Principal de Produtos */}
        <section className="space-y-8">
          {/* Banner de Entregador Inteligente e Menor Preço */}
          {deliveryOptions && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Entrega Otimizada para sua Região
                </span>
                <p className="text-xs font-semibold text-emerald-950 mt-1">
                  Menor frete com <strong>{deliveryOptions.recommended_carrier}</strong> ({money(deliveryOptions.lowest_delivery_fee)})
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-emerald-900">
                <span>Distância:</span>
                <select
                  value={customerDistance}
                  onChange={(e) => setCustomerDistance(Number(e.target.value))}
                  className="rounded-lg border border-emerald-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                >
                  <option value={1.5}>Até 2 km</option>
                  <option value={3.5}>Até 4 km</option>
                  <option value={6.0}>Até 6 km</option>
                  <option value={10.0}>Até 10 km</option>
                </select>
              </div>
            </div>
          )}

          {menu.items.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-500 shadow-sm">
              A loja ainda não publicou produtos disponíveis.
            </div>
          ) : Array.from(groups.entries()).map(([category, items]) => (
            <section key={category}>
              <h2 className="mb-4 border-b border-slate-200 pb-2 text-lg font-bold text-slate-900">{category}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {items.map((item) => (
                  <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm hover:shadow-md transition">
                    {item.image_url && <img src={item.image_url} alt="" className="h-44 w-full object-cover" loading="lazy" />}
                    <div className="p-4">
                      <h3 className="font-bold text-slate-900">{item.name}</h3>
                      {item.description && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{item.description}</p>}
                      <div className="mt-4 flex items-center justify-between">
                        <strong className="text-base font-extrabold" style={{ color: menu.accent_color }}>{money(item.price)}</strong>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Remover ${item.name}`}
                            onClick={() => changeQuantity(item.id, -1)}
                            className="h-8 w-8 rounded-full border border-slate-200 bg-slate-50 text-slate-700 font-bold hover:bg-slate-100 transition"
                          >
                            −
                          </button>
                          <span className="min-w-5 text-center font-bold text-slate-800">{quantities[item.id] || 0}</span>
                          <button
                            type="button"
                            aria-label={`Adicionar ${item.name}`}
                            onClick={() => changeQuantity(item.id, 1)}
                            className="h-8 w-8 rounded-full text-white font-bold shadow-sm hover:opacity-90 transition"
                            style={{ backgroundColor: menu.accent_color }}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </section>

        {/* Carrinho Lateral e Finalização do Pedido */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:sticky lg:top-24">
          <h2 className="text-lg font-bold text-slate-900">Seu Pedido</h2>
          {selected.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Nenhum produto adicionado ainda.</p>
          ) : (
            <ul className="mt-4 space-y-2.5 text-sm divide-y divide-slate-100">
              {selected.map((item) => (
                <li key={item.id} className="pt-2 flex justify-between gap-3 text-slate-700">
                  <span>{quantities[item.id]}× {item.name}</span>
                  <span className="font-semibold text-slate-900">{money(item.price * quantities[item.id])}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Resumo de Valores e Frete Automático */}
          <div className="mt-4 border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Subtotal dos produtos:</span>
              <span className="font-semibold text-slate-800">{money(productsSubtotal)}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Taxa de Entrega ({deliveryOptions?.recommended_carrier || "Mais econômica"}):</span>
              <span className="font-semibold">{money(deliveryFee)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-black text-slate-900">
              <span>Total Final:</span>
              <span style={{ color: menu.accent_color }}>{money(finalTotal)}</span>
            </div>
          </div>

          <form onSubmit={submitOrder} className="mt-5 space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Seu Nome
              <input required maxLength={120} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              WhatsApp / Telefone
              <input required type="tel" maxLength={20} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Endereço / Observações
              <textarea maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm" placeholder="Rua, número e complemento..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>

            {error && <p role="alert" className="text-xs text-red-600 bg-red-50 p-2 rounded-lg">{error}</p>}
            {success && <p role="status" className="text-xs text-emerald-700 bg-emerald-50 p-2 rounded-lg font-bold">{success}</p>}

            <button
              disabled={sending || selected.length === 0}
              className="w-full rounded-xl py-3 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50 transition"
              style={{ backgroundColor: menu.accent_color }}
            >
              {sending ? "Enviando Pedido…" : `Confirmar Pedido • ${money(finalTotal)}`}
            </button>
            <p className="text-[11px] text-center text-slate-400">Pagamento combinado diretamente na entrega.</p>
          </form>
        </aside>
      </div>

      {/* Widget Flutuante do Agente n8n / RAG para Tirar Dúvidas */}
      {chatOpen && (
        <div className="fixed bottom-4 right-4 z-50 w-96 max-w-[90vw] rounded-2xl border border-slate-200 bg-white shadow-2xl flex flex-col overflow-hidden">
          <div className="p-4 bg-indigo-600 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-lg">🤖</span>
              <div>
                <h3 className="text-sm font-bold">Assistente do Cardápio</h3>
                <p className="text-[11px] text-indigo-100">Cardápio, pedidos, entrega e informações da loja</p>
              </div>
            </div>
            <button onClick={() => setChatOpen(false)} className="text-white hover:text-slate-200 font-bold text-lg">×</button>
          </div>

          <div className="p-4 h-72 overflow-y-auto space-y-3 bg-slate-50 text-xs">
            {chatMessages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`p-3 rounded-2xl max-w-[85%] whitespace-pre-wrap ${msg.sender === "user" ? "bg-indigo-600 text-white" : "bg-white border border-slate-200 text-slate-800 shadow-sm"}`}>
                  {msg.text}
                </div>
              </div>
            ))}
            {chatLoading && <p className="text-slate-400 italic">O assistente está pesquisando no cardápio…</p>}
          </div>

          <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-200 bg-white flex gap-2">
            <input
              type="text"
              placeholder="Ex: O que mais tem? Posso retirar na loja?"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
            />
            <button
              type="submit"
              disabled={chatLoading}
              className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50"
            >
              Enviar
            </button>
          </form>
        </div>
      )}
    </main>
  );
};
