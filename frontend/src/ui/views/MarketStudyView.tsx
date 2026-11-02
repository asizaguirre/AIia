/**
 * MarketStudyView.tsx — Dashboard for per-branch AI-generated market analysis and recommendations.
 * Shows market analysis, production recommendations, and operational suggestions.
 */

import React, { useState, useEffect } from "react";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";

interface MarketStudy {
  studyId: string;
  tenantId: string;
  branchId: string;
  analysisJson: string;
  recommendationsJson: string;
  generatedBy: string;
  generatedAt: string;
  validUntil: string;
}

interface MarketAnalysis {
  posicionamento_atual: string;
  pontos_fortes: string[];
  pontos_fracos: string[];
  oportunidades: string[];
  ameacas: string[];
  publico_alvo_principal: string;
  concorrencia_local: string;
}

interface ProductionRecommendation {
  categoria: string;
  acao: "AUMENTAR" | "MANTER" | "REDUZIR" | "LANCAR";
  justificativa: string;
  prioridade: "ALTA" | "MEDIA" | "BAIXA";
  itens_sugeridos: string[];
  preco_sugerido: number | null;
}

interface OperationalRecommendation {
  area: "MENU" | "PRECO" | "DELIVERY" | "MARKETING" | "HORARIO";
  acao: string;
  justificativa: string;
  impacto_estimado: "ALTO" | "MEDIO" | "BAIXO";
  esforco: "ALTO" | "MEDIO" | "BAIXO";
}

interface Recommendations {
  producao: ProductionRecommendation[];
  operacional: OperationalRecommendation[];
  resumo_executivo: string;
}

const ACTION_COLORS: Record<string, string> = {
  AUMENTAR: "#4caf50",
  MANTER: "#2196f3",
  REDUZIR: "#ff9800",
  LANCAR: "#9c27b0",
};

const PRIORITY_COLORS: Record<string, string> = {
  ALTA: "#f44336",
  MEDIA: "#ff9800",
  BAIXA: "#4caf50",
};

const IMPACT_COLORS: Record<string, string> = {
  ALTO: "#f44336",
  MEDIO: "#ff9800",
  BAIXO: "#4caf50",
};

const EFFORT_COLORS: Record<string, string> = {
  ALTO: "#f44336",
  MEDIO: "#ff9800",
  BAIXO: "#4caf50",
};

const AREA_ICONS: Record<string, string> = {
  MENU: "🍽️",
  PRECO: "💰",
  DELIVERY: "🚚",
  MARKETING: "📢",
  HORARIO: "🕐",
};

