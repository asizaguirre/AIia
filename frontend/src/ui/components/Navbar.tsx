import React from "react";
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
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  isOnline,
  businessName,
  tenantId,
  userEmail,
  isAdmin,
}) => {
  return (
    <header className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-3 py-3 text-white shadow-md sm:px-6">
      {/* Brand & Status */}
      <div className="flex min-w-0 items-center space-x-3 sm:space-x-4">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-lg tracking-wider text-white shadow">
            AlEx
          </div>
          <div>
            <span className="font-semibold text-slate-100 text-sm tracking-wide">AlEx Grid</span>
            <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
              v2.4.0
            </span>
          </div>
        </div>

        {/* Network Badge */}
        <div
          aria-label={isOnline ? "Online" : "Offline"}
          className="flex shrink-0 items-center space-x-1.5 rounded-full border bg-slate-950/50 px-2.5 py-1 text-xs font-medium"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
            }`}
          />
          <span className={`hidden sm:inline ${isOnline ? "text-emerald-400" : "text-rose-400"}`}>
            {isOnline ? "Online" : "Offline (Local-First)"}
          </span>
        </div>

        {/* Tenant Active Badge */}
        {businessName && (
          <div className="hidden md:flex items-center space-x-2 px-3 py-1 bg-indigo-950/60 border border-indigo-800/80 rounded-lg text-xs">
            <span className="text-indigo-300 font-medium">Negócio:</span>
            <span className="text-white font-semibold">{businessName}</span>
            <span className="text-slate-400 font-mono text-[11px] bg-slate-900 px-1.5 py-0.5 rounded">
              {tenantId}
            </span>
          </div>
        )}
      </div>

      {/* Navigation Links */}
      {tenantId && (
        <nav aria-label="Navegação principal" className="order-3 flex w-full max-w-full items-center space-x-1 overflow-x-auto py-1 md:order-none md:w-auto">
          <button
            onClick={() => AppStore.setView("orders_kanban")}
            className={`shrink-0 rounded-md px-2 py-1.5 text-xs font-medium transition sm:px-3 ${
              currentView === "orders_kanban"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            📋 Pedidos ao Vivo
          </button>
          <button
            onClick={() => AppStore.setView("delivery_hub")}
            className={`shrink-0 rounded-md px-2 py-1.5 text-xs font-medium transition sm:px-3 ${
              currentView === "delivery_hub"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            🛵 Hub de Delivery
          </button>
          <button
            onClick={() => AppStore.setView("agents_studio")}
            className={`shrink-0 rounded-md px-2 py-1.5 text-xs font-medium transition sm:px-3 ${
              currentView === "agents_studio"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            🤖 Agentes n8n
          </button>
          <button
            onClick={() => AppStore.setView("import_back_conf")}
            className={`shrink-0 rounded-md px-2 py-1.5 text-xs font-medium transition sm:px-3 ${
              currentView === "import_back_conf"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            🔐 Chaves & Conf
          </button>
        </nav>
      )}

      {isAdmin && (
        <button
          type="button"
          onClick={() => AppStore.setView("admin_approvals")}
          className={`order-2 shrink-0 rounded-md px-2 py-1.5 text-xs font-medium transition sm:px-3 md:order-none ${
            currentView === "admin_approvals"
              ? "bg-amber-600 text-white"
              : "text-amber-300 hover:bg-slate-800"
          }`}
        >
          Aprovações
        </button>
      )}

      {/* User Session Profile */}
      <div className="order-1 ml-auto flex shrink-0 items-center space-x-3 text-xs md:order-none md:ml-0">
        {userEmail ? (
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 hidden sm:inline">{userEmail}</span>
            <div className="w-7 h-7 rounded-full bg-slate-700 flex items-center justify-center font-bold text-slate-200">
              {userEmail.charAt(0).toUpperCase()}
            </div>
            <button
              type="button"
              onClick={() => {
                BackConfManager.clearSession();
                GoogleAuthService.clearCurrentUser();
                AppStore.update({
                  googleUser: null,
                  tenantSession: null,
                  registrationStatus: "NONE",
                  pendingProtocol: undefined,
                  currentView: "auth",
                });
              }}
              className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              Sair
            </button>
          </div>
        ) : (
          <button
            onClick={() => AppStore.setView("auth")}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded text-white font-medium"
          >
            Entrar com Google
          </button>
        )}
      </div>
    </header>
  );
};
