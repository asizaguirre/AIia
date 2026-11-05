import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  DeliveryHistoryFilters,
  DeliveryHistorySummary,
  DeliveryOrder,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";
import { MOCK_ORDERS, isDemoMode } from "../../modules/delivery/DeliveryMockService";

// ── Configuração das colunas ──────────────────────────────────────────────────
const COLUMNS: Array<{
  key: DeliveryOrder["status"];
  label: string;
  emoji: string;
  bg: string;
  text: string;
  ring: string;
}> = [
  { key: "RECEIVED",   label: "Recebido",        emoji: "📥", bg: "bg-blue-50",    text: "text-blue-800",   ring: "ring-blue-200" },
  { key: "CONFIRMED",  label: "Confirmado",       emoji: "✅", bg: "bg-indigo-50",  text: "text-indigo-800", ring: "ring-indigo-200" },
  { key: "PREPARING",  label: "Preparando",       emoji: "👨‍🍳", bg: "bg-amber-50",   text: "text-amber-800",  ring: "ring-amber-200" },
  { key: "READY",      label: "Pronto",           emoji: "🔔", bg: "bg-purple-50",  text: "text-purple-800", ring: "ring-purple-200" },
  { key: "DISPATCHED", label: "A caminho",        emoji: "🛵", bg: "bg-teal-50",    text: "text-teal-800",   ring: "ring-teal-200" },
  { key: "DELIVERED",  label: "Entregue",         emoji: "🏠", bg: "bg-emerald-50", text: "text-emerald-800",ring: "ring-emerald-200" },
  { key: "CANCELLED",  label: "Cancelado",        emoji: "❌", bg: "bg-red-50",     text: "text-red-800",    ring: "ring-red-200" },
];

function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 60000);
  if (diff < 1) return "agora";
  if (diff < 60) return `${diff}min`;
  return `${Math.floor(diff / 60)}h${diff % 60 > 0 ? `${diff % 60}m` : ""}`;
}

function formatTime(timestamp?: number | null): string {
  return timestamp ? new Date(timestamp).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }) : "Não informado";
}

function localDayRange(date: Date): { from: string; to: string } {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

function historyPeriodRange(period: string, customFrom: string, customTo: string): { from?: string; to?: string } {
  if (period === "all") return {};
  const now = new Date();
  if (period === "custom") {
    const end = customTo ? new Date(`${customTo}T00:00:00`) : undefined;
    end?.setDate(end.getDate() + 1);
    return {
      from: customFrom ? new Date(`${customFrom}T00:00:00`).toISOString() : undefined,
      to: end?.toISOString(),
    };
  }
  const days = period === "yesterday" ? 1 : period === "7d" ? 6 : period === "30d" ? 29 : 0;
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - days);
  const range = localDayRange(startDate);
  return period === "today" || period === "yesterday"
    ? range
    : { from: range.from, to: localDayRange(new Date(now.getTime() + 86400000)).to };
}

function filterHistoryOrders(orders: DeliveryOrder[], filters: DeliveryHistoryFilters): DeliveryOrder[] {
  const from = filters.from ? Date.parse(filters.from) : Number.NEGATIVE_INFINITY;
  const to = filters.to ? Date.parse(filters.to) : Number.POSITIVE_INFINITY;
  return orders.filter((order) => order.created_at >= from
    && order.created_at < to
    && (!filters.platform || order.platform === filters.platform)
    && (!filters.status || order.status === filters.status)
    && (!filters.delivery_type || order.delivery_type === filters.delivery_type));
}

function summarizeOrders(orders: DeliveryOrder[]): DeliveryHistorySummary {
  const byPlatform = new Map<string, DeliveryOrder[]>();
  const byMode = new Map<string, DeliveryOrder[]>();
  for (const order of orders) {
    byPlatform.set(order.platform, [...(byPlatform.get(order.platform) ?? []), order]);
    const mode = order.delivery_type || "indefinido";
    byMode.set(mode, [...(byMode.get(mode) ?? []), order]);
  }
  return {
    total_orders: orders.length,
    platforms: [...byPlatform.entries()].map(([platform, records]) => ({
      platform,
      order_count: records.length,
      cancelled_count: records.filter((order) => order.status === "CANCELLED").length,
      average_ticket: records.some((order) => order.total_amount !== null)
        ? records.reduce((sum, order) => sum + (order.total_amount ?? 0), 0)
          / records.filter((order) => order.total_amount !== null).length
        : null,
      delivery_fee_total: records.some((order) => order.delivery_fee != null)
        ? records.reduce((sum, order) => sum + (order.delivery_fee ?? 0), 0)
        : null,
    })).sort((a, b) => b.order_count - a.order_count),
    delivery_modes: [...byMode.entries()].map(([delivery_type, records]) => ({
      delivery_type,
      order_count: records.length,
      delivery_fee_total: records.some((order) => order.delivery_fee != null)
        ? records.reduce((sum, order) => sum + (order.delivery_fee ?? 0), 0)
        : null,
    })),
  };
}

