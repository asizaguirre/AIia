import React, { useState } from "react";
import { AppStore, ViewType } from "../../core/state/AppStore";
import { GoogleAuthService } from "../../core/auth/GoogleAuthService";
import { BackConfManager } from "../../core/crypto/BackConfManager";

interface NavbarProps {
  currentView: ViewType;
  isOnline: boolean;
  businessName?: string;
  tenantId?: string;
  userEmail?: string;
  isAdmin?: boolean;
  systemRole?: string; // SUPER_ADMIN, MATRIX, STORE, BRANCH
}

// Navigation items for regular tenant users
const NAV_ITEMS: Array<{
  view: ViewType;
  label: string;
  icon: string;
  description: string;
}> = [
  { view: "orders_kanban",  label: "Pedidos",    icon: "📋", description: "Kanban ao vivo" },
  { view: "delivery_hub",   label: "Delivery",   icon: "🛵", description: "Hub & plataformas" },
  { view: "agents_studio",  label: "Agentes IA", icon: "🤖", description: "n8n & RAG" },
  { view: "import_back_conf", label: "Acesso",   icon: "🔐", description: "Chaves & token" },
];

// Navigation items for Branch (simplified view)
const BRANCH_NAV_ITEMS: Array<{
  view: ViewType;
  label: string;
  icon: string;
  description: string;
}> = [
  { view: "branch_simple", label: "Menu Público", icon: "🍽️", description: "Cardápio público gamificado" },
  { view: "orders_kanban", label: "Pedidos",      icon: "📦", description: "Pedidos ao vivo" },
];

// Navigation items for Matriz role
const MATRIZ_NAV_ITEMS: Array<{
  view: ViewType;
  label: string;
  icon: string;
  description: string;
}> = [
  { view: "matriz_dashboard", label: "Painel Matriz", icon: "🏢", description: "Visão geral da rede" },
  { view: "public_menu_editor", label: "Menu Público", icon: "🍽️", description: "Criar/gerenciar cardápio gamificado" },
];

// Navigation items for SUPER_ADMIN
const SUPER_ADMIN_NAV_ITEMS: Array<{
  view: ViewType;
  label: string;
  icon: string;
  description: string;
}> = [
  { view: "admin_approvals", label: "Administração", icon: "🛡️", description: "Aprovações, infraestrutura e visão global" },
];

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  isOnline,
  businessName,
  tenantId,
  userEmail,
  isAdmin,
  systemRole,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const handleSignOut = () => {
    BackConfManager.clearSession();
    GoogleAuthService.clearCurrentUser();
    AppStore.update({
      googleUser: null,
      tenantSession: null,
      registrationStatus: "NONE",
      pendingProtocol: undefined,
      currentView: "auth",
    });
  };

  return (
    <header className="sticky top-0 z-50 border-b border-slate-100 bg-white shadow-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">

        {/* ── Brand ── */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 shadow-sm shadow-indigo-200">
            <span className="text-sm font-black tracking-tight text-white">Al</span>
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-bold text-slate-900 leading-none">AlEx Grid</p>
            <p className="mt-0.5 text-[10px] font-medium text-slate-400 leading-none">v2.4 · Delivery OS</p>
          </div>

          {/* Status online */}
          <div className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
            isOnline
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}>
            <span className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
            <span className="hidden sm:inline">{isOnline ? "Online" : "Offline"}</span>
          </div>
        </div>

        {/* ── Navegação principal (desktop) ── */}
        {(tenantId || isAdmin) && (
          <nav className="hidden items-center gap-1 md:flex">
            {(() => {
              // Determine navigation items based on system role
              let navItems = NAV_ITEMS;
              if (systemRole === "BRANCH") {
                navItems = BRANCH_NAV_ITEMS;
              } else if (systemRole === "MATRIX") {
                navItems = MATRIZ_NAV_ITEMS;
              } else if (isAdmin || systemRole === "SUPER_ADMIN") {
                navItems = SUPER_ADMIN_NAV_ITEMS;
              }
              return navItems.map((item) => (
                <button
                  key={item.view}
                  onClick={() => AppStore.setView(item.view)}
                  className={`group flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    currentView === item.view
                      ? "bg-indigo-600 text-white shadow-sm shadow-indigo-200"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ));
            })()}
          </nav>
        )}

        {/* ── Área direita: negócio + usuário ── */}
        <div className="flex items-center gap-2">
          {/* Chip do negócio ativo */}
          {businessName && (
            <div className="hidden items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-1.5 lg:flex">
              <div className="flex h-5 w-5 items-center justify-center rounded-lg bg-indigo-600 text-[10px] font-black text-white">
                {businessName.charAt(0).toUpperCase()}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-bold text-slate-900">{businessName}</p>
                <p className="text-[10px] font-mono text-slate-400">{tenantId}</p>
              </div>
            </div>
          )}

          {/* Avatar do usuário */}
          {userEmail ? (
            <div className="relative">
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700 transition hover:bg-indigo-200"
              >
                {userEmail.charAt(0).toUpperCase()}
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-10 z-50 w-52 rounded-2xl border border-slate-100 bg-white py-2 shadow-xl">
                    <div className="border-b border-slate-100 px-4 pb-2">
                      <p className="text-xs font-semibold text-slate-900 truncate">{userEmail}</p>
                      {businessName && (
                        <p className="text-[11px] text-slate-400 truncate">{businessName}</p>
                      )}
                    </div>
                    <button
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <span>→</span> Sair
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              onClick={() => AppStore.setView("auth")}
              className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500 transition"
            >
              Entrar
            </button>
          )}

          {/* Hamburguer mobile */}
          {tenantId && (
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 md:hidden"
              aria-label="Menu"
            >
              ☰
            </button>
          )}
        </div>
      </div>

      {/* ── Menu mobile ── */}
      {menuOpen && (tenantId || isAdmin) && (
        <div className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 md:hidden">
          <div className="grid grid-cols-2 gap-2">
            {(() => {
              let navItems = NAV_ITEMS;
              if (systemRole === "BRANCH") {
                navItems = BRANCH_NAV_ITEMS;
              } else if (systemRole === "MATRIX") {
                navItems = MATRIZ_NAV_ITEMS;
              } else if (isAdmin || systemRole === "SUPER_ADMIN") {
                navItems = SUPER_ADMIN_NAV_ITEMS;
              }
              return navItems.map((item) => (
                <button
                  key={item.view}
                  onClick={() => { AppStore.setView(item.view); setMenuOpen(false); }}
                  className={`flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold transition ${
                    currentView === item.view
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span className="text-base">{item.icon}</span>
                  <div className="text-left leading-tight">
                    <p className="text-xs font-bold">{item.label}</p>
                    <p className={`text-[10px] ${currentView === item.view ? "text-indigo-100" : "text-slate-400"}`}>
                      {item.description}
                    </p>
                  </div>
                </button>
              ));
            })()}
          </div>
        </div>
      )}
    </header>
  );
};
