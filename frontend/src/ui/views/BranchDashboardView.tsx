/**
 * BranchDashboardView.tsx — Main branch portal combining menu management, orders, analytics,
 * price optimization, market study, and gamification.
 */

import React, { useState, useEffect } from "react";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";
import { PriceOptimizationView } from "./PriceOptimizationView";
import { MarketStudyView } from "./MarketStudyView";
import { GamificationDisplay } from "../components/GamificationDisplay";
import { VoiceChatWidget } from "../components/VoiceChatWidget";

interface BranchDashboardProps {
  onLogout?: () => void;
}

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  available: boolean;
  imageUrl?: string;
  prepTimeMinutes: number;
  tags: string[];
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

interface BranchStats {
  totalOrders: number;
  totalRevenue: number;
  avgOrderValue: number;
  avgRating: number;
  ordersToday: number;
  revenueToday: number;
}

export const BranchDashboardView: React.FC<BranchDashboardProps> = ({ onLogout }) => {
  const auth = EmailAuthService.getInstance();
  const [branchUser, setBranchUser] = useState<BranchUser | null>(null);
  const [activeTab, setActiveTab] = useState<string>("overview");
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<BranchStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Menu management state
  const [showMenuModal, setShowMenuModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [newItem, setNewItem] = useState<Partial<MenuItem>>({
    name: "",
    description: "",
    price: 0,
    category: "Pratos Principais",
    available: true,
    prepTimeMinutes: 15,
    tags: [],
  });

  // Voice chat state
  const [showVoiceChat, setShowVoiceChat] = useState(false);

  const tabs = [
    { id: "overview", label: "Visão Geral", icon: "📊" },
    { id: "menu", label: "Cardápio", icon: "🍽️" },
    { id: "orders", label: "Pedidos", icon: "📦" },
    { id: "price-optimization", label: "Otimização de Preço", icon: "💰" },
    { id: "market-study", label: "Estudo de Mercado", icon: "📈" },
    { id: "gamification", label: "Gamificação", icon: "🏆" },
    { id: "public-chat", label: "Chat Público", icon: "💬" },
  ];

  useEffect(() => {
    const user = auth.getBranchUser();
    if (user) {
      setBranchUser(user);
      loadDashboardData();
    }
  }, []);

  const loadDashboardData = async () => {
    if (!branchUser) return;

    setLoading(true);
    try {
      const token = auth.getAccessToken();
      const headers = { Authorization: `Bearer ${token}` };

      // Load stats
      const statsRes = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/stats`, { headers });
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        if (statsData.success) setStats(statsData.stats);
      }

      // Load menu
      const menuRes = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/menu`, { headers });
      if (menuRes.ok) {
        const menuData = await menuRes.json();
        if (menuData.success) setMenuItems(menuData.items || []);
      }

      // Load recent orders
      const ordersRes = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/orders?limit=50`, { headers });
      if (ordersRes.ok) {
        const ordersData = await ordersRes.json();
        if (ordersData.success) setOrders(ordersData.orders || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar dados");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveMenuItem = async () => {
    if (!branchUser || !newItem.name || !newItem.price) return;

    try {
      const token = auth.getAccessToken();
      const url = editingItem
        ? `/api/tenant/delivery/branches/${branchUser.branchId}/menu/${editingItem.id}`
        : `/api/tenant/delivery/branches/${branchUser.branchId}/menu`;
      const method = editingItem ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(newItem),
      });

      const data = await res.json();
      if (data.success) {
        loadDashboardData();
        closeMenuModal();
      } else {
        setError(data.message || "Erro ao salvar item");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar");
    }
  };

  const handleDeleteMenuItem = async (itemId: string) => {
    if (!branchUser || !confirm("Tem certeza que deseja excluir este item?")) return;

    try {
      const token = auth.getAccessToken();
      const res = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/menu/${itemId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await res.json();
      if (data.success) {
        loadDashboardData();
      } else {
        setError(data.message || "Erro ao excluir item");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao excluir");
    }
  };

  const handleToggleAvailability = async (item: MenuItem) => {
    if (!branchUser) return;

    try {
      const token = auth.getAccessToken();
      const res = await fetch(`/api/tenant/delivery/branches/${branchUser.branchId}/menu/${item.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...item, available: !item.available }),
      });

      const data = await res.json();
      if (data.success) {
        loadDashboardData();
      }
    } catch (err) {
      console.error("Failed to toggle availability:", err);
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
        loadDashboardData();
      }
    } catch (err) {
      console.error("Failed to update order status:", err);
    }
  };

  const openMenuModal = (item?: MenuItem) => {
    if (item) {
      setEditingItem(item);
      setNewItem({
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        available: item.available,
        prepTimeMinutes: item.prepTimeMinutes,
        tags: [...item.tags],
      });
    } else {
      setEditingItem(null);
      setNewItem({
        name: "",
        description: "",
        price: 0,
        category: "Pratos Principais",
        available: true,
        prepTimeMinutes: 15,
        tags: [],
      });
    }
    setShowMenuModal(true);
  };

  const closeMenuModal = () => {
    setShowMenuModal(false);
    setEditingItem(null);
    setNewItem({
      name: "",
      description: "",
      price: 0,
      category: "Pratos Principais",
      available: true,
      prepTimeMinutes: 15,
      tags: [],
    });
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
      <div style={styles.container}>
        <div style={styles.notAuthenticated}>
          <h2>🏪 Dashboard da Filial</h2>
          <p>Faça login como filial para acessar o dashboard</p>
          <button onClick={onLogout} style={styles.logoutButton}>
            Voltar ao Login
          </button>
        </div>
      </div>
    );
  }

  const currentTab = tabs.find((t) => t.id === activeTab) || tabs[0];

  // styled-jsx global styles (moved here for scope)
  const style = `
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .tabContent > div {
    animation: fadeIn 0.3s ease;
  }

  .iconButton:hover {
    background: #f0f0f0;
  }

  .saveButton:hover {
    opacity: 0.9;
  }

  .cancelButton:hover {
    background: #f5f5f5;
  }
`;

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.branchAvatar}>
            {branchUser.branchName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 style={styles.branchName}>{branchUser.branchName}</h1>
            <div style={styles.branchMeta}>
              <span>@{branchUser.branchSlug}</span>
              <span>•</span>
              <span>{branchUser.tenantName}</span>
              <span>•</span>
              <span style={styles.roleBadge}>{branchUser.role}</span>
            </div>
          </div>
        </div>
        <div style={styles.headerRight}>
          {showVoiceChat && (
            <button onClick={() => setShowVoiceChat(false)} style={styles.voiceButton}>
              🎤 Chat Público Aberto
            </button>
          )}
          <button onClick={() => setShowVoiceChat(true)} style={styles.voiceButton}>
            🎤 Atender Público
          </button>
          <button onClick={onLogout} style={styles.logoutButton}>
            Sair
          </button>
        </div>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {loading && <div style={styles.loading}>Carregando dashboard...</div>}

      {/* Tabs */}
      <div style={styles.tabBar}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              ...styles.tab,
              ...(activeTab === tab.id ? styles.tabActive : {}),
            }}
          >
            <span style={styles.tabIcon}>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div style={styles.tabContent}>
        {/* Overview Tab */}
        {activeTab === "overview" && stats && (
          <div style={styles.overviewGrid}>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>📦</div>
              <div>
                <div style={styles.statValue}>{stats.ordersToday}</div>
                <div style={styles.statLabel}>Pedidos Hoje</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>💰</div>
              <div>
                <div style={styles.statValue}>R$ {stats.revenueToday.toFixed(2)}</div>
                <div style={styles.statLabel}>Faturamento Hoje</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>📊</div>
              <div>
                <div style={styles.statValue}>{stats.totalOrders}</div>
                <div style={styles.statLabel}>Total de Pedidos</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>💵</div>
              <div>
                <div style={styles.statValue}>R$ {stats.totalRevenue.toFixed(2)}</div>
                <div style={styles.statLabel}>Faturamento Total</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>🎯</div>
              <div>
                <div style={styles.statValue}>R$ {stats.avgOrderValue.toFixed(2)}</div>
                <div style={styles.statLabel}>Ticket Médio</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statIcon}>⭐</div>
              <div>
                <div style={styles.statValue}>{stats.avgRating.toFixed(1)}</div>
                <div style={styles.statLabel}>Avaliação Média</div>
              </div>
            </div>

            {/* Recent Orders */}
            <div style={styles.sectionCard}>
              <h3 style={styles.sectionTitle}>📋 Pedidos Recentes</h3>
              {orders.length === 0 ? (
                <p style={styles.emptyText}>Nenhum pedido recente</p>
              ) : (
                <div style={styles.ordersTable}>
                  <div style={styles.orderRowHeader}>
                    <span>#</span>
                    <span>Cliente</span>
                    <span>Itens</span>
                    <span>Total</span>
                    <span>Plataforma</span>
                    <span>Status</span>
                    <span>Ação</span>
                  </div>
                  {orders.slice(0, 10).map((order) => (
                    <div key={order.id} style={styles.orderRow}>
                      <span>{order.orderNumber}</span>
                      <span>{order.customerName}</span>
                      <span>{order.items.length} itens</span>
                      <span>R$ {order.total.toFixed(2)}</span>
                      <span style={styles.platformBadge}>{order.platform}</span>
                      <span
                        style={{
                          ...styles.statusBadge,
                          background: getStatusColor(order.status),
                        }}
                      >
                        {getStatusLabel(order.status)}
                      </span>
                      <select
                        value={order.status}
                        onChange={(e) => handleOrderStatusChange(order.id, e.target.value as Order["status"])}
                        style={styles.statusSelect}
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
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Menu Tab */}
        {activeTab === "menu" && (
          <div style={styles.menuView}>
            <div style={styles.menuHeader}>
              <h3 style={styles.sectionTitle}>🍽️ Gerenciar Cardápio</h3>
              <button onClick={() => openMenuModal()} style={styles.addButton}>
                + Novo Item
              </button>
            </div>

            <div style={styles.menuGrid}>
              {menuItems.length === 0 ? (
                <div style={styles.emptyState}>
                  <div style={styles.emptyIcon}>🍽️</div>
                  <h4>Nenhum item no cardápio</h4>
                  <p>Adicione seu primeiro item clicando em "Novo Item"</p>
                  <button onClick={() => openMenuModal()} style={styles.addButton}>
                    + Adicionar Primeiro Item
                  </button>
                </div>
              ) : (
                menuItems.map((item) => (
                  <div key={item.id} style={styles.menuCard}>
                    <div style={styles.menuCardHeader}>
                      <h4 style={styles.menuItemName}>{item.name}</h4>
                      <span
                        style={{
                          ...styles.availabilityBadge,
                          background: item.available ? "#e8f5e9" : "#ffebee",
                          color: item.available ? "#2e7d32" : "#c62828",
                        }}
                      >
                        {item.available ? "Disponível" : "Indisponível"}
                      </span>
                    </div>
                    <p style={styles.menuItemDesc}>{item.description}</p>
                    <div style={styles.menuItemMeta}>
                      <span style={styles.menuItemPrice}>R$ {item.price.toFixed(2)}</span>
                      <span>⏱️ {item.prepTimeMinutes} min</span>
                      <span>🏷️ {item.category}</span>
                    </div>
                    {item.tags.length > 0 && (
                      <div style={styles.menuItemTags}>
                        {item.tags.map((tag) => (
                          <span key={tag} style={styles.tag}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    <div style={styles.menuCardActions}>
                      <button
                        onClick={() => handleToggleAvailability(item)}
                        style={styles.iconButton}
                        title={item.available ? "Tornar indisponível" : "Tornar disponível"}
                      >
                        {item.available ? "👁️" : "🚫"}
                      </button>
                      <button
                        onClick={() => openMenuModal(item)}
                        style={styles.iconButton}
                        title="Editar"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={() => handleDeleteMenuItem(item.id)}
                        style={{ ...styles.iconButton, color: "#f44336" }}
                        title="Excluir"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Orders Tab */}
        {activeTab === "orders" && (
          <div style={styles.ordersView}>
            <h3 style={styles.sectionTitle}>📦 Todos os Pedidos</h3>
            <div style={styles.ordersTable}>
              <div style={styles.orderRowHeader}>
                <span>#</span>
                <span>Cliente</span>
                <span>Itens</span>
                <span>Total</span>
                <span>Plataforma</span>
                <span>Data</span>
                <span>Status</span>
                <span>Ação</span>
              </div>
              {orders.length === 0 ? (
                <div style={styles.emptyRow}>Nenhum pedido encontrado</div>
              ) : (
                orders.map((order) => (
                  <div key={order.id} style={styles.orderRow}>
                    <span>{order.orderNumber}</span>
                    <span>{order.customerName}</span>
                    <span>
                      {order.items.map((i) => `${i.name} x${i.quantity}`).join(", ")}
                    </span>
                    <span>R$ {order.total.toFixed(2)}</span>
                    <span style={styles.platformBadge}>{order.platform}</span>
                    <span>{new Date(order.createdAt).toLocaleString("pt-BR")}</span>
                    <span
                      style={{
                        ...styles.statusBadge,
                        background: getStatusColor(order.status),
                      }}
                    >
                      {getStatusLabel(order.status)}
                    </span>
                    <select
                      value={order.status}
                      onChange={(e) => handleOrderStatusChange(order.id, e.target.value as Order["status"])}
                      style={styles.statusSelect}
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
                ))
              )}
            </div>
          </div>
        )}

        {/* Price Optimization Tab */}
        {activeTab === "price-optimization" && (
          <PriceOptimizationView />
        )}

        {/* Market Study Tab */}
        {activeTab === "market-study" && (
          <MarketStudyView />
        )}

        {/* Gamification Tab */}
        {activeTab === "gamification" && (
          <GamificationDisplay />
        )}

        {/* Public Chat Tab */}
        {activeTab === "public-chat" && (
          <div style={styles.chatView}>
            <h3 style={styles.sectionTitle}>💬 Atendimento Público (Voz + Texto)</h3>
            <p style={styles.chatDescription}>
              Converse com clientes via texto ou voz. O assistente responde automaticamente com síntese de voz.
            </p>
            <VoiceChatWidget
              branchSlug={branchUser.branchSlug}
              agentName={`Assistente ${branchUser.branchName}`}
            />
          </div>
        )}
      </div>

      {/* Menu Modal */}
      {showMenuModal && (
        <div style={styles.modalOverlay} onClick={closeMenuModal}>
          <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3>{editingItem ? "Editar Item" : "Novo Item do Cardápio"}</h3>
              <button onClick={closeMenuModal} style={styles.closeButton}>×</button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label>Nome do Item *</label>
                <input
                  type="text"
                  value={newItem.name || ""}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  placeholder="Ex: X-Burger Especial"
                  style={styles.input}
                />
              </div>
              <div style={styles.formGroup}>
                <label>Descrição</label>
                <textarea
                  value={newItem.description || ""}
                  onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                  placeholder="Descreva o item..."
                  rows={3}
                  style={styles.textarea}
                />
              </div>
              <div style={styles.formRow}>
                <div style={styles.formGroup}>
                  <label>Preço (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newItem.price || ""}
                    onChange={(e) => setNewItem({ ...newItem, price: parseFloat(e.target.value) || 0 })}
                    style={styles.input}
                  />
                </div>
                <div style={styles.formGroup}>
                  <label>Categoria</label>
                  <select
                    value={newItem.category || "Pratos Principais"}
                    onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                    style={styles.select}
                  >
                    <option value="Entradas">🥗 Entradas</option>
                    <option value="Pratos Principais">🍽️ Pratos Principais</option>
                    <option value="Acompanhamentos">🍟 Acompanhamentos</option>
                    <option value="Bebidas">🥤 Bebidas</option>
                    <option value="Sobremesas">🍰 Sobremesas</option>
                    <option value="Combos">🎁 Combos</option>
                  </select>
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.formGroup}>
                  <label>Tempo de Preparo (min)</label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={newItem.prepTimeMinutes || 15}
                    onChange={(e) => setNewItem({ ...newItem, prepTimeMinutes: parseInt(e.target.value) || 15 })}
                    style={styles.input}
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={newItem.available}
                      onChange={(e) => setNewItem({ ...newItem, available: e.target.checked })}
                    />
                    Disponível para venda
                  </label>
                </div>
              </div>
              <div style={styles.formGroup}>
                <label>Tags (separadas por vírgula)</label>
                <input
                  type="text"
                  value={newItem.tags?.join(", ") || ""}
                  onChange={(e) => setNewItem({ ...newItem, tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })}
                  placeholder="Ex: vegetariano, picante, promoção"
                  style={styles.input}
                />
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button onClick={closeMenuModal} style={styles.cancelButton}>
                Cancelar
              </button>
              <button onClick={handleSaveMenuItem} style={styles.saveButton}>
                {editingItem ? "Salvar Alterações" : "Adicionar Item"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  container: {
    minHeight: "100vh",
    background: "#f5f5f5",
  } as React.CSSProperties,
  notAuthenticated: {
    textAlign: "center",
    padding: "60px 20px",
    color: "#666",
  } as React.CSSProperties,
  logoutButton: {
    marginTop: "16px",
    padding: "12px 24px",
    border: "none",
    borderRadius: "8px",
    background: "#667eea",
    color: "white",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "20px 24px",
    background: "white",
    borderBottom: "1px solid #e0e0e0",
    flexWrap: "wrap",
    gap: "16px",
  } as React.CSSProperties,
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
  } as React.CSSProperties,
  branchAvatar: {
    width: "48px",
    height: "48px",
    borderRadius: "50%",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "white",
    fontWeight: "bold",
    fontSize: "20px",
  } as React.CSSProperties,
  branchName: {
    margin: 0,
    fontSize: "22px",
    fontWeight: "700",
    color: "#333",
  } as React.CSSProperties,
  branchMeta: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontSize: "13px",
    color: "#888",
    marginTop: "4px",
  } as React.CSSProperties,
  roleBadge: {
    padding: "2px 8px",
    borderRadius: "12px",
    background: "#e3f2fd",
    color: "#1976d2",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "uppercase",
  } as React.CSSProperties,
  headerRight: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  } as React.CSSProperties,
  voiceButton: {
    padding: "10px 16px",
    border: "none",
    borderRadius: "8px",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  } as React.CSSProperties,
  error: {
    padding: "12px 24px",
    background: "#fff3e0",
    border: "1px solid #ffe0b2",
    borderRadius: "8px",
    color: "#e65100",
    margin: "16px 24px",
  } as React.CSSProperties,
  loading: {
    textAlign: "center",
    padding: "40px",
    color: "#666",
  } as React.CSSProperties,
  tabBar: {
    display: "flex",
    padding: "0 24px",
    background: "white",
    borderBottom: "1px solid #e0e0e0",
    overflowX: "auto",
  } as React.CSSProperties,
  tab: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "16px 20px",
    border: "none",
    background: "transparent",
    fontSize: "13px",
    fontWeight: "500",
    color: "#888",
    cursor: "pointer",
    borderBottom: "2px solid transparent",
    marginBottom: "-1px",
    whiteSpace: "nowrap",
    transition: "all 0.2s",
  } as React.CSSProperties,
  tabIcon: {
    fontSize: "16px",
  } as React.CSSProperties,
  tabActive: {
    color: "#667eea",
    borderBottomColor: "#667eea",
  } as React.CSSProperties,
  tabContent: {
    padding: "24px",
  } as React.CSSProperties,
  overviewGrid: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  } as React.CSSProperties,
  statCard: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  statIcon: {
    fontSize: "28px",
  } as React.CSSProperties,
  statValue: {
    fontSize: "24px",
    fontWeight: "700",
    color: "#333",
  } as React.CSSProperties,
  statLabel: {
    fontSize: "12px",
    color: "#888",
  } as React.CSSProperties,
  sectionCard: {
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
    padding: "20px",
  } as React.CSSProperties,
  sectionTitle: {
    margin: "0 0 20px 0",
    fontSize: "18px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  ordersTable: {
    overflowX: "auto",
  } as React.CSSProperties,
  orderRowHeader: {
    display: "grid",
    gridTemplateColumns: "80px 1fr 2fr 100px 100px 140px 120px 140px",
    padding: "12px 16px",
    background: "#fafafa",
    fontSize: "11px",
    fontWeight: "600",
    color: "#888",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    borderBottom: "1px solid #e0e0e0",
  } as React.CSSProperties,
  orderRow: {
    display: "grid",
    gridTemplateColumns: "80px 1fr 2fr 100px 100px 140px 120px 140px",
    padding: "12px 16px",
    alignItems: "center",
    borderBottom: "1px solid #f0f0f0",
    fontSize: "13px",
    gap: "8px",
  } as React.CSSProperties,
  emptyRow: {
    padding: "40px",
    textAlign: "center",
    color: "#999",
    gridColumn: "1 / -1",
  } as React.CSSProperties,
  platformBadge: {
    padding: "2px 8px",
    borderRadius: "12px",
    background: "#e3f2fd",
    color: "#1976d2",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "uppercase",
  } as React.CSSProperties,
  statusBadge: {
    padding: "4px 12px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    color: "white",
    textTransform: "uppercase",
    textAlign: "center",
  } as React.CSSProperties,
  statusSelect: {
    padding: "6px 10px",
    border: "1px solid #ddd",
    borderRadius: "6px",
    fontSize: "12px",
    background: "white",
    cursor: "pointer",
  } as React.CSSProperties,
  menuView: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  } as React.CSSProperties,
  menuHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px",
  } as React.CSSProperties,
  addButton: {
    padding: "12px 20px",
    border: "none",
    borderRadius: "8px",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
  } as React.CSSProperties,
  menuGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: "16px",
  } as React.CSSProperties,
  emptyState: {
    gridColumn: "1 / -1",
    textAlign: "center",
    padding: "60px 20px",
    color: "#999",
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: "48px",
    marginBottom: "16px",
  } as React.CSSProperties,
  menuCard: {
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  } as React.CSSProperties,
  menuCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
  } as React.CSSProperties,
  menuItemName: {
    margin: 0,
    fontSize: "16px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  availabilityBadge: {
    padding: "4px 10px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    textTransform: "uppercase",
  } as React.CSSProperties,
  menuItemDesc: {
    margin: 0,
    fontSize: "13px",
    color: "#666",
    lineHeight: 1.5,
  } as React.CSSProperties,
  menuItemMeta: {
    display: "flex",
    gap: "16px",
    fontSize: "13px",
    color: "#555",
  } as React.CSSProperties,
  menuItemPrice: {
    fontWeight: "600",
    color: "#667eea",
    fontSize: "15px",
  } as React.CSSProperties,
  menuItemTags: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px",
  } as React.CSSProperties,
  tag: {
    padding: "2px 8px",
    borderRadius: "10px",
    background: "#f0f0f0",
    fontSize: "11px",
    color: "#666",
  } as React.CSSProperties,
  menuCardActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "8px",
    paddingTop: "8px",
    borderTop: "1px solid #f0f0f0",
  } as React.CSSProperties,
  iconButton: {
    padding: "8px",
    border: "none",
    background: "transparent",
    cursor: "pointer",
    fontSize: "16px",
    borderRadius: "6px",
    transition: "background 0.2s",
  } as React.CSSProperties,
  ordersView: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  } as React.CSSProperties,
  chatView: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  chatDescription: {
    color: "#666",
    margin: 0,
  } as React.CSSProperties,
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "20px",
  } as React.CSSProperties,
  modal: {
    background: "white",
    borderRadius: "16px",
    width: "100%",
    maxWidth: "500px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
  } as React.CSSProperties,
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "20px 24px",
    borderBottom: "1px solid #e0e0e0",
  } as React.CSSProperties,
  closeButton: {
    width: "32px",
    height: "32px",
    border: "none",
    background: "transparent",
    fontSize: "24px",
    cursor: "pointer",
    color: "#999",
    borderRadius: "50%",
  } as React.CSSProperties,
  modalBody: {
    padding: "24px",
  } as React.CSSProperties,
  formGroup: {
    marginBottom: "20px",
  } as React.CSSProperties,
  formRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "16px",
  } as React.CSSProperties,
  input: {
    width: "100%",
    padding: "12px 16px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    boxSizing: "border-box",
  } as React.CSSProperties,
  textarea: {
    width: "100%",
    padding: "12px 16px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    boxSizing: "border-box",
    fontFamily: "inherit",
    resize: "vertical",
  } as React.CSSProperties,
  select: {
    width: "100%",
    padding: "12px 16px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    boxSizing: "border-box",
  } as React.CSSProperties,
  checkboxLabel: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    cursor: "pointer",
    fontSize: "14px",
    color: "#333",
  } as React.CSSProperties,
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
    padding: "16px 24px",
    borderTop: "1px solid #e0e0e0",
  } as React.CSSProperties,
  cancelButton: {
    padding: "12px 24px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    background: "white",
    color: "#666",
    fontSize: "14px",
    fontWeight: "500",
    cursor: "pointer",
  } as React.CSSProperties,
  saveButton: {
    padding: "12px 24px",
    border: "none",
    borderRadius: "8px",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
  } as React.CSSProperties,
  emptyText: {
    textAlign: "center",
    padding: "40px",
    color: "#999",
  } as React.CSSProperties,
};

const style = `
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .tabContent > div {
    animation: fadeIn 0.3s ease;
  }

  .iconButton:hover {
    background: #f0f0f0;
  }

  .saveButton:hover {
    opacity: 0.9;
  }

  .cancelButton:hover {
    background: #f5f5f5;
  }
`;

export default BranchDashboardView;