// ── Componente do card de pedido ──────────────────────────────────────────────
const OrderCard: React.FC<{
  order: DeliveryOrder;
  onAdvance: (order: DeliveryOrder, status: DeliveryOrder["status"]) => void;
  onArchive: (order: DeliveryOrder) => void;
  onDragStart: (e: React.DragEvent, order: DeliveryOrder) => void;
  onEdit?: (order: DeliveryOrder) => void;
}> = ({ order, onAdvance, onArchive, onDragStart, onEdit }) => {
  const [expanded, setExpanded] = useState(true);

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, order)}
      className="group rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md hover:border-slate-300 cursor-grab active:cursor-grabbing active:shadow-lg active:scale-[0.98] active:rotate-1"
    >
      {/* Cabeçalho do card */}
      <div className="flex items-start justify-between gap-2 p-3.5 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex-shrink-0 rounded-lg bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-slate-700">
            {order.platform.replace("_", " ")}
          </span>
          <span className="text-[11px] text-slate-400">{timeAgo(order.created_at)}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-sm font-extrabold text-slate-900">
            {order.total_amount == null ? "Valor não informado" : `R$ ${order.total_amount.toFixed(2)}`}
          </span>
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-300 hover:text-slate-600 transition"
          >
            {expanded ? "▴" : "▾"}
          </button>
        </div>
      </div>

      {/* Corpo do card */}
      {expanded && (
        <div className="px-3.5 pb-3.5 space-y-2.5">
          <div>
            <p className="text-xs font-bold text-slate-900">{order.customer_name}</p>
            {order.customer_phone && (
              <p className="text-[11px] text-slate-400">{order.customer_phone}</p>
            )}
          </div>

          {order.items?.length > 0 && (
            <div className="space-y-1 border-t border-slate-100 pt-2">
              {order.items.slice(0, 3).map((it, i) => (
                <div key={i} className="flex justify-between text-[11px] text-slate-600">
                  <span className="truncate">{it.quantity}× {it.name}</span>
                  <span className="flex-shrink-0 font-medium">R$ {(it.price * it.quantity).toFixed(2)}</span>
                </div>
              ))}
              {order.items.length > 3 && (
                <p className="text-[10px] text-slate-400">+{order.items.length - 3} item(ns)</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-[11px]">
            <p><span className="text-slate-500">Frete:</span> <strong>{order.delivery_fee == null ? "Não informado" : `R$ ${order.delivery_fee.toFixed(2)}`}</strong></p>
            <p><span className="text-slate-500">Entrega:</span> <strong>{order.delivery_type === "propria" ? "Própria" : order.delivery_type === "plataforma" ? "Plataforma" : "Não informado"}</strong></p>
            <p><span className="text-slate-500">Preparo:</span> <strong>{order.prep_time_minutes == null ? "Não informado" : `${order.prep_time_minutes} min`}</strong></p>
            <p><span className="text-slate-500">Entregador:</span> <strong>{order.courier_name || "Não informado"}</strong></p>
          </div>

          <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            <p>Criado: {formatTime(order.created_at)} · Confirmado: {formatTime(order.confirmed_at)}</p>
            <p>Previsão: {formatTime(order.estimated_delivery_at)} · Entregue: {formatTime(order.delivered_at)}</p>
            {order.status === "DELIVERED" && order.delivered_at && (
              <p>Tempo total: {Math.max(0, Math.round((order.delivered_at - order.created_at) / 60000))} min</p>
            )}
          </div>

          {(order.notes || order.store_notes) && (
            <div className="space-y-1">
              {order.notes && <p className="rounded-xl border border-amber-100 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">Cliente: {order.notes}</p>}
              {order.store_notes && <p className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">Loja: {order.store_notes}</p>}
            </div>
          )}

          {/* Seletor de status */}
          <select
            value={order.status}
            onChange={(e) => onAdvance(order, e.target.value as DeliveryOrder["status"])}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 focus:border-indigo-400 focus:outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            {COLUMNS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.emoji} {c.label}
              </option>
            ))}
          </select>
          {["DELIVERED", "CANCELLED"].includes(order.status) && !order.archived_at && (
            <button
              type="button"
              onClick={() => onArchive(order)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
            >
              Arquivar pedido
            </button>
          )}
          <button type="button" onClick={() => onEdit?.(order)} className="w-full rounded-xl border border-[#0071E3]/30 bg-[#F5F5F7] px-2.5 py-1.5 text-[11px] font-semibold text-[#0071E3] hover:bg-[#E5E5EA] transition">
            🔍 Ver / Editar Pedido
          </button>
        </div>
      )}

      {/* Versão compacta */}
      {!expanded && (
        <div className="px-3.5 pb-3 flex items-center justify-between text-[11px] text-slate-500">
          <span className="truncate font-medium">{order.customer_name}</span>
          <span>{order.items?.length ?? 0} item(ns)</span>
        </div>
      )}
    </div>
  );
};

// ── Componente principal ──────────────────────────────────────────────────────
export const OrdersKanbanView: React.FC = () => {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<string | null>(null);
  const [collapsedCols, setCollapsedCols] = useState<Set<string>>(new Set());
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [section, setSection] = useState<"live" | "history">("live");
  const [historyPeriod, setHistoryPeriod] = useState("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [historyPlatform, setHistoryPlatform] = useState("");
  const [historyStatus, setHistoryStatus] = useState("");
  const [historyDeliveryType, setHistoryDeliveryType] = useState("");
  const [historyPage, setHistoryPage] = useState(0);
  const [historyOrders, setHistoryOrders] = useState<DeliveryOrder[]>([]);
  const [historySummary, setHistorySummary] = useState<DeliveryHistorySummary | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [editingOrder, setEditingOrder] = useState<DeliveryOrder | null>(null);
  const [orderModalTab, setOrderModalTab] = useState<"view" | "edit">("view");
  const [newItemName, setNewItemName] = useState("");
  const [newItemPrice, setNewItemPrice] = useState("");
  const [newItemQty, setNewItemQty] = useState(1);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const { from, to } = localDayRange(new Date());
      const list = isDemoMode()
        ? MOCK_ORDERS.filter((order) => order.created_at >= Date.parse(from) && order.created_at < Date.parse(to))
        : await DeliveryPlatformManager.listOrders({ from, to, archived: false, page: 0, size: 500 });
      setOrders(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
    intervalRef.current = setInterval(() => void loadOrders(), 15000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [loadOrders]);

  useEffect(() => {
    if (section !== "history") return;
    let cancelled = false;
    const range = historyPeriodRange(historyPeriod, customFrom, customTo);
    const filters = {
      ...range,
      platform: historyPlatform || undefined,
      status: historyStatus || undefined,
      delivery_type: historyDeliveryType || undefined,
    };
    const pageSize = 50;
    setLoading(true);
    const ordersPromise = isDemoMode()
      ? Promise.resolve(filterHistoryOrders(MOCK_ORDERS, filters)
          .slice(historyPage * pageSize, (historyPage + 1) * pageSize + 1))
      : DeliveryPlatformManager.listOrders({ ...filters, page: historyPage, size: pageSize + 1 });
    const summaryPromise = isDemoMode()
      ? Promise.resolve(summarizeOrders(filterHistoryOrders(MOCK_ORDERS, filters)))
      : DeliveryPlatformManager.getOrderHistorySummary(filters);
    Promise.all([ordersPromise, summaryPromise])
      .then(([records, summary]) => {
        if (cancelled) return;
        setHistoryOrders(records.slice(0, pageSize));
        setHistoryHasMore(records.length > pageSize);
        setHistorySummary(summary);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar o histórico.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [section, historyPeriod, customFrom, customTo, historyPlatform, historyStatus, historyDeliveryType, historyPage]);

  const advanceStatus = async (order: DeliveryOrder, newStatus: DeliveryOrder["status"]) => {
    if (order.status === newStatus) return;
    const updated: DeliveryOrder = {
      ...order,
      status: newStatus,
      ...(newStatus === "CONFIRMED" && !order.confirmed_at ? { confirmed_at: Date.now() } : {}),
      ...(newStatus === "DELIVERED" && !order.delivered_at ? { delivered_at: Date.now() } : {}),
    };
    setOrders((prev) => prev.map((o) => o.order_id === order.order_id ? updated : o));
    if (!isDemoMode()) {
      try {
        await DeliveryPlatformManager.storeOrder(updated);
      } catch (reason) {
        setOrders((prev) => prev.map((o) => o.order_id === order.order_id ? order : o));
        setError(reason instanceof Error ? reason.message : "Não foi possível atualizar o pedido.");
      }
    }
  };

  const archiveOrder = async (order: DeliveryOrder) => {
    if (!["DELIVERED", "CANCELLED"].includes(order.status) || order.archived_at) return;
    const archived: DeliveryOrder = { ...order, archived_at: Date.now() };
    if (!isDemoMode()) {
      try {
        await DeliveryPlatformManager.storeOrder(archived);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Não foi possível arquivar o pedido.");
        return;
      }
    }
    setOrders((previous) => previous.filter((item) =>
      item.order_id !== order.order_id || item.platform !== order.platform));
    setHistoryOrders((previous) => [
      archived,
      ...previous.filter((item) => item.order_id !== order.order_id || item.platform !== order.platform),
    ]);
  };

  const restoreOrder = async (order: DeliveryOrder) => {
    if (!order.archived_at) return;
    const restored: DeliveryOrder = { ...order, archived_at: null };
    if (!isDemoMode()) {
      try {
        await DeliveryPlatformManager.storeOrder(restored);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Não foi possível restaurar o pedido.");
        return;
      }
    }
    setHistoryOrders((previous) => previous.map((item) =>
      item.order_id === order.order_id && item.platform === order.platform ? restored : item));
    if (restored.created_at >= Date.parse(localDayRange(new Date()).from)
        && restored.created_at < Date.parse(localDayRange(new Date()).to)) {
      setOrders((previous) => [restored, ...previous]);
    }
  };

  const handleDragStart = (e: React.DragEvent, order: DeliveryOrder) => {
    e.dataTransfer.setData("application/json", JSON.stringify(order));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = async (e: React.DragEvent, targetStatus: DeliveryOrder["status"]) => {
    e.preventDefault();
    setDragOverCol(null);
    try {
      const order = JSON.parse(e.dataTransfer.getData("application/json")) as DeliveryOrder;
      await advanceStatus(order, targetStatus);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível mover o pedido.");
    }
  };

  const toggleCol = (key: string) => {
    setCollapsedCols((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const platforms = [...new Set(orders.map((o) => o.platform))].sort();
  const filtered = activeFilter ? orders.filter((o) => o.platform === activeFilter) : orders;
  const activeCount = orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status)).length;

  return (
    <section className="flex min-h-full flex-col">
      {/* ── Cabeçalho ── */}
      <div className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-slate-900">
                {section === "live" ? "Pedidos ao Vivo" : "Histórico de Vendas"}
              </h1>
              {section === "live" && activeCount > 0 && (
                <span className="flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-indigo-600 px-1.5 text-xs font-bold text-white">
                  {activeCount}
                </span>
              )}
              {isDemoMode() && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200">
                  🧪 Modo Demo
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {section === "live"
                ? "Pedidos de hoje. Atualização automática a cada 15 segundos."
                : "Consulte pedidos e indicadores de qualquer período disponível."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Filtro por plataforma */}
            {section === "live" && platforms.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setActiveFilter(null)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${!activeFilter ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                >
                  Todas
                </button>
                {platforms.map((p) => (
                  <button
                    key={p}
                    onClick={() => setActiveFilter(activeFilter === p ? null : p)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      activeFilter === p
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {p.replace("_", " ")}
                  </button>
                ))}
              </div>
            )}
            {section === "live" && <button
              onClick={() => { setLoading(true); void loadOrders(); }}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? "…" : "↺ Atualizar"}
            </button>}
          </div>
        </div>
      </div>

      <nav aria-label="Seções de pedidos" className="mx-4 mt-4 flex gap-2 sm:mx-6">
        <button
          type="button"
          onClick={() => setSection("live")}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${section === "live" ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
        >
          Pedidos ao Vivo
        </button>
        <button
          type="button"
          onClick={() => { setHistoryPage(0); setSection("history"); }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${section === "history" ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}
        >
          Histórico
        </button>
      </nav>

      {error && (
        <div className="mx-4 mt-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {section === "live" && <div className="flex-1 overflow-x-auto p-4 sm:px-6">
        <div className="flex min-w-max gap-3 items-start pb-4">
          {COLUMNS.map((col) => {
            const colOrders = filtered.filter((o) => o.status === col.key);
            const isCollapsed = collapsedCols.has(col.key);
            const isDragOver = dragOverCol === col.key;

            return (
              <div
                key={col.key}
                onDragOver={(e) => { e.preventDefault(); setDragOverCol(col.key); }}
                onDragLeave={() => setDragOverCol(null)}
                onDrop={(e) => void handleDrop(e, col.key)}
                className={`flex flex-col rounded-2xl border-2 bg-white shadow-sm transition-all ${
                  isDragOver ? "border-indigo-400 shadow-indigo-100" : "border-slate-100"
                } ${isCollapsed ? "w-14" : "w-60"}`}
              >
                {/* Cabeçalho da coluna */}
                <button
                  onClick={() => toggleCol(col.key)}
                  className={`flex items-center justify-between gap-2 rounded-t-xl p-3 ${col.bg} ${col.text}`}
                  style={{ writingMode: isCollapsed ? "vertical-rl" : undefined }}
                >
                  {isCollapsed ? (
                    <div className="flex flex-col items-center gap-2 py-1">
                      <span className="text-base">{col.emoji}</span>
                      <span className="text-[10px] font-bold rotate-180 whitespace-nowrap">{col.label}</span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-700 text-[10px] font-bold shadow-sm">
                        {colOrders.length}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span>{col.emoji}</span>
                        <span className="truncate text-xs font-bold">{col.label}</span>
                      </div>
                      <span className="flex-shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-white text-slate-800 text-[10px] font-bold shadow-sm">
                        {colOrders.length}
                      </span>
                    </>
                  )}
                </button>

                {/* Cards */}
                {!isCollapsed && (
                  <div className="flex flex-col gap-2.5 overflow-y-auto p-2.5" style={{ maxHeight: "calc(100vh - 230px)" }}>
                    {colOrders.map((order) => (
                      <OrderCard
                        key={order.order_id}
                        order={order}
                        onAdvance={advanceStatus}
                        onArchive={archiveOrder}
                        onDragStart={handleDragStart}
                        onEdit={setEditingOrder}
                      />
                    ))}
                    {colOrders.length === 0 && (
                      <div className={`flex h-20 items-center justify-center rounded-xl border-2 border-dashed text-xs text-slate-400 ${isDragOver ? "border-indigo-300 bg-indigo-50 text-indigo-500" : "border-slate-200"}`}>
                        {isDragOver ? "Soltar aqui" : "Vazio"}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>}
      {section === "history" && (
        <div className="space-y-5 p-4 sm:px-6">
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-xs font-semibold text-slate-600">Período
              <select value={historyPeriod} onChange={(event) => { setHistoryPage(0); setHistoryPeriod(event.target.value); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                <option value="all">Todo o histórico</option><option value="today">Hoje</option><option value="yesterday">Ontem</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option><option value="custom">Personalizado</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">Plataforma
              <select value={historyPlatform} onChange={(event) => { setHistoryPage(0); setHistoryPlatform(event.target.value); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Todas</option>{historySummary?.platforms.map((item) => <option key={item.platform} value={item.platform}>{item.platform.replace("_", " ")}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">Status
              <select value={historyStatus} onChange={(event) => { setHistoryPage(0); setHistoryStatus(event.target.value); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Todos</option>{COLUMNS.map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">Tipo de entrega
              <select value={historyDeliveryType} onChange={(event) => { setHistoryPage(0); setHistoryDeliveryType(event.target.value); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Todos</option><option value="propria">Própria</option><option value="plataforma">Plataforma</option>
              </select>
            </label>
            {historyPeriod === "custom" && <div className="flex gap-2">
              <label className="flex-1 text-xs font-semibold text-slate-600">De<input type="date" value={customFrom} onChange={(event) => { setHistoryPage(0); setCustomFrom(event.target.value); }} className="mt-1 w-full rounded-lg border px-2 py-2 text-sm" /></label>
              <label className="flex-1 text-xs font-semibold text-slate-600">Até<input type="date" value={customTo} onChange={(event) => { setHistoryPage(0); setCustomTo(event.target.value); }} className="mt-1 w-full rounded-lg border px-2 py-2 text-sm" /></label>
            </div>}
          </div>

          {historySummary && <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Total de pedidos</p><p className="mt-1 text-2xl font-bold">{historySummary.total_orders}</p></article>
              <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Parceiro mais acionado</p><p className="mt-1 text-lg font-bold">{historySummary.platforms[0]?.platform.replace("_", " ") || "Sem dados"}</p></article>
              <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Entrega própria</p><p className="mt-1 text-lg font-bold">{historySummary.delivery_modes.find((item) => item.delivery_type === "propria")?.order_count ?? 0} pedidos</p></article>
              <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Entrega pela plataforma</p><p className="mt-1 text-lg font-bold">{historySummary.delivery_modes.find((item) => item.delivery_type === "plataforma")?.order_count ?? 0} pedidos</p></article>
            </div>
            <section className="overflow-x-auto rounded-2xl border bg-white">
              <h2 className="border-b px-4 py-3 text-sm font-bold">Resumo por plataforma</h2>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Plataforma</th><th className="px-4 py-3">Pedidos</th><th className="px-4 py-3">Ticket médio</th><th className="px-4 py-3">Cancelamentos</th><th className="px-4 py-3">Frete total</th></tr></thead>
                <tbody className="divide-y">{historySummary.platforms.map((item) => <tr key={item.platform}>
                  <td className="px-4 py-3 font-semibold">{item.platform.replace("_", " ")}</td>
                  <td className="px-4 py-3">{item.order_count}</td>
                  <td className="px-4 py-3">{item.average_ticket == null ? "Não informado" : `R$ ${item.average_ticket.toFixed(2)}`}</td>
                  <td className="px-4 py-3">{item.cancelled_count} ({item.order_count ? ((item.cancelled_count / item.order_count) * 100).toFixed(1) : "0.0"}%)</td>
                  <td className="px-4 py-3">{item.delivery_fee_total == null ? "Não informado" : `R$ ${item.delivery_fee_total.toFixed(2)}`}</td>
                </tr>)}</tbody>
              </table>
            </section>
          </>}

          <section className="overflow-x-auto rounded-2xl border bg-white">
            <table className="w-full min-w-[1100px] text-left text-xs">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500"><tr><th className="px-3 py-3">Data/hora</th><th className="px-3 py-3">ID</th><th className="px-3 py-3">Cliente</th><th className="px-3 py-3">Itens / total</th><th className="px-3 py-3">Plataforma</th><th className="px-3 py-3">Frete</th><th className="px-3 py-3">Entrega</th><th className="px-3 py-3">Status final</th><th className="px-3 py-3">Tempo total</th><th className="px-3 py-3">Arquivo</th></tr></thead>
              <tbody className="divide-y">{historyOrders.map((order) => <tr key={`${order.platform}-${order.order_id}`}>
                <td className="px-3 py-3">{new Date(order.created_at).toLocaleString("pt-BR")}</td><td className="px-3 py-3 font-mono">{order.order_id}</td><td className="px-3 py-3">{order.customer_name}</td>
                <td className="px-3 py-3">{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}<br /><strong>{order.total_amount == null ? "Valor não informado" : `R$ ${order.total_amount.toFixed(2)}`}</strong></td>
                <td className="px-3 py-3">{order.platform.replace("_", " ")}</td><td className="px-3 py-3">{order.delivery_fee == null ? "Não informado" : `R$ ${order.delivery_fee.toFixed(2)}`}</td>
                <td className="px-3 py-3">{order.delivery_type || "Não informado"}</td><td className="px-3 py-3">{COLUMNS.find((column) => column.key === order.status)?.label || order.status}</td>
                <td className="px-3 py-3">{order.delivered_at ? `${Math.max(0, Math.round((order.delivered_at - order.created_at) / 60000))} min` : "Não informado"}</td>
                <td className="px-3 py-3">{order.archived_at ? <button type="button" onClick={() => void restoreOrder(order)} className="font-semibold text-indigo-600 hover:underline">Restaurar</button> : "Ativo"}</td>
              </tr>)}{historyOrders.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-slate-500">{loading ? "Carregando…" : "Nenhum pedido encontrado neste período."}</td></tr>}</tbody>
            </table>
          </section>
          <div className="flex items-center justify-between">
            <button type="button" disabled={historyPage === 0 || loading} onClick={() => setHistoryPage((page) => page - 1)} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Anterior</button>
            <span className="text-xs text-slate-500">Página {historyPage + 1}</span>
            <button type="button" disabled={!historyHasMore || loading} onClick={() => setHistoryPage((page) => page + 1)} className="rounded-lg border bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">Próxima</button>
          </div>
        </div>
      )}
      {/* ── MODAL DE DETALHES, VISUALIZAÇÃO E EDIÇÃO DE PEDIDO ── */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-xs font-black text-indigo-700">
                    {editingOrder.platform.replace("_", " ")}
                  </span>
                  <h3 className="text-lg font-black text-slate-900">
                    Pedido #{editingOrder.order_id}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Criado em: {formatTime(editingOrder.created_at)} · Status: <strong>{editingOrder.status}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="text-slate-400 hover:text-slate-700 font-bold text-xl px-2"
              >
                ✕
              </button>
            </div>

            {/* Abas: Visualizar vs Editar */}
            <div className="mt-4 flex gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => setOrderModalTab("view")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  orderModalTab === "view"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                🔍 Visualizar Pedido
              </button>
              <button
                type="button"
                onClick={() => setOrderModalTab("edit")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  orderModalTab === "edit"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                ✏️ Editar Dados & Status
              </button>
            </div>

            {/* Visualização de Dados do Cliente / Entrega */}
            {orderModalTab === "view" ? (
              <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-500 font-semibold block">Cliente</span>
                    <strong className="text-slate-900 text-sm">{editingOrder.customer_name}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold block">Telefone</span>
                    <strong className="text-slate-900">{editingOrder.customer_phone || "Não informado"}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/60">
                  <div>
                    <span className="text-slate-500 font-semibold block">Modalidade de Entrega</span>
                    <strong className="text-slate-900">
                      {editingOrder.delivery_type === "propria" ? "🛵 Entrega Própria" : "📦 Plataforma / Parceiro"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 font-semibold block">Taxa de Entrega / Frete</span>
                    <strong className="text-slate-900">
                      {editingOrder.delivery_fee != null ? `R$ ${editingOrder.delivery_fee.toFixed(2)}` : "Não cobrado"}
                    </strong>
                  </div>
                </div>

                {editingOrder.notes && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-amber-800 font-semibold block">Observação do Cliente:</span>
                    <p className="text-slate-700 bg-amber-50/80 p-2 rounded-xl mt-0.5 border border-amber-200">
                      {editingOrder.notes}
                    </p>
                  </div>
                )}

                {editingOrder.store_notes && (
                  <div className="pt-2 border-t border-slate-200/60">
                    <span className="text-slate-600 font-semibold block">Nota Interna da Loja:</span>
                    <p className="text-slate-800 bg-white p-2 rounded-xl mt-0.5 border border-slate-200">
                      {editingOrder.store_notes}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* Modo de Edição de Campos */
              <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nome do Cliente</label>
                    <input
                      type="text"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900 font-medium"
                      value={editingOrder.customer_name}
                      onChange={(e) => setEditingOrder({ ...editingOrder, customer_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Telefone / WhatsApp</label>
                    <input
                      type="text"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900 font-medium"
                      value={editingOrder.customer_phone || ""}
                      onChange={(e) => setEditingOrder({ ...editingOrder, customer_phone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Status do Pedido</label>
                    <select
                      value={editingOrder.status}
                      onChange={(e) => setEditingOrder({ ...editingOrder, status: e.target.value as DeliveryOrder["status"] })}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900 font-bold"
                    >
                      {COLUMNS.map((col) => (
                        <option key={col.key} value={col.key}>
                          {col.emoji} {col.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tipo de Entrega</label>
                    <select
                      value={editingOrder.delivery_type || "propria"}
                      onChange={(e) => setEditingOrder({ ...editingOrder, delivery_type: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900 font-medium"
                    >
                      <option value="propria">🛵 Entrega Própria</option>
                      <option value="plataforma">📦 Plataforma / Parceiro</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Observações do Cliente</label>
                  <input
                    type="text"
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    value={editingOrder.notes || ""}
                    onChange={(e) => setEditingOrder({ ...editingOrder, notes: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Notas Internas da Loja</label>
                  <textarea
                    rows={2}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    placeholder="Instruções para cozinha ou motoboy"
                    value={editingOrder.store_notes || ""}
                    onChange={(e) => setEditingOrder({ ...editingOrder, store_notes: e.target.value })}
                  />
                </div>
              </div>
            )}

            {/* Gestão de Itens do Pedido (Incluir, Editar e Remover) */}
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <h4 className="text-sm font-black text-slate-900">Itens do Pedido ({editingOrder.items.length})</h4>
                <span className="text-xs text-slate-500">Altere quantidades ou adicione novos itens</span>
              </div>

              {/* Formulário para Incluir Novo Item */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-3">
                <span className="block text-xs font-bold text-indigo-950 mb-2">+ Incluir Novo Item no Pedido</span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      placeholder="Nome do item (ex: Pizza Calabresa, Refri...)"
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      min={1}
                      placeholder="Qtd"
                      value={newItemQty}
                      onChange={(e) => setNewItemQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-center text-slate-900 font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="0.10"
                      min={0}
                      placeholder="Preço (R$)"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs text-center text-slate-900 font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!newItemName.trim()) return;
                        const price = parseFloat(newItemPrice.replace(",", ".")) || 0;
                        const qty = Math.max(1, newItemQty || 1);
                        const updatedItems = [
                          ...editingOrder.items,
                          { name: newItemName.trim(), quantity: qty, price },
                        ];
                        const newTotal = updatedItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
                        setEditingOrder({
                          ...editingOrder,
                          items: updatedItems,
                          total_amount: newTotal,
                        });
                        setNewItemName("");
                        setNewItemPrice("");
                        setNewItemQty(1);
                      }}
                      className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 transition"
                    >
                      + Incluir
                    </button>
                  </div>
                </div>
              </div>

              {/* Lista dos Itens Existentes com edição de Qtd e Remoção */}
              <div className="space-y-2">
                {editingOrder.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Controles de Quantidade */}
                      <div className="flex items-center gap-1 border border-slate-200 rounded-lg p-0.5 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => {
                            const newQty = Math.max(1, item.quantity - 1);
                            const updatedItems = editingOrder.items.map((it, i) =>
                              i === idx ? { ...it, quantity: newQty } : it
                            );
                            const newTotal = updatedItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
                            setEditingOrder({ ...editingOrder, items: updatedItems, total_amount: newTotal });
                          }}
                          className="h-6 w-6 rounded flex items-center justify-center font-bold text-slate-600 hover:bg-slate-200 text-xs"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-xs font-black text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const newQty = item.quantity + 1;
                            const updatedItems = editingOrder.items.map((it, i) =>
                              i === idx ? { ...it, quantity: newQty } : it
                            );
                            const newTotal = updatedItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
                            setEditingOrder({ ...editingOrder, items: updatedItems, total_amount: newTotal });
                          }}
                          className="h-6 w-6 rounded flex items-center justify-center font-bold text-slate-600 hover:bg-slate-200 text-xs"
                        >
                          +
                        </button>
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-slate-500">R$ {item.price.toFixed(2)} cada</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-black text-slate-900">
                        R$ {(item.price * item.quantity).toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const updatedItems = editingOrder.items.filter((_, i) => i !== idx);
                          const newTotal = updatedItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
                          setEditingOrder({
                            ...editingOrder,
                            items: updatedItems,
                            total_amount: updatedItems.length > 0 ? newTotal : 0,
                          });
                        }}
                        className="rounded-lg bg-red-50 p-1.5 text-red-600 hover:bg-red-100 transition text-xs font-bold"
                        title="Remover item do pedido"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}

                {editingOrder.items.length === 0 && (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-400">
                    Nenhum item cadastrado neste pedido. Use o formulário acima para incluir itens.
                  </p>
                )}
              </div>
            </div>

            {/* Totalizador */}
            <div className="mt-5 flex items-center justify-between rounded-2xl bg-slate-900 px-5 py-3.5 text-white shadow-md">
              <div>
                <span className="text-xs text-slate-400 font-medium block">Total Geral do Pedido</span>
                <span className="text-xl font-black text-emerald-400">
                  {editingOrder.total_amount != null ? `R$ ${editingOrder.total_amount.toFixed(2)}` : "R$ 0,00"}
                </span>
              </div>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-slate-300">
                {editingOrder.items.reduce((acc, it) => acc + it.quantity, 0)} itens
              </span>
            </div>

            {/* Ações */}
            <div className="mt-5 flex gap-2 justify-end border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  void advanceStatus(editingOrder, editingOrder.status);
                  setEditingOrder(null);
                }}
                className="rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 shadow-md transition active:scale-95"
              >
                ✓ Salvar Alterações do Pedido
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
