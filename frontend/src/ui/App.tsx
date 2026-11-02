import React, { useEffect, useRef, useState } from "react";
import { AppStore, AppState } from "../core/state/AppStore";
import { Navbar } from "./components/Navbar";
import { AuthAndRegistrationView } from "./views/AuthAndRegistrationView";
import { BranchLoginView } from "./views/BranchLoginView";
import { BranchDashboardView } from "./views/BranchDashboardView";
import { BranchSimpleView } from "./views/BranchSimpleView";
import { PendingApprovalView } from "./views/PendingApprovalView";
import { BackConfImporterView } from "./views/BackConfImporterView";
import { DeliveryHubView } from "./views/DeliveryHubView";
import { OrdersKanbanView } from "./views/OrdersKanbanView";
import { AgentsStudioView } from "./views/AgentsStudioView";
import { AdminApprovalsView } from "./views/AdminApprovalsView";
import { MatrizDashboardView } from "./views/MatrizDashboardView";
import { OfflineStore } from "../core/offline/OfflineStore";
import { PublicMenuView } from "./views/PublicMenuView";
import { PublicMenuEditorView } from "./views/PublicMenuEditorView";
import { EmailAuthService } from "../core/auth/EmailAuthService";

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(AppStore.getState());
  const callbackHandled = useRef(false);
  const authorizationCallback = new URLSearchParams(window.location.search);
  const isAuthorizationCallback = authorizationCallback.get("delivery_auth_callback") === "1";

  useEffect(() => {
    if (isAuthorizationCallback) {
      if (!callbackHandled.current) {
        callbackHandled.current = true;
        const callbackPayload = {
          type: "delivery-platform-authorization",
          platform: authorizationCallback.get("platform"),
          code: authorizationCallback.get("code"),
          state: authorizationCallback.get("state"),
          error: authorizationCallback.get("error"),
        };
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(callbackPayload, window.location.origin);
        }
        window.history.replaceState(null, "", window.location.pathname);
        window.close();
      }
      return;
    }
    OfflineStore.init().catch(console.error);
    AppStore.init();
    const unsub = AppStore.subscribe(setState);
    return () => unsub();
  }, [isAuthorizationCallback]);

  if (isAuthorizationCallback) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-center font-sans">
        <p className="max-w-md rounded-xl border border-emerald-200 bg-white p-6 text-sm text-slate-700 shadow-sm">
          Retorno da autorização recebido. Esta janela será fechada.
        </p>
      </main>
    );
  }

  // Rota pública: #/menu/:slug
  const publicMenuRoute = window.location.hash.match(/^#\/menu\/([a-z0-9-]+)\/?$/i);
  if (publicMenuRoute) {
    return <PublicMenuView slug={publicMenuRoute[1]} />;
  }

  // Rota Admin Portal (legacy): #/admin-portal — detected in useEffect to avoid render-loop
  useEffect(() => {
    const hash = window.location.hash;
    const path = window.location.pathname;

    if (hash === "#/admin-portal" || hash === "#/admin-portal/" || path === "/admin-portal") {
      AppStore.setView("admin_portal");
    }
  }, []);

  // Rota System Admin (infrastructure portal): #/system-admin — detected in useEffect to avoid render-loop
  useEffect(() => {
    const hash = window.location.hash;
    const path = window.location.pathname;

    if (hash === "#/system-admin" || hash === "#/system-admin/" || path === "/system-admin") {
      AppStore.setView("system_admin");
    }
  }, []);

  const renderView = () => {
    switch (state.currentView) {
      case "auth":                return <AuthAndRegistrationView />;
      case "branch_login":        return <BranchLoginView />;
      case "branch_dashboard":     return <BranchDashboardView onLogout={() => { EmailAuthService.getInstance().logout(); AppStore.setView("auth"); }} />;
      case "branch_simple":        return <BranchSimpleView onLogout={() => { EmailAuthService.getInstance().logout(); AppStore.setView("auth"); }} />;
      case "pending_approval":     return <PendingApprovalView />;
      case "admin_approvals":      return <AdminApprovalsView />;
      case "super_admin_dashboard": return <AdminApprovalsView key={state.currentView} initialTab="administration" initialAdminSection="global" />;
      case "admin_portal":
      case "system_admin":         return <AdminApprovalsView key={state.currentView} initialTab="administration" />;
      case "matriz_dashboard":     return <MatrizDashboardView systemRole={state.tenantSession?.systemRole} />;
      case "import_back_conf":     return <BackConfImporterView />;
      case "delivery_hub":         return <DeliveryHubView />;
      case "orders_kanban":        return <OrdersKanbanView />;
      case "agents_studio":        return <AgentsStudioView />;
      case "public_menu_editor":   return <PublicMenuEditorView />;
      default:                     return <BranchLoginView />;
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-800 selection:bg-indigo-500 selection:text-white">
      <Navbar
        currentView={state.currentView}
        isOnline={state.isOnline}
        businessName={state.tenantSession?.businessName}
        tenantId={state.tenantSession?.tenantId}
        userEmail={state.googleUser?.email}
        isAdmin={state.googleUser?.isAdmin}
        systemRole={state.tenantSession?.systemRole}
      />

      {!state.isOnline && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-800">
          📡 Sem conexão — dados em cache disponíveis. Sincronização e autenticação requerem internet.
        </div>
      )}

      <main className="flex-1 overflow-x-hidden">
        {renderView()}
      </main>

      <footer className="border-t border-slate-100 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-[11px] text-slate-400 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>AlEx Grid v2.4 · PWA offline-first · IA nativa</span>
          </div>
          {/* Branding central */}
          <div className="flex items-center gap-1.5 rounded-full border border-slate-100 bg-gradient-to-r from-slate-50 to-indigo-50 px-3 py-1">
            <span className="text-[10px] text-slate-400">Powered by</span>
            <span className="font-bold text-slate-700 tracking-tight">Alam Izaguirre</span>
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[8px] font-black text-white">AI</span>
          </div>
          <span>© 2026 AlEx Platform</span>
        </div>
      </footer>
    </div>
  );
};

export default App;
