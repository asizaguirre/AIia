import React, { useEffect, useMemo, useRef, useState } from "react";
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

export interface CustomIngredient {
  id: string;
  name: string;
  price: number;
  xpBonus: number;
}

export interface CustomItemSelection {
  baseItem: DeliveryCatalogItem;
  quantity: number;
  addedIngredients: CustomIngredient[];
  removedIngredients: string[];
  unitFinalPrice: number;
  totalPrice: number;
  totalXp: number;
}

export interface WheelPrize {
  id: string;
  label: string;
  discountPct?: number;
  freeDelivery?: boolean;
  bonusItem?: string;
  xpBonus?: number;
  icon: string;
}

interface PublicMenuViewProps {
  slug?: string;
  isEmbedded?: boolean;
}

export const PublicMenuView: React.FC<PublicMenuViewProps> = ({ slug: propSlug, isEmbedded }) => {
  const hashSlug = window.location.hash.replace(/^#\/menu\/?/, "").split("?")[0];
  const slug = propSlug || hashSlug || "demo-burgers";

  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Carrinho padrão e Customizado
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customCart, setCustomCart] = useState<CustomItemSelection[]>([]);

  // Modal Customizador de Prato
  const [customizingItem, setCustomizingItem] = useState<DeliveryCatalogItem | null>(null);
  const [activeAddons, setActiveAddons] = useState<CustomIngredient[]>([]);
  const [activeRemovals, setActiveRemovals] = useState<string[]>([]);
  const [customQty, setCustomQty] = useState(1);

  // Benefícios & Cupons Promocionais
  const [showSpinWheel, setShowSpinWheel] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [wonPrize, setWonPrize] = useState<WheelPrize | null>(null);
  const [hasSpun, setHasSpun] = useState(false);

  // Entrega
  const [customerDistance, setCustomerDistance] = useState(3.0);
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryCalculationResult | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [selectedDeliveryProvider, setSelectedDeliveryProvider] = useState<string>("");

  // Checkout
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  // Chat
  const [chatOpen, setChatOpen] = useState(false);
  const [agentName, setAgentName] = useState("Assistente AlEx");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [currentOrder, setCurrentOrder] = useState<CurrentOrder | null>(null);

  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenu(slug)
      .then((result) => {
        if (cancelled) return;
        setMenu(result);
        if (result.agent_name) setAgentName(result.agent_name);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Cardápio indisponível.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [slug]);

  // ── 1. Adicionais Gamificados Dinâmicos (baseados nos produtos reais disponíveis na loja) ──
  const dynamicAddons: CustomIngredient[] = useMemo(() => {
    if (!menu || !menu.items || menu.items.length === 0) return [];

    // Produtos disponíveis na loja que não sejam o prato base em customização
    const candidateItems = menu.items.filter(
      (item) => item.available && item.id !== customizingItem?.id
    );

    if (candidateItems.length === 0) return [];

    // Prioriza itens categorizados como acompanhamentos, adicionais, bebidas, extras ou sobremesas
    const complementKeywords = [
      "adicional", "adicionais", "extra", "extras", "acompanhamento", "acompanhamentos",
      "molho", "molhos", "bebida", "bebidas", "sobremesa", "sobremesas", "porção", "porções",
      "bacon", "queijo", "bovino", "frango", "calda", "borda", "salada"
    ];

    const sorted = [...candidateItems].sort((a, b) => {
      const aIsComplement = complementKeywords.some(
        (k) => a.category.toLowerCase().includes(k) || a.name.toLowerCase().includes(k)
      );
      const bIsComplement = complementKeywords.some(
        (k) => b.category.toLowerCase().includes(k) || b.name.toLowerCase().includes(k)
      );
      if (aIsComplement && !bIsComplement) return -1;
      if (!aIsComplement && bIsComplement) return 1;
      return a.price - b.price;
    });

    return sorted.slice(0, 10).map((prod) => ({
      id: prod.id,
      name: prod.name,
      price: prod.price,
      // XP proporcional ao preço do item na loja
      xpBonus: Math.max(5, Math.round(prod.price * 2)),
    }));
  }, [menu, customizingItem]);

  // ── 2. Remoções de Ingredientes Dinâmicas (baseadas na descrição real do produto) ──
  const dynamicRemovals: string[] = useMemo(() => {
    if (!customizingItem) return [];

    // Se o lojista preencheu a descrição com ingredientes (separados por vírgula, conectivos ou traços)
    if (customizingItem.description && customizingItem.description.trim().length > 3) {
      const parts = customizingItem.description
        .split(/[,;\n•\/\+]|\be\b|\bcom\b/i)
        .map((p) => p.trim())
        .filter((p) => p.length >= 3 && p.length <= 40 && !p.match(/^(delicioso|especial|artesanal|fresco|porção|serve)$/i));

      if (parts.length >= 2) {
        return parts.slice(0, 6).map((part) => {
          const capitalized = part.charAt(0).toUpperCase() + part.slice(1);
          return `Sem ${capitalized}`;
        });
      }
    }

    // Se não há ingredientes discriminados na descrição, deriva do nicho da categoria
    const cat = (customizingItem.category || "").toLowerCase();
    const name = (customizingItem.name || "").toLowerCase();

    if (cat.includes("pizza") || name.includes("pizza")) {
      return ["Sem Cebola", "Sem Orégano", "Sem Azeitona", "Sem Tomate", "Massa Fina"];
    }
    if (cat.includes("lanche") || cat.includes("burger") || cat.includes("hamburguer") || name.includes("burger")) {
      return ["Sem Cebola", "Sem Picles", "Sem Maionese", "Sem Salada", "Pão sem Gergelim"];
    }
    if (cat.includes("bebida") || cat.includes("suco") || cat.includes("drink")) {
      return ["Sem Gelo", "Sem Açúcar", "Gelo Separado", "Adoçante à Parte"];
    }
    if (cat.includes("sobremesa") || cat.includes("doce") || cat.includes("açaí")) {
      return ["Sem Calda", "Menos Açúcar", "Sem Granola", "Sem Frutas"];
    }
    if (cat.includes("japa") || cat.includes("sushi") || cat.includes("oriental")) {
      return ["Sem Gergelim", "Sem Cebolinha", "Sem Cream Cheese", "Sem Molho Tarê"];
    }
    if (cat.includes("marmita") || cat.includes("prato") || cat.includes("almoço")) {
      return ["Sem Feijão", "Sem Cebola", "Sem Salada", "Feijão por Baixo"];
    }

    return ["Sem Cebola", "Sem Molho", "Sem Tempero Verde", "Molho à Parte", "Bem Passado"];
  }, [customizingItem]);

  // ── 3. Roleta da Sorte Dinâmica (prêmios baseados em produtos reais do cardápio) ──
  const dynamicWheelPrizes: WheelPrize[] = useMemo(() => {
    const prizes: WheelPrize[] = [
      { id: "p-10off", label: "10% de Desconto no Pedido", discountPct: 10, icon: "🏷️" },
      { id: "p-free-delivery", label: "Frete Grátis na Entrega", freeDelivery: true, icon: "🚚" },
      { id: "p-bonus-xp", label: "+50 XP Bônus no Pedido", xpBonus: 50, icon: "⚡" },
    ];

    if (menu && menu.items && menu.items.length > 0) {
      // Busca bebida real disponível no cardápio
      const availableDrink = menu.items.find(
        (i) => i.available && (i.category.toLowerCase().includes("bebida") || i.name.toLowerCase().match(/(refrigerante|suco|água|coca|guaraná)/i))
      );
      if (availableDrink) {
        prizes.push({
          id: `p-drink-${availableDrink.id}`,
          label: `Grátis: ${availableDrink.name}`,
          bonusItem: availableDrink.name,
          icon: "🥤",
        });
      }

      // Busca sobremesa ou acompanhamento real disponível
      const availableSide = menu.items.find(
        (i) => i.available && (i.category.toLowerCase().match(/(sobremesa|doce|acompanhamento|extra|entrada|porção)/i))
      );
      if (availableSide) {
        prizes.push({
          id: `p-side-${availableSide.id}`,
          label: `Grátis: ${availableSide.name}`,
          bonusItem: availableSide.name,
          icon: "🍰",
        });
      }
    }

    return prizes;
  }, [menu]);

  // Cálculos de Preço e Subtotais
  const regularSubtotal = menu?.items.reduce(
    (sum, item) => sum + item.price * (quantities[item.id] || 0),
    0
  ) ?? 0;

  const customSubtotal = customCart.reduce((sum, item) => sum + item.totalPrice, 0);
  const productsSubtotal = regularSubtotal + customSubtotal;

  const totalRegularItems = Object.values(quantities).reduce((a, b) => a + b, 0);
  const totalCustomItems = customCart.reduce((a, b) => a + b.quantity, 0);
  const totalItemsCount = totalRegularItems + totalCustomItems;

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    DeliveryPlatformManager.getPublicDeliveryOptions(slug, customerDistance, productsSubtotal)
      .then((options) => {
        if (!cancelled) {
          setDeliveryOptions(options);
          const availableOptions = options.delivery_options ?? [];
          setSelectedDeliveryProvider(
            availableOptions.find((o) => o.logisticsMode === "propria")?.providerKey ||
            availableOptions[0]?.providerKey || ""
          );
        }
      })
      .catch(() => {
        // Silencioso em fallback
      });
    return () => { cancelled = true; };
  }, [slug, customerDistance, productsSubtotal]);

  const money = (v: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

  const openCustomizer = (item: DeliveryCatalogItem) => {
    setCustomizingItem(item);
    setActiveAddons([]);
    setActiveRemovals([]);
    setCustomQty(1);
  };

  const toggleAddon = (addon: CustomIngredient) => {
    setActiveAddons((prev) =>
      prev.some((a) => a.id === addon.id)
        ? prev.filter((a) => a.id !== addon.id)
        : [...prev, addon]
    );
  };

  const toggleRemoval = (removal: string) => {
    setActiveRemovals((prev) =>
      prev.includes(removal) ? prev.filter((r) => r !== removal) : [...prev, removal]
    );
  };

  // Preço do item customizado em tempo real
  const currentCustomUnitPrice = (customizingItem?.price || 0) +
    activeAddons.reduce((sum, a) => sum + a.price, 0);
  const currentCustomTotalPrice = currentCustomUnitPrice * customQty;
  const currentCustomXp = ((customizingItem?.price || 0) * 1.5 + activeAddons.reduce((s, a) => s + a.xpBonus, 0)) * customQty;

  const addCustomItemToCart = () => {
    if (!customizingItem) return;
    const customEntry: CustomItemSelection = {
      baseItem: customizingItem,
      quantity: customQty,
      addedIngredients: activeAddons,
      removedIngredients: activeRemovals,
      unitFinalPrice: currentCustomUnitPrice,
      totalPrice: currentCustomTotalPrice,
      totalXp: Math.floor(currentCustomXp),
    };
    setCustomCart((prev) => [...prev, customEntry]);
    setCustomizingItem(null);
  };

  const spinTheWheel = () => {
    if (spinning || hasSpun) return;
    setSpinning(true);
    setTimeout(() => {
      const selected = dynamicWheelPrizes[Math.floor(Math.random() * dynamicWheelPrizes.length)];
      setWonPrize(selected);
      setSpinning(false);
      setHasSpun(true);
    }, 1800);
  };

  const selectedDeliveryOption = deliveryOptions?.delivery_options?.find(
    (o) => o.providerKey === selectedDeliveryProvider
  );
  let rawDeliveryFee = selectedDeliveryOption?.deliveryFee ?? 0;
  if (wonPrize?.freeDelivery) rawDeliveryFee = 0;

  let discountAmount = 0;
  if (wonPrize?.discountPct) {
    discountAmount = (productsSubtotal * wonPrize.discountPct) / 100;
  }
  const finalTotal = Math.max(0, productsSubtotal - discountAmount + rawDeliveryFee);

  const changeRegularQty = (id: string, delta: number) => {
    setQuantities((prev) => ({
      ...prev,
      [id]: Math.max(0, (prev[id] || 0) + delta),
    }));
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userQuery.trim() || chatLoading) return;
    const msg = userQuery.trim();
    setUserQuery("");
    setChatMessages((prev) => [...prev, { sender: "user", text: msg }]);
    setChatLoading(true);

    try {
      const res = await DeliveryPlatformManager.chatWithPublicMenuAgent(
        slug,
        msg,
        customerDistance,
        menu?.items.filter((i) => quantities[i.id] > 0).map((i) => ({ item_id: i.id, quantity: quantities[i.id] })) || [],
        chatMessages.map((m) => ({ role: m.sender === "agent" ? ("assistant" as const) : ("user" as const), content: m.text })),
        currentOrder?.id
      );
      setChatMessages((prev) => [
        ...prev,
        { sender: "agent", text: res.answer, poweredByAi: res.powered_by_ai },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        { sender: "agent", text: "Estou processando com o motor de IA local. Posso tirar qualquer dúvida sobre o cardápio e os ingredientes!" },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalItemsCount === 0) return;
    setSending(true);
    setOrderError(null);
    setOrderSuccess(null);

    try {
      const regularPayload = Object.entries(quantities)
        .filter(([, q]) => q > 0)
        .map(([id, q]) => ({ id, quantity: q }));

      const customPayload = customCart.map((c) => ({
        id: c.baseItem.id,
        quantity: c.quantity,
      }));

      const res = await DeliveryPlatformManager.submitPublicMenuOrder(slug, {
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        notes: `${notes.trim()}${wonPrize ? ` [PRÊMIO DA ROLETA: ${wonPrize.label}]` : ""}`,
        distance_km: customerDistance,
        delivery_provider: selectedDeliveryProvider || "propria",
        items: [...regularPayload, ...customPayload],
      });

      setCurrentOrder({ id: res.order_id, status: res.status });
      setOrderSuccess(`Pedido recebido com sucesso! Nº #${res.order_id}`);
      setQuantities({});
      setCustomCart([]);
      setTimeout(() => {
        setCheckoutOpen(false);
        setOrderSuccess(null);
      }, 4000);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Erro ao enviar pedido.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#F5F5F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/20 border-t-amber-400" />
          <p className="text-sm font-bold text-[#1D1D1F]">Carregando cardápio…</p>
        </div>
      </main>
    );
  }

  if (!menu) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-center text-slate-700">
        {loadError || "Cardápio não encontrado ou inativo no momento."}
      </main>
    );
  }

  const groups = menu.items.reduce((map, item) => {
    map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return map;
  }, new Map<string, DeliveryCatalogItem[]>());

  return (
    <main className="min-h-screen bg-[#F5F5F7] pb-36 font-sans text-slate-800">
      {/* ── BARRA SUPERIOR INFORMATIVA & BENEFÍCIOS ── */}
      <div className="bg-slate-900 px-4 py-2.5 text-white shadow-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-300 border border-emerald-500/30">
              ● Atendimento Aberto
            </span>
            <span className="text-slate-300">Entrega rápida ou retirada no balcão</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-slate-300">
              {wonPrize ? `🎉 Cupom Ativo: ${wonPrize.label}` : "Faça seu pedido online com confirmação imediata"}
            </span>

            {!hasSpun ? (
              <button
                type="button"
                onClick={() => setShowSpinWheel(true)}
                className="rounded-full bg-indigo-600 px-3 py-1 font-bold text-white shadow-xs hover:bg-indigo-500 active:scale-95 transition"
              >
                🎁 Cupom Promocional
              </button>
            ) : (
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-300 border border-emerald-500/40">
                ✓ Cupom Aplicado
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── CABEÇALHO DO RESTAURANTE ── */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            {menu.logo_url ? (
              <img src={menu.logo_url} alt="" className="h-12 w-12 rounded-2xl border object-cover shadow-sm" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-xl text-white font-black shadow-md">
                🍽️
              </div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-lg sm:text-xl font-black text-slate-900">{menu.title}</h1>
              <p className="truncate text-xs text-slate-500">{menu.description || "Cardápio online com ingredientes selecionados e entrega ágil"}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChatOpen(!chatOpen)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
            >
              💬 Atendente IA
            </button>
          </div>
        </div>
      </header>

      {/* ── CATÁLOGO DE PRODUTOS ── */}
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {/* Banner de Destaque */}
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-indigo-600 to-purple-600 p-6 text-white shadow-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                Personalize seu Pedido
              </span>
              <h2 className="mt-2 text-xl sm:text-2xl font-black">Monte o Prato Perfeito do Seu Jeito</h2>
              <p className="mt-1 text-xs sm:text-sm text-indigo-100 max-w-xl">
                Adicione ou retire ingredientes. Cada alteração recalcula o preço instantaneamente!
              </p>
            </div>

            <div className="shrink-0 flex items-center gap-3">
              <div className="rounded-2xl bg-white/10 p-3 text-center border border-white/20">
                <span className="block text-[10px] uppercase font-bold text-indigo-200">Seu Pedido</span>
                <span className="text-xl font-black">{totalItemsCount} itens</span>
              </div>
              <div className="rounded-2xl bg-white/10 p-3 text-center border border-white/20">
                <span className="block text-[10px] uppercase font-bold text-indigo-200">Total</span>
                <span className="text-xl font-black">{money(productsSubtotal)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Categorias & Produtos */}
        <div className="space-y-8">
          {Array.from(groups.entries()).map(([category, items]) => (
            <section key={category}>
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2 mb-4">
                <span className="h-4 w-1.5 rounded-full bg-indigo-600" />
                <h3 className="font-black text-base text-slate-900 uppercase tracking-wider">{category}</h3>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {items.map((item) => {
                  const regularQty = quantities[item.id] || 0;
                  return (
                    <article
                      key={item.id}
                      className="group flex flex-col justify-between rounded-3xl border-2 border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-400 hover:shadow-md transition"
                    >
                      <div>
                        {item.image_url && (
                          <div className="mb-3 h-40 overflow-hidden rounded-2xl bg-slate-100">
                            <img src={item.image_url} alt="" className="h-full w-full object-cover group-hover:scale-105 transition" />
                          </div>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-extrabold text-base text-slate-900">{item.name}</h4>
                          <span className="text-base font-black text-indigo-600 shrink-0">
                            {money(item.price)}
                          </span>
                        </div>
                        {item.description && (
                          <p className="mt-1 text-xs text-slate-500 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Controles de Compra & Customizador */}
                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 gap-2">
                        <button
                          type="button"
                          onClick={() => openCustomizer(item)}
                          className="flex-1 rounded-xl border border-indigo-200 bg-indigo-50/70 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 active:scale-95 transition"
                        >
                          🎨 Personalizar
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => changeRegularQty(item.id, -1)}
                            disabled={regularQty === 0}
                            className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                          >
                            −
                          </button>
                          <span className="min-w-[1.25rem] text-center text-xs font-black text-slate-800">
                            {regularQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeRegularQty(item.id, 1)}
                            className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white shadow-xs hover:bg-indigo-700 active:scale-95 transition"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── MODAL CUSTOMIZADOR DE PRATOS EM TEMPO REAL ── */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b pb-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">Monte do seu jeito</span>
                <h3 className="text-lg font-black text-slate-900">{customizingItem.name}</h3>
                <p className="text-xs text-slate-500">Selecione adicionais e remoções com recálculo em tempo real</p>
              </div>
              <button onClick={() => setCustomizingItem(null)} className="text-slate-400 hover:text-slate-600 font-bold text-lg">✕</button>
            </div>

            {/* Adicionais com Preço e XP baseados nos produtos cadastrados na loja */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Turbine com Adicionais do Cardápio:
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {dynamicAddons.length} opcionais disponíveis
                </span>
              </div>

              {dynamicAddons.length > 0 ? (
                <div className="mt-2 space-y-2">
                  {dynamicAddons.map((addon) => {
                    const isChecked = activeAddons.some((a) => a.id === addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        onClick={() => toggleAddon(addon)}
                        className={`flex w-full items-center justify-between rounded-2xl border p-3 text-xs transition ${
                          isChecked
                            ? "border-indigo-600 bg-indigo-50/80 font-bold text-indigo-950 shadow-xs"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-lg text-xs font-black ${
                              isChecked ? "bg-indigo-600 text-white" : "border border-slate-300"
                            }`}
                          >
                            {isChecked ? "✓" : "+"}
                          </span>
                          <span>{addon.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-indigo-600">+{money(addon.price)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
                  💡 Cadastre itens adicionais ou acompanhamentos no catálogo da loja para liberar opções de turbinar este prato.
                </div>
              )}
            </div>

            {/* O que remover sem custo (baseado nos ingredientes descritos no produto) */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Deseja Retirar Algum Ingrediente? (Sem custo):
                </span>
                <span className="text-[10px] text-slate-400">Personalização em tempo real</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {dynamicRemovals.map((item) => {
                  const isRemoved = activeRemovals.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleRemoval(item)}
                      className={`rounded-xl border p-2.5 text-xs text-left transition ${
                        isRemoved
                          ? "border-red-400 bg-red-50 text-red-900 font-bold"
                          : "border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                      }`}
                    >
                      {isRemoved ? "✕ " : "– "}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantidade do Combo Customizado */}
            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
              <span className="text-xs font-bold text-slate-700">Quantidade deste combo:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomQty(Math.max(1, customQty - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-bold"
                >
                  −
                </button>
                <span className="w-6 text-center font-black text-sm">{customQty}</span>
                <button
                  type="button"
                  onClick={() => setCustomQty(customQty + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold"
                >
                  +
                </button>
              </div>
            </div>

            {/* Totalizador em Tempo Real no Rodapé do Modal */}
            <div className="mt-6 rounded-2xl bg-slate-900 p-4 text-white flex items-center justify-between">
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">Preço Calculado em Tempo Real</span>
                <span className="text-xl font-black text-emerald-400">{money(currentCustomTotalPrice)}</span>
              </div>

              <button
                type="button"
                onClick={addCustomItemToCart}
                className="rounded-xl bg-emerald-500 px-5 py-3 text-xs sm:text-sm font-black text-slate-950 shadow-md hover:bg-emerald-400 active:scale-95 transition"
              >
                Adicionar ao Pedido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL CUPOM PROMOCIONAL ── */}
      {showSpinWheel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 text-center shadow-2xl">
            <h3 className="text-2xl font-black text-slate-900">🎁 Cupom Promocional da Loja</h3>
            <p className="mt-1 text-xs text-slate-500">Resgate um benefício exclusivo para aplicar no seu pedido!</p>

            <div className="my-6 flex justify-center">
              <div className="h-28 w-28 rounded-3xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-4xl shadow-md">
                {wonPrize ? wonPrize.icon : "🎟️"}
              </div>
            </div>

            {wonPrize ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 mb-4">
                <span className="text-xs font-bold text-emerald-700 uppercase">Cupom Ativo:</span>
                <p className="text-xl font-black text-emerald-950 mt-1">{wonPrize.label}</p>
                <p className="text-xs text-emerald-600 mt-0.5">O benefício foi aplicado automaticamente ao seu pedido!</p>
              </div>
            ) : null}

            <div className="flex gap-2 justify-center">
              {!wonPrize ? (
                <button
                  type="button"
                  onClick={spinTheWheel}
                  className="rounded-xl bg-indigo-600 px-6 py-3 font-black text-white shadow-md hover:bg-indigo-500 transition"
                >
                  Resgatar Cupom de Desconto
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSpinWheel(false)}
                  className="rounded-xl bg-slate-900 px-6 py-3 font-bold text-white hover:bg-slate-800"
                >
                  Aproveitar no Pedido
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── BARRA FIXA INFERIOR DO CARRINHO ── */}
      {totalItemsCount > 0 && !checkoutOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-black text-white">
                  {totalItemsCount} {totalItemsCount === 1 ? "item" : "itens"}
                </span>
                <span className="text-lg font-black text-slate-900">{money(finalTotal)}</span>
                {wonPrize && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {wonPrize.label}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-500 font-medium">Preço total atualizado com opções selecionadas</span>
            </div>

            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              className="rounded-2xl bg-emerald-500 px-6 py-3 text-sm font-black text-slate-950 shadow-lg hover:bg-emerald-400 active:scale-95 transition"
            >
              Ver Pedido e Confirmar →
            </button>
          </div>
        </div>
      )}

      {/* ── MODAL CHECKOUT & CONFIRMAÇÃO DO PEDIDO ── */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-xl font-black text-slate-900">Resumo do Pedido</h3>
                <span className="text-xs text-slate-500">Confira os itens e confirme o endereço de entrega</span>
              </div>
              <button onClick={() => setCheckoutOpen(false)} className="text-slate-400 hover:text-slate-600 font-bold text-lg">✕</button>
            </div>

            {orderSuccess ? (
              <div className="my-8 text-center space-y-3">
                <span className="text-5xl">🎉</span>
                <h4 className="text-xl font-black text-emerald-700">{orderSuccess}</h4>
                <p className="text-xs text-slate-500">A equipe da loja já está preparando seu pedido.</p>
              </div>
            ) : (
              <form onSubmit={submitOrder} className="mt-4 space-y-4">
                {/* Resumo dos Itens Customizados */}
                {customCart.length > 0 && (
                  <div className="rounded-2xl bg-indigo-50/60 p-3.5 border border-indigo-100 space-y-2">
                    <span className="text-[11px] font-black uppercase text-indigo-900">Itens Personalizados:</span>
                    {customCart.map((c, idx) => (
                      <div key={idx} className="text-xs text-slate-700 flex justify-between items-start">
                        <div>
                          <p className="font-bold">{c.quantity}x {c.baseItem.name}</p>
                          {c.addedIngredients.length > 0 && (
                            <p className="text-[11px] text-indigo-700">+ {c.addedIngredients.map((a) => a.name).join(", ")}</p>
                          )}
                          {c.removedIngredients.length > 0 && (
                            <p className="text-[11px] text-red-600">✕ {c.removedIngredients.join(", ")}</p>
                          )}
                        </div>
                        <span className="font-bold">{money(c.totalPrice)}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label>
                    <span className="block text-xs font-bold text-slate-700 mb-1">Seu Nome *</span>
                    <input
                      required
                      placeholder="Como deseja ser chamado(a)"
                      className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </label>
                  <label>
                    <span className="block text-xs font-bold text-slate-700 mb-1">Telefone / WhatsApp *</span>
                    <input
                      required
                      placeholder="(11) 98888-7777"
                      className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Observações para a Cozinha / Entregador</label>
                  <textarea
                    rows={2}
                    placeholder="Ex: Tocar o interfone 22, molho à parte..."
                    className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                {/* Total */}
                <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-700">Total com Frete e Descontos:</span>
                  <span className="text-xl font-black text-slate-900">{money(finalTotal)}</span>
                </div>

                {orderError && <p className="text-xs text-red-600 font-bold">{orderError}</p>}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {sending ? "Enviando..." : "Finalizar Pedido Agora"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── GAVETA DO ATENDENTE IA ── */}
      {chatOpen && (
        <div className="fixed bottom-20 right-4 z-40 w-96 rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col h-[450px]">
          <div className="bg-slate-900 p-3 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-black text-xs">{agentName}</span>
            </div>
            <button onClick={() => setChatOpen(false)} className="text-slate-400 hover:text-white font-bold text-xs">✕</button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs bg-slate-50">
            <div className="rounded-xl bg-white p-3 shadow-xs border text-slate-700">
              Olá! Sou o atendente com IA da loja. Posso tirar qualquer dúvida sobre nossos pratos, ponto da carne, opções vegetarianas e ingredientes!
            </div>
            {chatMessages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl max-w-[85%] ${
                  m.sender === "user" ? "ml-auto bg-indigo-600 text-white" : "mr-auto bg-white border text-slate-800"
                }`}
              >
                {m.text}
              </div>
            ))}
            {chatLoading && <div className="text-[11px] text-slate-400">Digitando...</div>}
          </div>

          <form onSubmit={handleSendMessage} className="p-2 border-t flex gap-1 bg-white">
            <input
              type="text"
              placeholder="Pergunte sobre os pratos..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
            />
            <button type="submit" className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">
              Enviar
            </button>
          </form>
        </div>
      )}
    </main>
  );
};