export const MarketStudyView: React.FC = () => {
  const auth = EmailAuthService.getInstance();
  const [branchUser, setBranchUser] = useState<BranchUser | null>(null);
  const [branches, setBranches] = useState<Array<{ branchId: string; name: string; slug: string }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [study, setStudy] = useState<MarketStudy | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "analysis" | "production" | "operations">("overview");

  // Parse study data
  const [analysis, setAnalysis] = useState<MarketAnalysis | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendations | null>(null);

  useEffect(() => {
    const user = auth.getBranchUser();
    if (user) {
      setBranchUser(user);
      setSelectedBranchId(user.branchId);
      loadBranches();
      loadStudy();
    }
  }, []);

  const loadBranches = async () => {
    try {
      // In real app, use DeliveryPlatformManager.listBranches()
      // For now, we'll rely on the branch from auth
    } catch (err) {
      console.error("Failed to load branches:", err);
    }
  };

  const loadStudy = async () => {
    if (!selectedBranchId) return;

    setLoading(true);
    setError(null);

    try {
      const token = auth.getAccessToken();
      const response = await fetch(
        `/api/tenant/delivery/branches/${selectedBranchId}/market-study`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.ok) {
        const result = await response.json();
        if (result.success && result.study) {
          setStudy(result.study);
          parseStudyData(result.study);
        }
      }
    } catch (err) {
      console.error("Failed to load study:", err);
    } finally {
      setLoading(false);
    }
  };

  const parseStudyData = (studyData: MarketStudy) => {
    try {
      const parsedAnalysis = JSON.parse(studyData.analysisJson);
      const parsedRecommendations = JSON.parse(studyData.recommendationsJson);
      setAnalysis(parsedAnalysis);
      setRecommendations(parsedRecommendations);
    } catch (err) {
      console.error("Failed to parse study data:", err);
    }
  };

  const handleGenerateStudy = async () => {
    if (!selectedBranchId) return;

    setGenerating(true);
    setError(null);

    try {
      const token = auth.getAccessToken();
      const response = await fetch(
        `/api/tenant/delivery/branches/${selectedBranchId}/generate-recommendations`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();
      if (result.success) {
        // Reload the study
        loadStudy();
      } else {
        setError(result.message || "Erro ao gerar estudo");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido");
    } finally {
      setGenerating(false);
    }
  };

  // Load study when branch changes
  useEffect(() => {
    if (selectedBranchId) {
      loadStudy();
    }
  }, [selectedBranchId]);

  if (!branchUser) {
    return (
      <div style={styles.container}>
        <div style={styles.notAuthenticated}>
          <h2>📊 Estudo de Mercado</h2>
          <p>Faça login como filial para acessar o estudo de mercado</p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.titleSection}>
          <h1 style={styles.title}>📊 Estudo de Mercado</h1>
          <p style={styles.subtitle}>
            Análise de mercado com IA para recomendar o que produzir por filial
          </p>
        </div>

        <div style={styles.headerActions}>
          <div style={styles.branchSelector}>
            <label style={styles.label}>Filial:</label>
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              style={styles.select}
            >
              <option value={branchUser.branchId}>{branchUser.branchName} ({branchUser.branchSlug})</option>
            </select>
          </div>

          <button
            onClick={handleGenerateStudy}
            disabled={generating || loading}
            style={{
              ...styles.generateButton,
              ...(generating ? styles.buttonDisabled : {}),
            }}
          >
            {generating ? "🤖 Gerando..." : "🔄 Gerar Novo Estudo"}
          </button>
        </div>
      </div>

      {error && <div style={styles.error}>{error}</div>}

      {loading && !study && (
        <div style={styles.loading}>Carregando estudo de mercado...</div>
      )}

      {!loading && !study && (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}>📊</div>
          <h3>Nenhum estudo de mercado encontrado</h3>
          <p>Clique em "Gerar Novo Estudo" para criar uma análise com IA para esta filial</p>
          <button onClick={handleGenerateStudy} style={styles.generateButton}>
            🤖 Gerar Primeiro Estudo
          </button>
        </div>
      )}

      {study && !loading && (
        <>
          {/* Study Meta */}
          <div style={styles.meta}>
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Gerado por:</span>
              <span style={styles.metaValue}>{study.generatedBy}</span>
            </div>
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Data:</span>
              <span style={styles.metaValue}>
                {new Date(study.generatedAt).toLocaleString("pt-BR")}
              </span>
            </div>
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Válido até:</span>
              <span style={styles.metaValue}>
                {new Date(study.validUntil).toLocaleString("pt-BR")}
              </span>
            </div>
          </div>

          {/* Tabs */}
          <div style={styles.tabs}>
            <button
              style={{
                ...styles.tab,
                ...(activeTab === "overview" ? styles.tabActive : {}),
              }}
              onClick={() => setActiveTab("overview")}
            >
              Resumo Executivo
            </button>
            <button
              style={{
                ...styles.tab,
                ...(activeTab === "analysis" ? styles.tabActive : {}),
              }}
              onClick={() => setActiveTab("analysis")}
            >
              Análise SWOT
            </button>
            <button
              style={{
                ...styles.tab,
                ...(activeTab === "production" ? styles.tabActive : {}),
              }}
              onClick={() => setActiveTab("production")}
            >
              Recomendações de Produção
            </button>
            <button
              style={{
                ...styles.tab,
                ...(activeTab === "operations" ? styles.tabActive : {}),
              }}
              onClick={() => setActiveTab("operations")}
            >
              Recomendações Operacionais
            </button>
          </div>

          {/* Overview Tab */}
          {activeTab === "overview" && recommendations && (
            <div style={styles.tabContent}>
              <div style={styles.executiveSummary}>
                <h3>📋 Resumo Executivo</h3>
                <p>{recommendations.resumo_executivo}</p>
              </div>

              <div style={styles.keyMetrics}>
                <div style={styles.metricCard}>
                  <div style={styles.metricIcon}>🎯</div>
                  <div>
                    <div style={styles.metricValue}>
                      {recommendations.producao?.filter((r) => r.acao === "AUMENTAR" || r.acao === "LANCAR").length || 0}
                    </div>
                    <div style={styles.metricLabel}>Oportunidades de Crescimento</div>
                  </div>
                </div>
                <div style={styles.metricCard}>
                  <div style={styles.metricIcon}>⚠️</div>
                  <div>
                    <div style={styles.metricValue}>
                      {recommendations.producao?.filter((r) => r.acao === "REDUZIR").length || 0}
                    </div>
                    <div style={styles.metricLabel}>Itens para Reduzir</div>
                  </div>
                </div>
                <div style={styles.metricCard}>
                  <div style={styles.metricIcon}>⚡</div>
                  <div>
                    <div style={styles.metricValue}>
                      {recommendations.operacional?.filter((r) => r.impacto_estimado === "ALTO").length || 0}
                    </div>
                    <div style={styles.metricLabel}>Ações de Alto Impacto</div>
                  </div>
                </div>
                <div style={styles.metricCard}>
                  <div style={styles.metricIcon}>🚀</div>
                  <div>
                    <div style={styles.metricValue}>
                      {recommendations.operacional?.filter((r) => r.esforco === "BAIXO").length || 0}
                    </div>
                    <div style={styles.metricLabel}>Quick Wins (Baixo Esforço)</div>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div style={styles.quickActions}>
                <h3>🚀 Ações Prioritárias</h3>
                <div style={styles.actionList}>
                  {recommendations.operacional
                    ?.filter((r) => r.impacto_estimado === "ALTO" && r.esforco === "BAIXO")
                    .slice(0, 3)
                    .map((rec, index) => (
                      <div key={index} style={styles.actionItem}>
                        <span style={styles.actionIcon}>{AREA_ICONS[rec.area] || "⚡"}</span>
                        <div style={styles.actionText}>{rec.acao}</div>
                        <span
                          style={{
                            ...styles.priorityBadge,
                            background: IMPACT_COLORS[rec.impacto_estimado],
                          }}
                        >
                          {rec.impacto_estimado}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* Analysis Tab */}
          {activeTab === "analysis" && analysis && (
            <div style={styles.tabContent}>
              <div style={styles.swotGrid}>
                <div style={styles.swotCard}>
                  <h3 style={{ ...styles.swotTitle, color: "#4caf50" }}>✅ Pontos Fortes</h3>
                  <ul style={styles.swotList}>
                    {analysis.pontos_fortes.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div style={styles.swotCard}>
                  <h3 style={{ ...styles.swotTitle, color: "#f44336" }}>❌ Pontos Fracos</h3>
                  <ul style={styles.swotList}>
                    {analysis.pontos_fracos.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div style={styles.swotCard}>
                  <h3 style={{ ...styles.swotTitle, color: "#2196f3" }}>🎯 Oportunidades</h3>
                  <ul style={styles.swotList}>
                    {analysis.oportunidades.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div style={styles.swotCard}>
                  <h3 style={{ ...styles.swotTitle, color: "#ff9800" }}>⚠️ Ameaças</h3>
                  <ul style={styles.swotList}>
                    {analysis.ameacas.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div style={styles.analysisDetails}>
                <div style={styles.detailCard}>
                  <h4>📍 Posicionamento Atual</h4>
                  <p>{analysis.posicionamento_atual}</p>
                </div>
                <div style={styles.detailCard}>
                  <h4>👥 Público-Alvo Principal</h4>
                  <p>{analysis.publico_alvo_principal}</p>
                </div>
                <div style={styles.detailCard}>
                  <h4>🏪 Concorrência Local</h4>
                  <p>{analysis.concorrencia_local}</p>
                </div>
              </div>
            </div>
          )}

          {/* Production Recommendations Tab */}
          {activeTab === "production" && recommendations && (
            <div style={styles.tabContent}>
              <h3 style={styles.sectionTitle}>🍽️ Recomendações do Que Produzir</h3>
              <div style={styles.productionList}>
                {recommendations.producao?.map((rec, index) => (
                  <div key={index} style={styles.productionCard}>
                    <div style={styles.productionHeader}>
                      <div>
                        <h4 style={styles.productionCategory}>{rec.categoria}</h4>
                        <span
                          style={{
                            ...styles.actionBadge,
                            background: ACTION_COLORS[rec.acao],
                          }}
                        >
                          {rec.acao}
                        </span>
                      </div>
                      <span
                        style={{
                          ...styles.priorityBadge,
                          background: PRIORITY_COLORS[rec.prioridade],
                        }}
                      >
                        {rec.prioridade}
                      </span>
                    </div>
                    <p style={styles.productionJustification}>{rec.justificativa}</p>
                    {rec.itens_sugeridos?.length > 0 && (
                      <div style={styles.suggestedItems}>
                        <strong>Itens sugeridos:</strong>
                        <ul>
                          {rec.itens_sugeridos.map((item, i) => (
                            <li key={i}>{item} {rec.preco_sugerido && `(R$ ${rec.preco_sugerido.toFixed(2)})`}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Operations Recommendations Tab */}
          {activeTab === "operations" && recommendations && (
            <div style={styles.tabContent}>
              <h3 style={styles.sectionTitle}>⚙️ Recomendações Operacionais</h3>
              <div style={styles.operationsList}>
                {recommendations.operacional?.map((rec, index) => (
                  <div key={index} style={styles.operationCard}>
                    <div style={styles.operationHeader}>
                      <span style={styles.operationIcon}>{AREA_ICONS[rec.area] || "⚙️"}</span>
                      <div style={styles.operationTitle}>
                        <h4>{rec.area}</h4>
                        <p>{rec.acao}</p>
                      </div>
                    </div>
                    <p style={styles.operationJustification}>{rec.justificativa}</p>
                    <div style={styles.operationMeta}>
                      <span
                        style={{
                          ...styles.metaBadge,
                          background: IMPACT_COLORS[rec.impacto_estimado],
                        }}
                      >
                        Impacto: {rec.impacto_estimado}
                      </span>
                      <span
                        style={{
                          ...styles.metaBadge,
                          background: EFFORT_COLORS[rec.esforco],
                        }}
                      >
                        Esforço: {rec.esforco}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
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
  notAuthenticated: {
    textAlign: "center",
    padding: "60px 20px",
    color: "#666",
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
  headerActions: {
    display: "flex",
    alignItems: "flex-end",
    gap: "16px",
    flexWrap: "wrap",
  } as React.CSSProperties,
  branchSelector: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
  } as React.CSSProperties,
  label: {
    fontSize: "13px",
    fontWeight: "500",
    color: "#555",
  } as React.CSSProperties,
  select: {
    padding: "10px 16px",
    border: "1px solid #ddd",
    borderRadius: "8px",
    fontSize: "14px",
    background: "white",
    minWidth: "250px",
  } as React.CSSProperties,
  generateButton: {
    padding: "12px 24px",
    border: "none",
    borderRadius: "8px",
    fontSize: "14px",
    fontWeight: "600",
    background: "linear-gradient(135deg, #9c27b0 0%, #673ab7 100%)",
    color: "white",
    cursor: "pointer",
    transition: "all 0.2s",
  } as React.CSSProperties,
  buttonDisabled: {
    opacity: 0.6,
    cursor: "not-allowed",
  } as React.CSSProperties,
  error: {
    padding: "12px 16px",
    background: "#fff3e0",
    border: "1px solid #ffe0b2",
    borderRadius: "8px",
    color: "#e65100",
    marginBottom: "16px",
  } as React.CSSProperties,
  loading: {
    textAlign: "center",
    padding: "40px",
    color: "#666",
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
  meta: {
    display: "flex",
    gap: "24px",
    padding: "16px 20px",
    background: "#fafafa",
    borderRadius: "12px",
    marginBottom: "20px",
    flexWrap: "wrap",
  } as React.CSSProperties,
  metaItem: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  } as React.CSSProperties,
  metaLabel: {
    fontSize: "11px",
    color: "#888",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  } as React.CSSProperties,
  metaValue: {
    fontSize: "14px",
    fontWeight: "500",
    color: "#333",
  } as React.CSSProperties,
  tabs: {
    display: "flex",
    borderBottom: "2px solid #f0f0f0",
    marginBottom: "20px",
    flexWrap: "wrap",
  } as React.CSSProperties,
  tab: {
    padding: "14px 20px",
    border: "none",
    background: "transparent",
    fontSize: "13px",
    fontWeight: "500",
    color: "#888",
    cursor: "pointer",
    borderBottom: "2px solid transparent",
    marginBottom: "-2px",
    transition: "all 0.2s",
  } as React.CSSProperties,
  tabActive: {
    color: "#9c27b0",
    borderBottomColor: "#9c27b0",
  } as React.CSSProperties,
  tabContent: {
    animation: "fadeIn 0.3s ease",
  } as React.CSSProperties,
  executiveSummary: {
    padding: "20px",
    background: "#fafafa",
    borderRadius: "12px",
    marginBottom: "24px",
  } as React.CSSProperties,
  keyMetrics: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "16px",
    marginBottom: "24px",
  } as React.CSSProperties,
  metricCard: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  metricIcon: {
    fontSize: "28px",
  } as React.CSSProperties,
  metricValue: {
    fontSize: "28px",
    fontWeight: "700",
    color: "#9c27b0",
  } as React.CSSProperties,
  metricLabel: {
    fontSize: "12px",
    color: "#888",
  } as React.CSSProperties,
  quickActions: {
    marginTop: "24px",
  } as React.CSSProperties,
  actionList: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  } as React.CSSProperties,
  actionItem: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    padding: "16px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  actionIcon: {
    fontSize: "24px",
  } as React.CSSProperties,
  actionText: {
    flex: 1,
    fontWeight: "500",
    color: "#333",
  } as React.CSSProperties,
  priorityBadge: {
    padding: "4px 12px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    color: "white",
    textTransform: "uppercase",
  } as React.CSSProperties,
  swotGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
    gap: "16px",
    marginBottom: "24px",
  } as React.CSSProperties,
  swotCard: {
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  swotTitle: {
    margin: "0 0 12px 0",
    fontSize: "14px",
    fontWeight: "600",
  } as React.CSSProperties,
  swotList: {
    margin: 0,
    paddingLeft: "20px",
  } as React.CSSProperties,
  analysisDetails: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
    gap: "16px",
  } as React.CSSProperties,
  detailCard: {
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  sectionTitle: {
    margin: "0 0 20px 0",
    fontSize: "18px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  productionList: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  productionCard: {
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  productionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "12px",
  } as React.CSSProperties,
  productionCategory: {
    margin: "0 0 8px 0",
    fontSize: "16px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  actionBadge: {
    padding: "4px 12px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    color: "white",
    textTransform: "uppercase",
  } as React.CSSProperties,
  productionJustification: {
    margin: "0 0 12px 0",
    color: "#555",
    lineHeight: 1.5,
  } as React.CSSProperties,
  suggestedItems: {
    paddingTop: "12px",
    borderTop: "1px solid #f0f0f0",
    fontSize: "13px",
    color: "#666",
  } as React.CSSProperties,
  operationsList: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  operationCard: {
    padding: "20px",
    background: "white",
    border: "1px solid #e0e0e0",
    borderRadius: "12px",
  } as React.CSSProperties,
  operationHeader: {
    display: "flex",
    alignItems: "flex-start",
    gap: "16px",
    marginBottom: "12px",
  } as React.CSSProperties,
  operationIcon: {
    fontSize: "28px",
  } as React.CSSProperties,
  operationTitle: {
    flex: 1,
  } as React.CSSProperties,
  operationJustification: {
    margin: "0 0 12px 0",
    color: "#555",
    lineHeight: 1.5,
  } as React.CSSProperties,
  operationMeta: {
    display: "flex",
    gap: "12px",
  } as React.CSSProperties,
  metaBadge: {
    padding: "4px 12px",
    borderRadius: "12px",
    fontSize: "11px",
    fontWeight: "600",
    color: "white",
    textTransform: "uppercase",
  } as React.CSSProperties,
};

export default MarketStudyView;