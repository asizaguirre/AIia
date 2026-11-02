/**
 * PriceOptimizationView.tsx — Dashboard for AI-powered price optimization across delivery platforms.
 * Allows comparing prices, viewing optimization history, and triggering optimizations.
 */

import React, { useState, useEffect } from "react";
import { DeliveryPlatformManager } from "../../modules/delivery/DeliveryPlatformManager";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";

interface PriceQuote {
  platform: string;
  merchantName: string;
  deliveryFee: number | null;
  currency: string;
  estimatedMinutes: number | null;
  quoteStatus: "QUOTED" | "UNAVAILABLE" | "ERROR";
  integrationStatus: string;
  message: string;
  quotedAt: string;
}

interface PriceComparisonResult {
  branchId: string;
  quotes: PriceQuote[];
  bestQuote: PriceQuote | null;
  recommendation: string;
  comparedAt: string;
}

interface OptimizationHistoryEntry {
  optimizationId: string;
  tenantId: string;
  branchId: string;
  orderId: string | null;
  platform: string;
  originalFee: number | null;
  optimizedFee: number | null;
  savings: number | null;
  aiRecommendation: string | null;
  createdAt: string;
}

interface OptimizePriceResult {
  success: boolean;
  message: string;
  recommendedPlatform: string | null;
  originalFee: number | null;
  optimizedFee: number | null;
  savings: number | null;
  aiRecommendation: string | null;
}

const PLATFORM_COLORS: Record<string, string> = {
  IFOOD: "#EE1D23",
  UBER_EATS: "#000000",
  NOVENTA_NOVE_FOOD: "#1A73E8",
  RAPPI: "#FF6B00",
  KEETA: "#00B8D9",
};

const PLATFORM_ICONS: Record<string, string> = {
  IFOOD: "🛵",
  UBER_EATS: "🚗",
  NOVENTA_NOVE_FOOD: "📱",
  RAPPI: "🛒",
  KEETA: "🐱",
};

