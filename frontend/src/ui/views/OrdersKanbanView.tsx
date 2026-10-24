import React, { useEffect, useState } from "react";
import {
  DeliveryOrder,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";

const COLUMNS: Array<{ key: DeliveryOrder["status"]; label: string; color: string; border: string }> = [
  { key: "RECEIVED", label: "Recebido", color: "bg-blue-50 text-blue-800", border: "border-blue-200" },
  { key: "CONFIRMED", label: "Confirmado", color: "bg-indigo-50 text-indigo-800", border: "border-indigo-200" },
  { key: "PREPARING", label: "Em Preparo", color: "bg-amber-50 text-amber-800", border: "border-amber-200" },
  { key: "READY", label: "Pronto p/ Entrega", color: "bg-purple-50 text-purple-800", border: "border-purple-200" },
  { key: "DISPATCHED", label: "Saiu para Entrega", color: "bg-teal-50 text-teal-800", border: "border-teal-200" },
  { key: "DELIVERED", label: "Entregue", color: "bg-emerald-50 text-emerald-800", border: "border-emerald-200" },
  { key: "CANCELLED", label: "Cancelado", color: "bg-red-50 text-red-800", border: "border-red-200" },
];

export const OrdersKanbanView: React.FC = () => {
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [minimizedCards, setMinimizedCards] = useState<Record<string, boolean>>({});
  const [collapsedColumns, setCollapsedColumns] = useState<Record<string, boolean>>({});

  const loadOrders = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await DeliveryPlatformManager.listOrders();
      setOrders(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar pedidos.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
    const interval = setInterval(() => void loadOrders(), 15000);
    return () => clearInterval(interval);
  }, []);

  const advanceOrderStatus = async (order: DeliveryOrder, nextStatus: DeliveryOrder["status"]) => {
    try {
      const updated: DeliveryOrder = { ...order, status: nextStatus };
      await DeliveryPlatformManager.storeOrder(updated);
      setOrders((prev) => prev.map((o) => (o.order_id === order.order_id ? updated : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar status do pedido.");
    }
  };

  const toggleMinimize = (orderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setMinimizedCards((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const toggleColumnCollapse = (columnKey: string) => {
    setCollapsedColumns((prev) => ({ ...prev, [columnKey]: !prev[columnKey] }));
  };

  // Drag and Drop handlers nativos para mover pedidos livremente entre colunas
  const handleDragStart = (e: React.DragEvent, order: DeliveryOrder) => {
    e.dataTransfer.setData("application/json", JSON.stringify(order));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e: React.DragEvent, targetStatus: DeliveryOrder["status"]) => {
    e.preventDefault();
    try {
      const raw = e.dataTransfer.getData("application/json");
      if (!raw) return;
      const order = JSON.parse(raw) as DeliveryOrder;
      if (order.status !== targetStatus) {
        await advanceOrderStatus(order, targetStatus);
      }
    } catch (err) {
      console.error("Drop failed:", err);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 bg-white p-6 rounded-2xl shadow-sm">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-200">
            Painel Operacional Interativo
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Gestão de Pedidos ao Vivo</h1>
          <p className="mt-1 text-sm text-slate-500">
            Arraste os cards para trocar de status, minimize pedidos ou recolha colunas para otimizar sua visualização.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadOrders()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {loading ? "Atualizando..." : "Atualizar"}
          </button>
        </div>
      </header>

      {error && <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 overflow-x-auto pb-4 items-start">
        {COLUMNS.map((col) => {
          const colOrders = orders.filter((o) => o.status === col.key);
          const isCollapsed = collapsedColumns[col.key];

          return (
            <div
              key={col.key}
              onDragOver={handleDragOver}
              onDrop={(e) => void handleDrop(e, col.key)}
              className={`flex flex-col rounded-2xl border-2 transition-all bg-white shadow-sm overflow-hidden ${
                col.border
              } ${isCollapsed ? "w-16 min-w-[64px]" : "min-w-[220px]"}`}
            >
              {/* Header da Coluna com Controle de Minimizar Coluna */}
              <div
                onClick={() => toggleColumnCollapse(col.key)}
                className={`p-3 border-b font-bold text-xs flex items-center justify-between cursor-pointer select-none ${col.color}`}
              >
                {!isCollapsed ? (
                  <>
                    <span className="truncate">{col.label}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-white text-slate-800 flex items-center justify-center font-bold text-[10px] shadow-sm">
                        {colOrders.length}
                      </span>
                      <button className="text-slate-500 hover:text-slate-800 font-bold px-1" title="Recolher coluna">
                        ❮
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center w-full py-2 space-y-2">
                    <span className="text-[10px] uppercase font-bold tracking-widest [writing-mode:vertical-rl]">
                      {col.label}
                    </span>
                    <span className="w-5 h-5 rounded-full bg-white text-slate-800 flex items-center justify-center font-bold text-[10px] shadow-sm">
                      {colOrders.length}
                    </span>
                  </div>
                )}
              </div>

              {!isCollapsed && (
                <div className="p-3 space-y-3 flex-1 overflow-y-auto max-h-[72vh] bg-slate-50/50 min-h-[140px]">
                  {colOrders.map((order) => {
                    const isMin = minimizedCards[order.order_id];

                    return (
                      <div
                        key={order.order_id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, order)}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-sm space-y-2 text-xs cursor-grab active:cursor-grabbing hover:border-indigo-400 hover:shadow-md transition"
                      >
                        {/* Topo do Card com Botão de Minimizar */}
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-indigo-700 uppercase text-[10px] bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                            {order.platform}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-slate-900">R$ {order.total_amount.toFixed(2)}</span>
                            <button
                              onClick={(e) => toggleMinimize(order.order_id, e)}
                              className="text-slate-400 hover:text-slate-700 font-bold px-1 text-sm"
                              title={isMin ? "Expandir card" : "Minimizar card"}
                            >
                              {isMin ? "＋" : "—"}
                            </button>
                          </div>
                        </div>

                        {/* Conteúdo Expansível do Pedido */}
                        {!isMin && (
                          <>
                            <div>
                              <h4 className="font-bold text-slate-900">{order.customer_name}</h4>
                              <p className="text-[11px] text-slate-500">{order.customer_phone}</p>
                            </div>

                            {order.items && order.items.length > 0 && (
                              <div className="py-1 border-t border-slate-100 space-y-1 text-slate-600">
                                {order.items.map((it, idx) => (
                                  <div key={idx} className="flex justify-between text-[11px]">
                                    <span>{it.quantity}x {it.name}</span>
                                    <span>R$ {(it.price * it.quantity).toFixed(2)}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {order.notes && (
                              <div className="p-2 rounded-lg bg-amber-50 text-[10px] text-amber-900 border border-amber-200">
                                {order.notes}
                              </div>
                            )}

                            {/* Seletor rápido de Mudança de Status */}
                            <div className="pt-2 border-t border-slate-100">
                              <label className="block text-[10px] font-bold text-slate-400 mb-1">Mover pedido para:</label>
                              <select
                                value={order.status}
                                onChange={(e) => void advanceOrderStatus(order, e.target.value as DeliveryOrder["status"])}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 font-semibold"
                              >
                                {COLUMNS.map((c) => (
                                  <option key={c.key} value={c.key}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        )}

                        {isMin && (
                          <div className="text-[11px] text-slate-600 font-medium truncate">
                            {order.customer_name} • {order.items?.length || 0} item(ns)
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {colOrders.length === 0 && (
                    <div className="h-28 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl text-slate-400 text-xs">
                      Arraste pedidos aqui
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
