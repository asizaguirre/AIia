/**
 * GamificationDisplay.tsx — React component showing XP bar, level, achievements, streak, rewards.
 * Displays user's gamification profile with progress visualization.
 */

import React, { useState, useEffect } from "react";
import { EmailAuthService } from "../../core/auth/EmailAuthService";

interface GamificationProfile {
  userId: string;
  email: string;
  branchId: string;
  branchName: string;
  totalXp: number;
  currentLevel: number;
  currentStreak: number;
  longestStreak: number;
  lastActivityDate: string;
  updatedAt: string;
  achievements: Array<{
    achievementId: string;
    name: string;
    description: string;
    category: string;
    earned: boolean;
    earnedAt?: string;
    xpReward: number;
    progressPercent: number;
  }>;
  rewards: Array<{
    rewardId: string;
    name: string;
    description: string;
    rewardType: string;
    costXp: number;
    stock: number | null;
    claimed: boolean;
  }>;
}

interface AchievementProgress {
  achievementId: string;
  achievementName: string;
  description: string;
  icon: string;
  currentProgress: number;
  targetProgress: number;
  isCompleted: boolean;
  completedAt?: string;
  xpReward: number;
}

interface AvailableReward {
  rewardId: string;
  name: string;
  description: string;
  icon: string;
  xpCost: number;
  category: string;
  isClaimed: boolean;
  claimedAt?: string;
}

interface GamificationDisplayProps {
  className?: string;
  compact?: boolean;
  showAchievements?: boolean;
  showRewards?: boolean;
  showLeaderboard?: boolean;
}

interface LeaderboardEntry {
  userId: string;
  email: string;
  branchId: string;
  branchName: string;
  totalXp: number;
  currentLevel: number;
  currentStreak: number;
  longestStreak: number;
  tenantId: string;
  tenantRank: number;
  branchRank: number;
}

const LEVEL_COLORS = [
  "#9e9e9e", // 1-2 Bronze
  "#cd7f32", // 3-4 Bronze+
  "#c0c0c0", // 5-6 Silver
  "#ffd700", // 7-8 Gold
  "#ff8c00", // 9-10 Gold+
  "#e91e63", // 11-12 Platinum
  "#9c27b0", // 13-14 Diamond
  "#673ab7", // 15+ Master
];

const CATEGORY_ICONS: Record<string, string> = {
  DELIVERY: "🚚",
  SALES: "💰",
  ENGAGEMENT: "💬",
  VOICE: "🎙️",
  STREAK: "🔥",
};

const REWARD_TYPE_ICONS: Record<string, string> = {
  DISCOUNT_COUPON: "🎫",
  FREE_DELIVERY: "🚚",
  PRIORITY_SUPPORT: "⚡",
  MERCHANDISE: "🎁",
  CUSTOM: "⭐",
};