export const PriceOptimizationView: React.FC = () => {
  const auth = EmailAuthService.getInstance();
  const [branchUser, setBranchUser] = useState<BranchUser | null>(null);
  const [branches, setBranches] = useState<Array<{ branch_id: string; name: string; slug: string }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [orderTotal, setOrderTotal] = useState<number>(50);
  const [distanceKm, setDistanceKm] = useState<number>(3.5);
  const [comparison, setComparison] = useState<PriceComparisonResult | null>(null);
  const [history, setHistory] = useState<OptimizationHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"compare" | "history">("compare");

  // Load branch user and branches on mount
  useEffect(() => {
    const user = auth.getBranchUser();
    if (user) {
      setBranchUser(user);
      setSelectedBranchId(user.branchId);
      loadBranches();
    }
  }, []);

  const loadBranches = async () => {
    try {
      const branchList = await DeliveryPlatformManager.listBranches();
      setBranches(branchList);
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  };

  const handleComparePrices = async () => {
    if (!selectedBranchId) return;

    setLoading(true);
    setError(null);

    try {
      const token = auth.getAccessToken();
      const response = await fetch(
        `/api/tenant/delivery/branches/${selectedBranchId}/price-comparison?orderTotal=${orderTotal}&distanceKm=${distanceKm}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error("Falha ao comparar preços");
      }

      const result = await response.json();
      if (result.success) {
        setComparison(result);
      } else {
        setError(result.message || "Erro ao comparar preços");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  };

  const handleOptimizePrice = async () => {
    if (!selectedBranchId || !comparison?.bestQuote) return;

    setOptimizing(true);
    setError(null);

    try {
      const token = auth.getAccessToken();
      const response = await fetch(
        `/api/tenant/delivery/branches/${selectedBranchId}/optimize-price`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            orderId: crypto.randomUUID(), // In real app, this would be a real order ID
            orderTotal,
            distanceKm,
            customerPlatform: comparison.quotes[0]?.platform,
          }),
        }
      );

      const result: OptimizePriceResult = await response.json();
      if (result.success) {
        alert(`Otimização concluída!\nPlataforma recomendada: ${result.recommendedPlatform}\nEconomia: R$ ${result.savings?.toFixed(2) || 0}\n${result.aiRecommendation}`);
        loadHistory();
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao otimizar");
    } finally {
      setOptimizing(false);
    }
  };

  const loadHistory = async () => {
    if (!selectedBranchId) return;

    try {
      const token = auth.getAccessToken();
      const response = await fetch(
        `/api/tenant/delivery/branches/${selectedBranchId}/optimization-history?limit=50`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          setHistory(result.history);
        }
      }
    } catch (err) {
      console.error("Failed to load history:", err);
    }
  };

  // Load history when branch changes
  useEffect(() => {
    if (selectedBranchId) {
      loadHistory();
      handleComparePrices();
    }
  }, [selectedBranchId, orderTotal, distanceKm]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "QUOTED":
        return "#4caf50";
      case "UNAVAILABLE":
        return "#ff9800";
      case "ERROR":
        return "#f44336";
      default:
        return "#9e9e9e";
    }
  };

  const getIntegrationStatusColor = (status: string) => {
    switch (status) {
      case "ONLINE":
        return "#4caf50";
      case "OFFLINE":
        return "#f44336";
      case "SANDBOX":
        return "#ff9800";
      case "AUTH_ERROR":
        return "#f44336";
      case "PENDING_APPROVAL":
        return "#ff9800";
      default:
        return "#9e9e9e";
    }
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.titleSection}>
          <h1 style={styles.title}>💰 Otimização de Preços</h1>
          <p style={styles.subtitle}>
            Compare preços entre plataformas e deixe a IA escolher a melhor opção
          </p>
        </div>

        {/* Branch Selector */}
        <div style={styles.branchSelector}>
          <label style={styles.label}>Filial:</label>
          <select
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            style={styles.select}
          >
            {branches.map((branch) => (
              <option key={branch.branch_id} value={branch.branch_id}>
                {branch.name} ({branch.slug})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Input Controls */}
      <div style={styles.controls}>
        <div style={styles.controlGroup}>
          <label style={styles.label}>Valor do Pedido (R$)</label>
          <input
            type="number"
            value={orderTotal}
            onChange={(e) => setOrderTotal(parseFloat(e.target.value) || 0)}
            min={0}
            step={0.01}
            style={styles.input}
          />
        </div>

        <div style={styles.controlGroup}>
          <label style={styles.label}>Distância (km)</label>
          <input
            type="number"
            value={distanceKm}
            onChange={(e) => setDistanceKm(parseFloat(e.target.value) || 0)}
            min={0}
            max={50}
            step={0.1}
            style={styles.input}
          />
        </div>

        <button
          onClick={handleComparePrices}
          disabled={loading || !selectedBranchId}
          style={{
            ...styles.button,
            ...(loading ? styles.buttonDisabled : {}),
          }}
        >
          {loading ? "⏳ Comparando..." : "🔍 Comparar Preços"}
        </button>
      </div>

      {/* Error Display */}
      {error && (
        <div style={styles.error}>{error}</div>
      )}

      {/* Tabs */}
      <div style={styles.tabs}>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === "compare" ? styles.tabActive : {}),
          }}
          onClick={() => setActiveTab("compare")}
        >
          Comparação de Preços
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === "history" ? styles.tabActive : {}),
          }}
          onClick={() => setActiveTab("history")}
        >
          Histórico de Otimizações
        </button>
      </div>

      {/* Compare Tab */}
      {activeTab === "compare" && (
        <div style={styles.tabContent}>
          {comparison ? (
            <>
              {/* Recommendation Banner */}
              {comparison.bestQuote && (
                <div style={styles.recommendation}>
                  <div style={styles.recIcon}>🤖</div>
                  <div>
                    <div style={styles.recTitle}>Recomendação da IA</div>
                    <div style={styles.recText}>{comparison.recommendation}</div>
                  </div>
                  <div style={styles.recBest}>
                    <span style={styles.recPlatform}>
                      {PLATFORM_ICONS[comparison.bestQuote.platform] || "📦"} {comparison.bestQuote.platform}
                    </span>
                    <span style={styles.recFee}>
                      R$ {comparison.bestQuote.deliveryFee?.toFixed(2) || "—"}
                    </span>
                  </div>
                </div>
              )}

              {/* Quotes Table */}
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th>Plataforma</th>
                      <th>Loja</th>
                      <th>Taxa de Entrega</th>
                      <th>Tempo Est.</th>
                      <th>Status</th>
                      <th>Integração</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.quotes.map((quote, index) => (
                      <tr
                        key={index}
                        style={{
                          background: quote === comparison.bestQuote ? "rgba(76, 175, 80, 0.05)" : undefined,
                        }}
                      >
                        <td>
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "8px",
                              fontWeight: 600,
                              color: PLATFORM_COLORS[quote.platform] || "#333",
                            }}
                          >
                            {PLATFORM_ICONS[quote.platform] || "📦"}
                            {quote.platform}
                          </span>
                        </td>
                        <td>{quote.merchantName}</td>
                        <td
                          style={{
                            fontWeight: quote.deliveryFee !== null ? 600 : 400,
                            color: quote === comparison.bestQuote ? "#4caf50" : "#333",
                          }}
                        >
                          {quote.deliveryFee !== null
                            ? `R$ ${quote.deliveryFee.toFixed(2)}`
                            : "—"}
                          {quote === comparison.bestQuote && <span style={styles.bestBadge}>Melhor</span>}
                        </td>
                        <td>
                          {quote.estimatedMinutes !== null
                            ? `${quote.estimatedMinutes} min`
                            : "—"}
                        </td>
                        <td>
                          <span
                            style={{
                              ...styles.statusBadge,
                              background: getStatusColor(quote.quoteStatus),
                            }}
                          >
                            {quote.quoteStatus}
                          </span>
                        </td>
                        <td>
                          <span
                            style={{
                              ...styles.statusBadge,
                              background: getIntegrationStatusColor(quote.integrationStatus),
                            }}
                          >
                            {quote.integrationStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Optimize Button */}
              {comparison.bestQuote && (
                <button
                  onClick={handleOptimizePrice}
                  disabled={optimizing}
                  style={{
                    ...styles.optimizeButton,
                    ...(optimizing ? styles.buttonDisabled : {}),
                  }}
                >
                  {optimizing ? "⏳ Otimizando..." : "⚡ Otimizar com IA"}
                </button>
              )}
            </>
          ) : (
            <div style={styles.emptyState}>
              <div style={styles.emptyIcon}>💰</div>
              <p>Selecione uma filial e clique em "Comparar Preços" para ver as cotações</p>
            </div>
          )}
        </div>
      )}

      {/* History Tab */}
      {activeTab === "history" && (
        <div style={styles.tabContent}>
          {history.length === 0 ? (
            <div style={styles.emptyState}>
              <div style={styles.emptyIcon}>📜</div>
              <p>Nenhum histórico de otimização encontrado</p>
            </div>
          ) : (
            <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Plataforma</th>
                    <th>Taxa Original</th>
                    <th>Taxa Otimizada</th>
                    <th>Economia</th>
                    <th>Recomendação IA</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry, index) => (
                    <tr key={entry.optimizationId || index}>
                      <td>{new Date(entry.createdAt).toLocaleString("pt-BR")}</td>
                      <td>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            color: PLATFORM_COLORS[entry.platform] || "#333",
                          }}
                        >
                          {PLATFORM_ICONS[entry.platform] || "📦"}
                          {entry.platform}
                        </span>
                      </td>
                      <td>
                        {entry.originalFee !== null
                          ? `R$ ${entry.originalFee.toFixed(2)}`
                          : "—"}
                      </td>
                      <td>
                        {entry.optimizedFee !== null
                          ? `R$ ${entry.optimizedFee.toFixed(2)}`
                          : "—"}
                      </td>
                      <td
                        style={{
                          fontWeight: 600,
                          color: entry.savings && entry.savings > 0 ? "#4caf50" : "#666",
                        }}
                      >
                        {entry.savings !== null
                          ? `R$ ${entry.savings.toFixed(2)}`
                          : "—"}
                      </td>
                      <td style={{ maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {entry.aiRecommendation || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const styles = {
  container: {
    padding: "24px",
    maxWidth: "1200px",
    margin: "0 auto",
  } as React.CSSProperties,
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "24px",
    flexWrap: "wrap",
    gap: "16px",
  } as React.CSSProperties,
  titleSection: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  } as React.CSSProperties,
  title: {
    margin: 0,
    fontSize: "28px",
    fontWeight: "700",
    color: "#333",
  } as React.CSSProperties,
  subtitle: {
    margin: 0,
    color: "#666",
    fontSize: "15px",
  } as React.CSSProperties,
  branchSelector: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  } as React.CSSProperties,
  label: {
    fontSize: "13px",
    fontWeight: "500",
    color: "#555",
    marginBottom: "6px",
    display: "block",
  } as React.CSSProperties,
  select: {
    padding: "10px 16px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    background: "white",
    minWidth: "250px",
  } as React.CSSProperties,
  controls: {
    display: "flex",
    alignItems: "flex-end",
    gap: "16px",
    marginBottom: "20px",
    flexWrap: "wrap",
  } as React.CSSProperties,
  controlGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  } as React.CSSProperties,
  input: {
    padding: "10px 14px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    width: "160px",
  } as React.CSSProperties,
  button: {
    padding: "12px 24px",
    border: "none",
    borderRadius: "8px",
    fontSize: "14px",
    fontWeight: "600",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    cursor: "pointer",
    transition: "all 0.2s",
    height: "44px",
  } as React.CSSProperties,
  buttonDisabled: {
    opacity: 0.6,
    cursor: "not-allowed",
  } as React.CSSProperties,
  optimizeButton: {
    padding: "14px 28px",
    border: "none",
    borderRadius: "8px",
    fontSize: "15px",
    fontWeight: "600",
    background: "linear-gradient(135deg, #4caf50 0%, #388e3c 100%)",
    color: "white",
    cursor: "pointer",
    transition: "all 0.2s",
    marginTop: "16px",
    width: "100%",
    maxWidth: "300px",
  } as React.CSSProperties,
  error: {
    padding: "12px 16px",
    background: "#fff3e0",
    border: "1px solid #ffe0b2",
    borderRadius: "8px",
    color: "#e65100",
    marginBottom: "16px",
  } as React.CSSProperties,
  tabs: {
    display: "flex",
    borderBottom: "2px solid #f0f0f0",
    marginBottom: "20px",
  } as React.CSSProperties,
  tab: {
    padding: "14px 24px",
    border: "none",
    background: "transparent",
    fontSize: "14px",
    fontWeight: "500",
    color: "#888",
    cursor: "pointer",
    borderBottom: "2px solid transparent",
    marginBottom: "-2px",
    transition: "all 0.2s",
  } as React.CSSProperties,
  tabActive: {
    color: "#667eea",
    borderBottomColor: "#667eea",
  } as React.CSSProperties,
  tabContent: {
    animation: "fadeIn 0.3s ease",
  } as React.CSSProperties,
  recommendation: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    padding: "20px",
    background: "linear-gradient(135deg, #e8f5e9 0%, #c8e6c9 100%)",
    border: "1px solid #a5d6a7",
    borderRadius: "12px",
    marginBottom: "20px",
  } as React.CSSProperties,
  recIcon: {
    fontSize: "32px",
  } as React.CSSProperties,
  recTitle: {
    fontWeight: "600",
    color: "#2e7d32",
    marginBottom: "4px",
  } as React.CSSProperties,
  recText: {
    color: "#388e3c",
    fontSize: "14px",
  } as React.CSSProperties,
  recBest: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginLeft: "auto",
  } as React.CSSProperties,
  recPlatform: {
    fontWeight: "600",
    color: "#2e7d32",
  } as React.CSSProperties,
  recFee: {
    fontSize: "20px",
    fontWeight: "700",
    color: "#2e7d32",
  } as React.CSSProperties,
  bestBadge: {
    marginLeft: "8px",
    padding: "2px 8px",
    background: "#4caf50",
    color: "white",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
  } as React.CSSProperties,
  tableContainer: {
    overflowX: "auto",
    borderRadius: "12px",
    border: "1px solid #e0e0e0",
  } as React.CSSProperties,
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "13px",
  } as React.CSSProperties,
  emptyState: {
    textAlign: "center",
    padding: "60px 20px",
    color: "#999",
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: "48px",
    marginBottom: "16px",
  } as React.CSSProperties,
  statusBadge: {
    padding: "4px 10px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    color: "white",
    textTransform: "uppercase",
  } as React.CSSProperties,
};

export default PriceOptimizationView;