/**
 * BottomNav.tsx — Navegação mobile-first para APK Android e PWA móvel.
 *
 * Substitui a Navbar horizontal quando rodando como app nativo (Capacitor)
 * ou em viewport estreito (< 768 px).
 * - Haptic feedback via @capacitor/haptics no tap
 * - Badge contador de pedidos ativos
 * - Safe-area padding para notch / home-bar
 * - Suporte a todos os systemRole: STORE, BRANCH, MATRIX, SUPER_ADMIN
 */

import React, { useCallback } from "react";
import { AppStore, ViewType } from "../../core/state/AppStore";

interface BottomNavProps {
  currentView: ViewType;
  systemRole?: string;
  activeOrderCount?: number;
  isAdmin?: boolean;
}

interface NavItem {
  view: ViewType;
  label: string;
  icon: string;
}

const STORE_ITEMS: NavItem[] = [
  { view: "orders_kanban",  label: "Pedidos",  icon: "📋" },
  { view: "delivery_hub",   label: "Delivery", icon: "🛵" },
  { view: "agents_studio",  label: "Agentes",  icon: "🤖" },
  { view: "import_back_conf", label: "Acesso", icon: "🔐" },
];

const BRANCH_ITEMS: NavItem[] = [
  { view: "branch_simple", label: "Menu",    icon: "🍽️" },
  { view: "orders_kanban", label: "Pedidos", icon: "📦" },
  { view: "branch_dashboard", label: "Dashboard", icon: "📊" },
];

const MATRIX_ITEMS: NavItem[] = [
  { view: "matriz_dashboard",  label: "Painel",  icon: "🏢" },
  { view: "public_menu_editor", label: "Menu",   icon: "🍽️" },
  { view: "agents_studio",     label: "Agentes", icon: "🤖" },
];

const ADMIN_ITEMS: NavItem[] = [
  { view: "admin_approvals", label: "Admin", icon: "🛡️" },
];

async function triggerHaptic(): Promise<void> {
  try {
    const cap = (window as Window & {
      Capacitor?: { Plugins?: { Haptics?: { impact(o: { style: string }): Promise<void> } } }
    }).Capacitor;
    await cap?.Plugins?.Haptics?.impact({ style: "LIGHT" });
  } catch {
    // Haptics não disponível em web — silencioso
  }
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentView,
  systemRole,
  activeOrderCount = 0,
  isAdmin = false,
}) => {
  const items: NavItem[] = (() => {
    if (isAdmin || systemRole === "SUPER_ADMIN") return ADMIN_ITEMS;
    if (systemRole === "MATRIX") return MATRIX_ITEMS;
    if (systemRole === "BRANCH") return BRANCH_ITEMS;
    return STORE_ITEMS;
  })();

  const navigate = useCallback((view: ViewType) => {
    void triggerHaptic();
    AppStore.setView(view);
  }, []);

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200 bg-white/95 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur-md"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="flex items-stretch justify-around">
        {items.map((item) => {
          const isActive = currentView === item.view;
          const showBadge =
            item.view === "orders_kanban" && activeOrderCount > 0;

          return (
            <button
              key={item.view}
              type="button"
              onClick={() => navigate(item.view)}
              aria-current={isActive ? "page" : undefined}
              aria-label={item.label}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition-all active:scale-90 ${
                isActive
                  ? "text-indigo-600"
                  : "text-slate-500 hover:text-slate-700"
              }`}
              style={{ minHeight: 56 }}
            >
              {/* Active indicator bar */}
              {isActive && (
                <span className="absolute top-0 left-1/2 h-0.5 w-8 -translate-x-1/2 rounded-full bg-indigo-500" />
              )}

              {/* Icon */}
              <span className={`text-xl leading-none transition-transform ${isActive ? "scale-110" : ""}`}>
                {item.icon}
              </span>

              {/* Label */}
              <span className="leading-none">{item.label}</span>

              {/* Badge contador de pedidos */}
              {showBadge && (
                <span className="absolute right-[calc(50%-18px)] top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-indigo-600 px-1 text-[9px] font-bold text-white shadow">
                  {activeOrderCount > 99 ? "99+" : activeOrderCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