export const GamificationDisplay: React.FC<GamificationDisplayProps> = ({
  className = "",
  compact = false,
  showAchievements = true,
  showRewards = true,
  showLeaderboard = false,
}) => {
  const [profile, setProfile] = useState<GamificationProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "achievements" | "rewards" | "leaderboard">("overview");
  const auth = EmailAuthService.getInstance();

  // Fetch profile on mount
  useEffect(() => {
    const fetchProfile = async () => {
      if (!auth.isAuthenticated()) {
        setLoading(false);
        return;
      }

      try {
        const result = await auth.getProfile();
        if (result.success && result.user) {
          // The backend returns the full profile in the getProfile endpoint
          // For now, we'll use a mock or fetch from gamification endpoint
          // In real implementation, call the gamification profile endpoint
        }
      } catch (error) {
        console.error("Failed to fetch profile:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  // Calculate XP progress
  const getXpProgress = (level: number, totalXp: number) => {
    const currentLevelThreshold = getLevelThreshold(level);
    const nextLevelThreshold = getLevelThreshold(level + 1);
    const progress = ((totalXp - currentLevelThreshold) / (nextLevelThreshold - currentLevelThreshold)) * 100;
    return Math.min(Math.max(progress, 0), 100);
  };

  const getLevelThreshold = (level: number): number => {
    const thresholds = [0, 100, 250, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 128000, 256000, 512000, 1024000];
    return thresholds[Math.min(level - 1, thresholds.length - 1)];
  };

  const getLevelColor = (level: number): string => {
    const index = Math.min(Math.floor((level - 1) / 2), LEVEL_COLORS.length - 1);
    return LEVEL_COLORS[index];
  };

  const getLevelName = (level: number): string => {
    if (level <= 2) return "Novato";
    if (level <= 4) return "Aprendiz";
    if (level <= 6) return "Experiente";
    if (level <= 8) return "Especialista";
    if (level <= 10) return "Mestre";
    if (level <= 12) return "Grão-Mestre";
    if (level <= 14) return "Lenda";
    return "Supremo";
  };

  const formatXP = (xp: number): string => {
    if (xp >= 1000000) return (xp / 1000000).toFixed(1) + "M";
    if (xp >= 1000) return (xp / 1000).toFixed(1) + "K";
    return xp.toString();
  };

  if (loading) {
    return (
      <div className={`gamification-display ${className}`} style={styles.container}>
        <div style={styles.loading}>Carregando perfil...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className={`gamification-display ${className}`} style={styles.container}>
        <div style={styles.notAuthenticated}>
          <div style={styles.loginPrompt}>Faça login para ver seu progresso</div>
        </div>
      </div>
    );
  }

  const currentLevel = profile.currentLevel;
  const xpProgress = getXpProgress(currentLevel, profile.totalXp);
  const nextLevelXp = getLevelThreshold(currentLevel + 1);
  const currentLevelXp = getLevelThreshold(currentLevel);
  const xpInCurrentLevel = profile.totalXp - currentLevelXp;
  const xpNeededForNext = nextLevelXp - currentLevelXp;

  return (
    <div className={`gamification-display ${className}`} style={styles.container}>

      {/* Header with Level & XP */}
      <div style={styles.header}>
        <div style={styles.levelSection}>
          <div
            style={{
              ...styles.levelBadge,
              background: getLevelColor(currentLevel),
            }}
          >
            <span style={styles.levelNumber}>{currentLevel}</span>
            <span style={styles.levelLabel}>NÍVEL</span>
          </div>
          <div style={styles.levelInfo}>
            <div style={styles.levelName}>{getLevelName(currentLevel)}</div>
            <div style={styles.xpText}>
              {formatXP(xpInCurrentLevel)} / {formatXP(xpNeededForNext)} XP
            </div>
          </div>
        </div>

        <div style={styles.xpBarContainer}>
          <div style={styles.xpBarBackground}>
            <div
              style={{
                ...styles.xpBarFill,
                width: `${xpProgress}%`,
                background: getLevelColor(currentLevel),
              }}
            />
          </div>
          <div style={styles.totalXp}>
            Total: <strong>{formatXP(profile.totalXp)} XP</strong>
          </div>
        </div>
      </div>

      {/* Streak Display */}
      <div style={styles.streakSection}>
        <div style={styles.streakCard}>
          <span style={styles.streakIcon}>🔥</span>
          <div>
            <div style={styles.streakValue}>{profile.currentStreak}</div>
            <div style={styles.streakLabel}>Dias Seguidos</div>
          </div>
        </div>
        <div style={styles.streakCard}>
          <span style={styles.streakIcon}>🏆</span>
          <div>
            <div style={styles.streakValue}>{profile.longestStreak}</div>
            <div style={styles.streakLabel}>Maior Sequência</div>
          </div>
        </div>
        <div style={styles.streakCard}>
          <span style={styles.streakIcon}>📅</span>
          <div>
            <div style={styles.streakValue}>
              {profile.lastActivityDate
                ? new Date(profile.lastActivityDate).toLocaleDateString("pt-BR")
                : "Nunca"}
            </div>
            <div style={styles.streakLabel}>Última Atividade</div>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      {!compact && (
        <div style={styles.tabNav}>
          <button
            style={{
              ...styles.tabButton,
              ...(activeTab === "overview" ? styles.tabButtonActive : {}),
            }}
            onClick={() => setActiveTab("overview")}
          >
            Visão Geral
          </button>
          {showAchievements && (
            <button
              style={{
                ...styles.tabButton,
                ...(activeTab === "achievements" ? styles.tabButtonActive : {}),
              }}
              onClick={() => setActiveTab("achievements")}
            >
              Conquistas {profile.achievements.filter((a: { earned: boolean }) => a.earned).length > 0 && (
                <span style={styles.badge}>{profile.achievements.filter((a: { earned: boolean }) => a.earned).length}</span>
              )}
            </button>
          )}
          {showRewards && (
            <button
              style={{
                ...styles.tabButton,
                ...(activeTab === "rewards" ? styles.tabButtonActive : {}),
              }}
              onClick={() => setActiveTab("rewards")}
            >
              Recompensas
            </button>
          )}
          {showLeaderboard && (
            <button
              style={{
                ...styles.tabButton,
                ...(activeTab === "leaderboard" ? styles.tabButtonActive : {}),
              }}
              onClick={() => setActiveTab("leaderboard")}
            >
              Ranking
            </button>
          )}
        </div>
      )}

      {/* Tab Content */}
      <div style={styles.tabContent}>
        {activeTab === "overview" && (
          <div style={styles.overviewContent}>
            <div style={styles.sectionTitle}>
              <span>📊</span> Resumo da Atividade
            </div>
            <div style={styles.statsGrid}>
              <div style={styles.statCard}>
                <div style={styles.statValue}>{profile.achievements.filter((a: { earned: boolean }) => a.earned).length}</div>
                <div style={styles.statLabel}>Conquistas Desbloqueadas</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statValue}>
                  {profile.achievements.reduce((sum: number, a: { earned: boolean; xpReward: number }) => sum + (a.earned ? a.xpReward : 0), 0)}
                </div>
                <div style={styles.statLabel}>XP de Conquistas</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statValue}>
                  {getLevelThreshold(currentLevel + 1) - profile.totalXp > 0
                    ? formatXP(getLevelThreshold(currentLevel + 1) - profile.totalXp)
                    : "MÁX"}
                </div>
                <div style={styles.statLabel}>XP para Próximo Nível</div>
              </div>
            </div>

            {/* Recent Achievements */}
            {profile.achievements.filter((a: { earned: boolean }) => a.earned).length > 0 && (
              <div style={styles.sectionTitle}>
                <span>🏅</span> Conquistas Recentes
              </div>
            )}
            <div style={styles.achievementsList}>
              {profile.achievements
                .filter((a: { earned: boolean }) => a.earned)
                .slice(0, 5)
                .map((achievement: { achievementId: string; name: string; description: string; category: string; xpReward: number }) => (
                  <div key={achievement.achievementId} style={styles.achievementItem}>
                    <span style={styles.achievementIcon}>
                      {CATEGORY_ICONS[achievement.category] || "🏆"}
                    </span>
                    <div style={styles.achievementInfo}>
                      <div style={styles.achievementName}>{achievement.name}</div>
                      <div style={styles.achievementDesc}>{achievement.description}</div>
                    </div>
                    <div style={styles.achievementXP}>+{achievement.xpReward} XP</div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {activeTab === "achievements" && showAchievements && (
          <div style={styles.achievementsContent}>
            <div style={styles.sectionTitle}>
              <span>🏆</span> Todas as Conquistas
            </div>
            <div style={styles.achievementsGrid}>
              {profile.achievements.map((achievement: { achievementId: string; name: string; description: string; category: string; earned: boolean; earnedAt?: string; xpReward: number; progressPercent: number }) => (
                <div
                  key={achievement.achievementId}
                  style={{
                    ...styles.achievementCard,
                    opacity: achievement.earned ? 1 : 0.5,
                    borderColor: achievement.earned ? getLevelColor(currentLevel) : "#e0e0e0",
                  }}
                >
                  <div style={styles.achievementCardIcon}>
                    {CATEGORY_ICONS[achievement.category] || "🏆"}
                  </div>
                  <div style={styles.achievementCardName}>{achievement.name}</div>
                  <div style={styles.achievementCardDesc}>{achievement.description}</div>
                  <div style={styles.achievementCardMeta}>
                    <span style={styles.achievementCategory}>{achievement.category}</span>
                    <span style={styles.achievementXP}>+{achievement.xpReward} XP</span>
                  </div>
                  {achievement.earned && (
                    <div style={styles.achievementEarned}>
                      ✓ Desbloqueada {achievement.earnedAt && new Date(achievement.earnedAt).toLocaleDateString("pt-BR")}
                    </div>
                  )}
                  {!achievement.earned && (
                    <div style={styles.achievementProgress}>
                      <div
                        style={{
                          ...styles.progressBar,
                          width: `${achievement.progressPercent}%`,
                        }}
                      />
                      <span style={styles.progressText}>{achievement.progressPercent}%</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "rewards" && showRewards && (
          <div style={styles.rewardsContent}>
            <div style={styles.sectionTitle}>
              <span>🎁</span> Recompensas Disponíveis
            </div>
            <div style={styles.rewardsGrid}>
              {profile.rewards.map((reward: { rewardId: string; name: string; description: string; rewardType: string; costXp: number; stock: number | null; claimed: boolean }) => (
                <div key={reward.rewardId} style={styles.rewardCard}>
                  <div style={styles.rewardIcon}>
                    {REWARD_TYPE_ICONS[reward.rewardType] || "⭐"}
                  </div>
                  <div style={styles.rewardName}>{reward.name}</div>
                  <div style={styles.rewardDesc}>{reward.description}</div>
                  <div style={styles.rewardCost}>
                    <span style={styles.rewardXP}>💎 {reward.costXp} XP</span>
                    {reward.stock !== null && reward.stock > 0 && (
                      <span style={styles.rewardStock}>Estoque: {reward.stock}</span>
                    )}
                  </div>
                  <button
                    style={{
                      ...styles.claimButton,
                      opacity: profile.totalXp >= reward.costXp && !reward.claimed ? 1 : 0.5,
                      cursor: profile.totalXp >= reward.costXp && !reward.claimed ? "pointer" : "not-allowed",
                    }}
                    onClick={() => claimReward(reward.rewardId)}
                    disabled={profile.totalXp < reward.costXp || reward.claimed}
                  >
                    {reward.claimed ? "✓ Resgatado" : "Resgatar"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "leaderboard" && showLeaderboard && (
          <div style={styles.leaderboardContent}>
            <div style={styles.sectionTitle}>
              <span>🏆</span> Ranking
            </div>
            <div style={styles.leaderboardList}>
              {leaderboard.length === 0 ? (
                <div style={styles.emptyLeaderboard}>Carregando ranking...</div>
              ) : (
                leaderboard.map((entry, index) => (
                  <div key={entry.userId} style={styles.leaderboardItem}>
                    <div style={styles.rank}>{index + 1}º</div>
                    <div style={styles.leaderboardInfo}>
                      <div style={styles.leaderboardName}>{entry.email.split("@")[0]}</div>
                      <div style={styles.leaderboardBranch}>{entry.branchName}</div>
                    </div>
                    <div style={styles.leaderboardStats}>
                      <div>
                        <span style={styles.leaderboardXP}>{formatXP(entry.totalXp)} XP</span>
                        <span style={styles.leaderboardLevel}>Nv. {entry.currentLevel}</span>
                      </div>
                      <div style={styles.leaderboardStreak}>🔥 {entry.currentStreak}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const claimReward = async (rewardId: string) => {
    // In real implementation, call the claim-reward endpoint
    console.log("Claim reward:", rewardId);
    alert("Funcionalidade de resgate será implementada na integração com backend");
  };
};

const styles = {
  container: {
    border: "1px solid #e0e0e0",
    borderRadius: "16px",
    background: "#fff",
    fontFamily: "system-ui, -apple-system, sans-serif",
    overflow: "hidden",
    maxWidth: "100%",
  } as React.CSSProperties,
  loading: {
    padding: "40px",
    textAlign: "center",
    color: "#666",
  } as React.CSSProperties,
  notAuthenticated: {
    padding: "40px",
    textAlign: "center",
  } as React.CSSProperties,
  loginPrompt: {
    color: "#999",
  } as React.CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "20px 24px",
    borderBottom: "1px solid #f0f0f0",
    gap: "24px",
    flexWrap: "wrap",
  } as React.CSSProperties,
  levelSection: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
  } as React.CSSProperties,
  levelBadge: {
    width: "64px",
    height: "64px",
    borderRadius: "16px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    color: "white",
    boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
  } as React.CSSProperties,
  levelNumber: {
    fontSize: "24px",
    fontWeight: "800",
    lineHeight: 1,
  } as React.CSSProperties,
  levelLabel: {
    fontSize: "10px",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
    opacity: 0.9,
  } as React.CSSProperties,
  levelInfo: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  } as React.CSSProperties,
  levelName: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  xpText: {
    fontSize: "12px",
    color: "#666",
  } as React.CSSProperties,
  xpBarContainer: {
    flex: 1,
    minWidth: "200px",
  } as React.CSSProperties,
  xpBarBackground: {
    height: "8px",
    background: "#f0f0f0",
    borderRadius: "4px",
    overflow: "hidden",
  } as React.CSSProperties,
  xpBarFill: {
    height: "100%",
    borderRadius: "4px",
    transition: "width 0.5s ease",
  } as React.CSSProperties,
  totalXp: {
    marginTop: "8px",
    fontSize: "12px",
    color: "#666",
  } as React.CSSProperties,
  streakSection: {
    display: "flex",
    justifyContent: "space-around",
    padding: "16px 24px",
    borderBottom: "1px solid #f0f0f0",
    background: "#fafafa",
  } as React.CSSProperties,
  streakCard: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "4px",
  } as React.CSSProperties,
  streakIcon: {
    fontSize: "20px",
  } as React.CSSProperties,
  streakValue: {
    fontSize: "24px",
    fontWeight: "700",
    color: "#333",
  } as React.CSSProperties,
  streakLabel: {
    fontSize: "11px",
    color: "#888",
    textAlign: "center",
  } as React.CSSProperties,
  tabNav: {
    display: "flex",
    padding: "0 16px",
    borderBottom: "1px solid #f0f0f0",
    overflowX: "auto",
    gap: "4px",
  } as React.CSSProperties,
  tabButton: {
    padding: "12px 20px",
    border: "none",
    background: "transparent",
    fontSize: "13px",
    fontWeight: "500",
    color: "#888",
    cursor: "pointer",
    borderBottom: "2px solid transparent",
    transition: "all 0.2s",
    whiteSpace: "nowrap",
  } as React.CSSProperties,
  tabButtonActive: {
    color: "#667eea",
    borderBottomColor: "#667eea",
  } as React.CSSProperties,
  badge: {
    marginLeft: "6px",
    padding: "2px 6px",
    borderRadius: "10px",
    background: "#667eea",
    color: "white",
    fontSize: "10px",
    fontWeight: "600",
  } as React.CSSProperties,
  tabContent: {
    padding: "20px 24px",
  } as React.CSSProperties,
  overviewContent: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
  } as React.CSSProperties,
  sectionTitle: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontSize: "16px",
    fontWeight: "600",
    color: "#333",
    marginBottom: "12px",
  } as React.CSSProperties,
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
    gap: "12px",
  } as React.CSSProperties,
  statCard: {
    padding: "16px",
    background: "#fafafa",
    borderRadius: "12px",
    textAlign: "center",
  } as React.CSSProperties,
  statValue: {
    fontSize: "24px",
    fontWeight: "700",
    color: "#667eea",
  } as React.CSSProperties,
  statLabel: {
    fontSize: "11px",
    color: "#888",
    marginTop: "4px",
  } as React.CSSProperties,
  achievementsList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  } as React.CSSProperties,
  achievementItem: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "12px",
    background: "#fafafa",
    borderRadius: "10px",
  } as React.CSSProperties,
  achievementIcon: {
    fontSize: "24px",
  } as React.CSSProperties,
  achievementInfo: {
    flex: 1,
  } as React.CSSProperties,
  achievementName: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  achievementDesc: {
    fontSize: "12px",
    color: "#888",
  } as React.CSSProperties,
  achievementXP: {
    fontSize: "12px",
    fontWeight: "600",
    color: "#667eea",
  } as React.CSSProperties,
  achievementsContent: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  achievementsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
    gap: "16px",
  } as React.CSSProperties,
  achievementCard: {
    padding: "20px",
    border: "2px solid",
    borderRadius: "16px",
    textAlign: "center",
    transition: "all 0.2s",
  } as React.CSSProperties,
  achievementCardIcon: {
    fontSize: "36px",
    marginBottom: "12px",
  } as React.CSSProperties,
  achievementCardName: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#333",
    marginBottom: "8px",
  } as React.CSSProperties,
  achievementCardDesc: {
    fontSize: "12px",
    color: "#888",
    marginBottom: "12px",
  } as React.CSSProperties,
  achievementCardMeta: {
    display: "flex",
    justifyContent: "center",
    gap: "12px",
    fontSize: "11px",
    color: "#888",
  } as React.CSSProperties,
  achievementCategory: {
    textTransform: "capitalize",
  } as React.CSSProperties,
  achievementEarned: {
    marginTop: "12px",
    paddingTop: "12px",
    borderTop: "1px solid #eee",
    fontSize: "11px",
    color: "#4caf50",
    fontWeight: "500",
  } as React.CSSProperties,
  achievementProgress: {
    marginTop: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
  } as React.CSSProperties,
  progressBar: {
    height: "6px",
    background: "#667eea",
    borderRadius: "3px",
    width: "60px",
  } as React.CSSProperties,
  progressText: {
    fontSize: "11px",
    color: "#888",
  } as React.CSSProperties,
  rewardsContent: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  rewardsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
    gap: "16px",
  } as React.CSSProperties,
  rewardCard: {
    padding: "20px",
    border: "1px solid #e0e0e0",
    borderRadius: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    background: "#fafafa",
  } as React.CSSProperties,
  rewardIcon: {
    fontSize: "32px",
    textAlign: "center",
  } as React.CSSProperties,
  rewardName: {
    fontSize: "15px",
    fontWeight: "600",
    color: "#333",
    textAlign: "center",
  } as React.CSSProperties,
  rewardDesc: {
    fontSize: "12px",
    color: "#888",
    textAlign: "center",
  } as React.CSSProperties,
  rewardCost: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: "8px",
    borderTop: "1px solid #eee",
  } as React.CSSProperties,
  rewardXP: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#667eea",
  } as React.CSSProperties,
  rewardStock: {
    fontSize: "11px",
    color: "#888",
  } as React.CSSProperties,
  claimButton: {
    padding: "12px",
    border: "none",
    borderRadius: "10px",
    fontSize: "13px",
    fontWeight: "600",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    transition: "all 0.2s",
  } as React.CSSProperties,
  leaderboardContent: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as React.CSSProperties,
  leaderboardList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  } as React.CSSProperties,
  emptyLeaderboard: {
    textAlign: "center",
    padding: "40px",
    color: "#999",
  } as React.CSSProperties,
  leaderboardItem: {
    display: "flex",
    alignItems: "center",
    gap: "16px",
    padding: "12px 16px",
    background: "#fafafa",
    borderRadius: "12px",
  } as React.CSSProperties,
  rank: {
    width: "32px",
    height: "32px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: "700",
    fontSize: "14px",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
  } as React.CSSProperties,
  leaderboardInfo: {
    flex: 1,
  } as React.CSSProperties,
  leaderboardName: {
    fontWeight: "600",
    color: "#333",
  } as React.CSSProperties,
  leaderboardBranch: {
    fontSize: "12px",
    color: "#888",
  } as React.CSSProperties,
  leaderboardStats: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "4px",
  } as React.CSSProperties,
  leaderboardXP: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#667eea",
  } as React.CSSProperties,
  leaderboardLevel: {
    fontSize: "11px",
    color: "#888",
  } as React.CSSProperties,
  leaderboardStreak: {
    fontSize: "13px",
    fontWeight: "500",
  } as React.CSSProperties,
};

export default GamificationDisplay;