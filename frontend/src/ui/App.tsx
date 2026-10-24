import React, { useEffect, useState } from "react";
import { AppStore, AppState } from "../core/state/AppStore";
import { Navbar } from "./components/Navbar";
import { AuthAndRegistrationView } from "./views/AuthAndRegistrationView";
import { PendingApprovalView } from "./views/PendingApprovalView";
import { BackConfImporterView } from "./views/BackConfImporterView";
import { DeliveryHubView } from "./views/DeliveryHubView";
import { OrdersKanbanView } from "./views/OrdersKanbanView";
import { AgentsStudioView } from "./views/AgentsStudioView";
import { AdminApprovalsView } from "./views/AdminApprovalsView";
import { OfflineStore } from "../core/offline/OfflineStore";
import { PublicMenuView } from "./views/PublicMenuView";

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(AppStore.getState());

  useEffect(() => {
    // Inicializa banco de dados local OfflineStore e AppStore
    OfflineStore.init().catch(console.error);
    AppStore.init();

    const unsub = AppStore.subscribe(setState);
    return () => unsub();
  }, []);

  const publicMenuRoute = window.location.hash.match(/^#\/menu\/([a-z0-9-]+)\/?$/i);
  if (publicMenuRoute) {
    return <PublicMenuView slug={publicMenuRoute[1]} />;
  }

  const renderCurrentView = () => {
    switch (state.currentView) {
      case "auth":
        return <AuthAndRegistrationView />;
      case "pending_approval":
        return <PendingApprovalView />;
      case "admin_approvals":
        return <AdminApprovalsView />;
      case "import_back_conf":
        return <BackConfImporterView />;
      case "delivery_hub":
        return <DeliveryHubView />;
      case "orders_kanban":
        return <OrdersKanbanView />;
      case "agents_studio":
        return <AgentsStudioView />;
      default:
        return <OrdersKanbanView />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans selection:bg-indigo-600 selection:text-white">
      {/* Barra de Navegação */}
      <Navbar
        currentView={state.currentView}
        isOnline={state.isOnline}
        businessName={state.tenantSession?.businessName}
        tenantId={state.tenantSession?.tenantId}
        userEmail={state.googleUser?.email}
        isAdmin={state.googleUser?.isAdmin}
      />

      {/* Alerta de Desconexão Offline-First */}
      {!state.isOnline && (
        <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs text-amber-900 font-medium">
          📡 Offline: telas instaladas e o último snapshot cifrado de pedidos permanecem disponíveis. Autenticação, gravações e sincronização exigem conexão.
        </div>
      )}

      {/* Conteúdo Principal Dinâmico */}
      <main className="flex-1 overflow-x-hidden">
        {renderCurrentView()}
      </main>

      {/* Rodapé Seguro */}
      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-center text-[12px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2 shadow-inner">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
          <span className="font-medium text-slate-600">Frontend independente · PWA offline-first · AlEx API 2.4</span>
        </div>
        <div className="text-slate-500">
          Plataforma Multi-Tenant AlEx Grid &copy; 2026 — Integração contínua e RAG nativo
        </div>
      </footer>
    </div>
  );
};

export default App;
