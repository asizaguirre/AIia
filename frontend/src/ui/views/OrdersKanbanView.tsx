import React, { useCallback, useEffect, useState } from "react";
import { DeliveryOrder, DeliveryPlatformManager } from "../../modules/delivery/DeliveryPlatformManager";

const COLUMNS: Array<{ key: DeliveryOrder["status"]; label: string; color: string }> = [
  { key: "RECEIVED", label: "Recebido", color: "border-rose-500/50 bg-rose-500/5" },
  { key: "CONFIRMED", label: "Confirmado", color: "border-amber-500/50 bg-amber-500/5" },
  { key: "PREPARING", label: "Em Preparo", color: "border-blue-500/50 bg-blue-500/5" },
  { key: "READY", label: "Pronto p/ Coleta", color: "border-indigo-500/50 bg-indigo-500/5" },
  { key: "DISPATCHED", label: "Despachado", color: "border-purple-500/50 bg-purple-500/5" },
  { key: "DELIVERED", label: "Entregue", color: "border-emerald-500/50 bg-emerald-500/5" },
  { key: "CANCELLED", label: "Cancelado", color: "border-slate-500/50 bg-slate-500/5" },
];

export const OrdersKanbanView: React.FC = () => {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingOrder, setSavingOrder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
    };
  }, []);

  const loadOrders = useCallback(async () => {
    setError(null);
    try {
      setOrders(await DeliveryPlatformManager.listOrders());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao carregar pedidos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const advanceStatus = async (order: DeliveryOrder) => {
    const sequence: DeliveryOrder["status"][] = [
      "RECEIVED",
      "CONFIRMED",
      "PREPARING",
      "READY",
      "DISPATCHED",
      "DELIVERED",
    ];
    const currentIndex = sequence.indexOf(order.status);
    if (currentIndex < sequence.length - 1) {
      const nextStatus = sequence[currentIndex + 1];
      setSavingOrder(order.order_id);
      setError(null);
      try {
        await DeliveryPlatformManager.storeOrder({ ...order, status: nextStatus });
        await loadOrders();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Falha ao atualizar o pedido.");
      } finally {
        setSavingOrder(null);
      }
    }
  };

  const getPlatformBadge = (platform: string) => {
    switch (platform.toUpperCase()) {
      case "IFOOD":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">iFood</span>;
      case "RAPPI":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500 text-white">Rappi</span>;
      case "99FOOD":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-400 text-slate-900">99Food</span>;
      case "UBER_EATS":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">Uber Eats</span>;
      case "KEETA":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-500 text-black">Keeta</span>;
      case "PUBLIC_MENU":
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600 text-white">Menu público</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-700 text-white">{platform}</span>;
    }
  };

  return (
    <div className="px-6 py-6 max-w-[1700px] mx-auto">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <span>📋</span> Pedidos do Negócio
          </h1>
          <p className="text-xs text-slate-400">
            Pedidos carregados e atualizados pela API autenticada do tenant.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <span className="text-slate-400">Pedidos:</span>
          <span className="font-bold text-white bg-slate-800 px-2.5 py-1 rounded-md border border-slate-700">
            {orders.length}
          </span>
          <button
            onClick={() => void loadOrders()}
            disabled={loading || !isOnline}
            className="ml-2 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50"
          >
            Atualizar
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
          Exibindo somente o último snapshot cifrado deste negócio. Atualizações e gravações exigem conexão.
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm">
          {error}
        </div>
      )}
      {loading && <p className="mb-4 text-sm text-slate-400">Carregando pedidos…</p>}

      {/* Kanban Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-start">
        {COLUMNS.map((col) => {
          const colOrders = orders.filter((o) => o.status === col.key);

          return (
            <div
              key={col.key}
              className={`rounded-2xl border p-3 flex flex-col min-h-[500px] ${col.color}`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
                <span className="text-xs font-bold text-slate-200 tracking-wide uppercase">
                  {col.label}
                </span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-400">
                  {colOrders.length}
                </span>
              </div>

              {/* Order Cards */}
              <div className="space-y-3 flex-1 overflow-y-auto">
                {colOrders.map((order) => (
                  <div
                    key={order.order_id}
                    className="p-3.5 bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl shadow-md space-y-2 text-xs transition"
                  >
                    <div className="flex items-center justify-between">
                      {getPlatformBadge(order.platform)}
                      <span className="font-mono text-[11px] font-bold text-slate-400">
                        {order.order_id}
                      </span>
                    </div>

                    <div className="font-semibold text-white truncate text-sm">
                      {order.customer_name}
                    </div>
                    {order.customer_phone && <div className="text-[11px] text-slate-400">Contato: {order.customer_phone}</div>}
                    {order.notes && <div className="rounded-lg bg-slate-950 p-2 text-[11px] text-slate-300">Observação: {order.notes}</div>}

                    {/* Items */}
                    <div className="bg-slate-950 p-2 rounded-lg space-y-1 text-[11px] text-slate-300">
                      {order.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{it.quantity}x {it.name}</span>
                          <span className="text-slate-400">R$ {(it.price * it.quantity).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>

                    {/* Total & Action */}
                    <div className="pt-1 flex items-center justify-between border-t border-slate-800/80">
                      <span className="font-bold text-emerald-400 text-sm">
                        R$ {order.total_amount.toFixed(2)}
                      </span>
                      {order.status !== "DELIVERED" && order.status !== "CANCELLED" && (
                        <button
                          onClick={() => advanceStatus(order)}
                          disabled={savingOrder !== null || !isOnline}
                          className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-[11px] font-medium transition"
                        >
                          {savingOrder === order.order_id ? "Salvando…" : "Avançar ➔"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {colOrders.length === 0 && (
                  <div className="text-center py-8 text-slate-600 text-[11px]">
                    Nenhum pedido nesta fase
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
