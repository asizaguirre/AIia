import React, { useCallback, useEffect, useRef, useState } from "react";
import { DeliveryOrder, DeliveryPlatformManager } from "../../modules/delivery/DeliveryPlatformManager";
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

const PLATFORM_COLORS: Record<string, string> = {
  IFOOD:     "bg-red-100 text-red-700",
  RAPPI:     "bg-orange-100 text-orange-700",
  UBER_EATS: "bg-emerald-100 text-emerald-700",
  "99FOOD":  "bg-yellow-100 text-yellow-800",
  KEETA:     "bg-purple-100 text-purple-700",
  ALEXGRID:  "bg-indigo-100 text-indigo-700",
};

function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 60000);
  if (diff < 1) return "agora";
  if (diff < 60) return `${diff}min`;
  return `${Math.floor(diff / 60)}h${diff % 60 > 0 ? `${diff % 60}m` : ""}`;
}

// ── Componente do card de pedido ──────────────────────────────────────────────
const OrderCard: React.FC<{
  order: DeliveryOrder;
  onAdvance: (order: DeliveryOrder, status: DeliveryOrder["status"]) => void;
  onDragStart: (e: React.DragEvent, order: DeliveryOrder) => void;
}> = ({ order, onAdvance, onDragStart }) => {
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
          <span className={`flex-shrink-0 rounded-lg px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${PLATFORM_COLORS[order.platform] ?? "bg-slate-100 text-slate-700"}`}>
            {order.platform.replace("_", " ")}
          </span>
          <span className="text-[11px] text-slate-400">{timeAgo(order.created_at)}</span>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-sm font-extrabold text-slate-900">
            R$ {order.total_amount.toFixed(2)}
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

          {order.notes && (
            <div className="rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 border border-amber-100">
              📝 {order.notes}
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
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const list = isDemoMode()
        ? MOCK_ORDERS
        : await DeliveryPlatformManager.listOrders();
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

  const advanceStatus = async (order: DeliveryOrder, newStatus: DeliveryOrder["status"]) => {
    if (order.status === newStatus) return;
    const updated = { ...order, status: newStatus };
    setOrders((prev) => prev.map((o) => o.order_id === order.order_id ? updated : o));
    if (!isDemoMode()) {
      try {
        await DeliveryPlatformManager.storeOrder(updated);
      } catch {
        setOrders((prev) => prev.map((o) => o.order_id === order.order_id ? order : o));
      }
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
    } catch {}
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
              <h1 className="text-xl font-bold text-slate-900">Pedidos ao Vivo</h1>
              {activeCount > 0 && (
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
              Arraste cards entre colunas ou use o seletor de status. Atualização automática a cada 15s.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Filtro por plataforma */}
            {platforms.length > 1 && (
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
                        ? `${PLATFORM_COLORS[p] ?? "bg-indigo-600 text-white"} ring-1 ring-current/30`
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {p.replace("_", " ")}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => { setLoading(true); void loadOrders(); }}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? "…" : "↺ Atualizar"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-4 rounded-2xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* ── Kanban ── */}
      <div className="flex-1 overflow-x-auto p-4 sm:px-6">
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
                        onDragStart={handleDragStart}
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
      </div>
    </section>
  );
};
