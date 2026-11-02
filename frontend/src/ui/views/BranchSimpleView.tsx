import React, { useState, useEffect } from "react";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";
import { PublicMenuView } from "./PublicMenuView";

interface BranchSimpleViewProps {
  onLogout?: () => void;
}

interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  items: Array<{ name: string; quantity: number; price: number }>;
  total: number;
  status: "PENDING" | "CONFIRMED" | "PREPARING" | "READY" | "DELIVERING" | "DELIVERED" | "CANCELLED";
  platform: string;
  createdAt: string;
  deliveryAddress: string;
}

export const BranchSimpleView: React.FC<BranchSimpleViewProps> = ({ onLogout }) => {
  const auth = EmailAuthService.getInstance();
  const [branchUser, setBranchUser] = useState<BranchUser | null>(null);
  const [activeTab, setActiveTab] = useState<"menu" | "orders">("menu");
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const user = auth.getBranchUser();
    if (user) {
      setBranchUser(user);
      loadOrders();
    }
  }, []);

  const loadOrders = async () => {
    if (!branchUser) return;

    try {
      const token = auth.getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      // Load recent orders (live orders)
      const ordersRes = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/orders?limit=50`, { headers });
      if (ordersRes.ok) {
        const ordersData = await ordersRes.json();
        if (ordersData.success) setOrders(ordersData.orders || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar pedidos");
    } finally {
      setLoading(false);
    }
  };

  const handleOrderStatusChange = async (orderId: string, newStatus: Order["status"]) => {
    if (!branchUser) return;

    try {
      const token = auth.getAccessToken();
      const res = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/orders/${orderId}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await res.json();
      if (data.success) {
        loadOrders();
      }
    } catch (err) {
      console.error("Failed to update order status:", err);
    }
  };

  const getStatusColor = (status: Order["status"]) => {
    const colors: Record<Order["status"], string> = {
      PENDING: "#ff9800",
      CONFIRMED: "#2196f3",
      PREPARING: "#9c27b0",
      READY: "#4caf50",
      DELIVERING: "#00bcd4",
      DELIVERED: "#4caf50",
      CANCELLED: "#f44336",
    };
    return colors[status] || "#999";
  };

  const getStatusLabel = (status: Order["status"]) => {
    const labels: Record<Order["status"], string> = {
      PENDING: "Pendente",
      CONFIRMED: "Confirmado",
      PREPARING: "Preparando",
      READY: "Pronto",
      DELIVERING: "Entregando",
      DELIVERED: "Entregue",
      CANCELLED: "Cancelado",
    };
    return labels[status] || status;
  };

  if (!branchUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 mb-2">🏪 Dashboard da Filial</h2>
          <p className="text-slate-500 mb-6">Faça login como filial para acessar o dashboard</p>
          <button onClick={onLogout} className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-500 transition">
            Voltar ao Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-slate-100 bg-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 shadow-sm shadow-indigo-200">
              <span className="text-sm font-black tracking-tight text-white">Al</span>
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">{branchUser.branchName}</h1>
              <p className="text-xs text-slate-400">@{branchUser.branchSlug} • {branchUser.tenantName}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onLogout} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition">
              Sair
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="border-t border-slate-100 bg-white">
          <div className="mx-auto flex max-w-7xl px-4">
            <button
              onClick={() => setActiveTab("menu")}
              className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition border-b-2 ${
                activeTab === "menu"
                  ? "border-indigo-500 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <span>🍽️</span>
              <span>Menu Público</span>
            </button>
            <button
              onClick={() => setActiveTab("orders")}
              className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition border-b-2 ${
                activeTab === "orders"
                  ? "border-indigo-500 text-indigo-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <span>📦</span>
              <span>Pedidos ao Vivo</span>
              {orders.length > 0 && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                  {orders.filter(o => o.status !== "DELIVERED" && o.status !== "CANCELLED").length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {error && (
        <div className="mx-auto max-w-7xl px-4 py-3">
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Menu Público Tab */}
        {activeTab === "menu" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Cardápio Público Gamificado</h2>
              <a
                href={`#/menu/${branchUser.branchSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-500 transition"
              >
                Ver como Cliente ↗
              </a>
            </div>
            <PublicMenuView slug={branchUser.branchSlug} isEmbedded={true} />
          </div>
        )}

        {/* Pedidos ao Vivo Tab */}
        {activeTab === "orders" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Pedidos ao Vivo</h2>
              <button
                onClick={loadOrders}
                disabled={loading}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {loading ? "Atualizando…" : "↺ Atualizar"}
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
                <p className="text-4xl mb-3">📦</p>
                <p className="font-semibold text-slate-900">Nenhum pedido</p>
                <p className="mt-1 text-sm text-slate-400">Pedidos recebidos aparecerão aqui em tempo real.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <article key={order.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 transition hover:shadow-md">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{order.orderNumber}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            order.platform === "IFOOD" ? "bg-red-50 text-red-700 border border-red-200" :
                            order.platform === "UBER_EATS" ? "bg-green-50 text-green-700 border border-green-200" :
                            "bg-slate-50 text-slate-700 border border-slate-200"
                          }`}>
                            {order.platform}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600">{order.customerName}</p>
                        <p className="font-mono text-xs text-slate-400">{new Date(order.createdAt).toLocaleString("pt-BR")}</p>
                        <p className="text-xs text-slate-500 truncate max-w-xs">{order.deliveryAddress}</p>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3 text-sm">
                          <span>R$ {order.total.toFixed(2)}</span>
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              getStatusColor(order.status)
                            }`}
                            style={{ background: getStatusColor(order.status) + "20", color: getStatusColor(order.status) }}
                          >
                            {getStatusLabel(order.status)}
                          </span>
                        </div>
                        <select
                          value={order.status}
                          onChange={(e) => handleOrderStatusChange(order.id, e.target.value as Order["status"])}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="PENDING">Pendente</option>
                          <option value="CONFIRMED">Confirmado</option>
                          <option value="PREPARING">Preparando</option>
                          <option value="READY">Pronto</option>
                          <option value="DELIVERING">Entregando</option>
                          <option value="DELIVERED">Entregue</option>
                          <option value="CANCELLED">Cancelado</option>
                        </select>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default BranchSimpleView;