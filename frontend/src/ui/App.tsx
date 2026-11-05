import React, { useEffect, useRef, useState } from "react";
import { AppStore, AppState } from "../core/state/AppStore";
import { Navbar } from "./components/Navbar";
import { BottomNav } from "./components/BottomNav";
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
import { DeliveryCatalogView } from "./views/DeliveryCatalogView";
import { BranchPortalLoginView } from "./views/BranchPortalLoginView";
import { EmailAuthService } from "../core/auth/EmailAuthService";
import { ServerSetupView } from "./views/ServerSetupView";
import logoUrl from "../assets/logo.svg";

// ── Helpers de plataforma ─────────────────────────────────────────────────────

type CapWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: Record<string, unknown>;
  };
};

function isNativePlatform(): boolean {
  return (window as CapWindow).Capacitor?.isNativePlatform?.() === true;
}

// Acessa plugin via global Capacitor (injetado pela WebView nativa do Android)
function getCapPlugin<T>(name: string): T | null {
  return ((window as CapWindow).Capacitor?.Plugins?.[name] as T) ?? null;
}

async function initNativePlugins(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    const sb = getCapPlugin<{
      setStyle(o: { style: string }): Promise<void>;
      setBackgroundColor(o: { color: string }): Promise<void>;
    }>("StatusBar");
    if (sb) {
      await sb.setStyle({ style: "DARK" });
      await sb.setBackgroundColor({ color: "#0f172a" });
    }
  } catch { /* silencioso */ }
  try {
    const ss = getCapPlugin<{ hide(o: { fadeOutDuration: number }): Promise<void> }>("SplashScreen");
    if (ss) await ss.hide({ fadeOutDuration: 300 });
  } catch { /* silencioso */ }
}

// ── Hook: detectar mobile ─────────────────────────────────────────────────────

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () => window.innerWidth < 768 || isNativePlatform()
  );
  useEffect(() => {
    if (isNativePlatform()) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return isMobile;
}

// ── Componente principal ──────────────────────────────────────────────────────

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(AppStore.getState());
  const callbackHandled = useRef(false);
  const authorizationCallback = new URLSearchParams(window.location.search);
  const isAuthorizationCallback =
    authorizationCallback.get("delivery_auth_callback") === "1";
  const isMobile = useIsMobile();
  const native = isNativePlatform();

  const activeOrderCount = state.orders.filter(
    (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
  ).length;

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
    void initNativePlugins();
    OfflineStore.init().catch(console.error);
    AppStore.init();
    const unsub = AppStore.subscribe(setState);
    return () => unsub();
  }, [isAuthorizationCallback]);

  useEffect(() => {
    const hash = window.location.hash;
    const path = window.location.pathname;
    if (
      hash === "#admin-portal" ||
      hash === "#/admin-portal" ||
      hash === "#/admin-portal/" ||
      path === "/admin-portal"
    ) {
      AppStore.setView("admin_portal");
    }
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    const path = window.location.pathname;
    if (
      hash === "#system-admin" ||
      hash === "#/system-admin" ||
      hash === "#/system-admin/" ||
      path === "/system-admin"
    ) {
      AppStore.setView("system_admin");
    }
  }, []);

  // Escuta alterações de hash para navegação instantânea em rotas públicas e de filiais
  const [, setHashTick] = useState(0);
  useEffect(() => {
    const handleHash = () => setHashTick((t) => t + 1);
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  // Callback de autorização delivery
  if (isAuthorizationCallback) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-6 text-center font-sans">
        <img src={logoUrl} alt="AlEx Grid" className="h-auto w-64 rounded-2xl shadow-xl shadow-indigo-950/30" />
        <p className="max-w-md rounded-2xl border border-emerald-200 bg-white p-6 text-sm text-slate-700 shadow-sm">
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

  // Rota exclusiva do portal da filial: #/filial/:slug/admin ou #/filial/:slug
  const branchPortalRoute = window.location.hash.match(/^#\/filial\/([a-z0-9-]+)(?:\/(?:admin|login|gerente))?\/?$/i);
  if (branchPortalRoute) {
    return <BranchPortalLoginView slug={branchPortalRoute[1]} />;
  }

  const isLoginView =
    state.currentView === "auth" || state.currentView === "branch_login";

  // Tela de setup do servidor (APK — primeira execução)
  if (state.currentView === "server_setup") {
    return <ServerSetupView />;
  }

  const renderView = () => {
    switch (state.currentView) {
      case "auth":                  return <AuthAndRegistrationView />;
      case "branch_login":          return <BranchLoginView />;
      case "branch_dashboard":      return (
        <BranchDashboardView onLogout={() => { EmailAuthService.getInstance().logout(); AppStore.setView("auth"); }} />
      );
      case "branch_simple":         return (
        <BranchSimpleView onLogout={() => { EmailAuthService.getInstance().logout(); AppStore.setView("auth"); }} />
      );
      case "pending_approval":      return <PendingApprovalView />;
      case "admin_approvals":       return <AdminApprovalsView />;
      case "super_admin_dashboard": return <AdminApprovalsView key={state.currentView} initialTab="infrastructure" />;
      case "admin_portal":
        return <AdminApprovalsView key={state.currentView} />;
      case "system_admin":          return <AdminApprovalsView key={state.currentView} initialTab="infrastructure" />;
      case "matriz_dashboard":      return <MatrizDashboardView systemRole={state.tenantSession?.systemRole} />;
      case "import_back_conf":      return <BackConfImporterView />;
      case "delivery_hub":          return <DeliveryHubView />;
      case "orders_kanban":         return <OrdersKanbanView />;
      case "agents_studio":         return <AgentsStudioView />;
      case "catalog":               return <DeliveryCatalogView />;
      case "public_menu_editor":    return <PublicMenuEditorView />;
      default:                      return <BranchLoginView />;
    }
  };

  // ── Layout Mobile / Nativo ────────────────────────────────────────────────

  if (isMobile || native) {
    const showBottomNav =
      !!state.tenantSession?.tenantId ||
      !!state.googleUser?.isAdmin ||
      EmailAuthService.getInstance().isAuthenticated();

    return (
      <div
        className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-800"
        style={{
          paddingBottom: showBottomNav
            ? "calc(56px + env(safe-area-inset-bottom, 0px))"
            : undefined,
        }}
      >
        {/* Spacer para status bar nativa */}
        {native && (
          <div className="w-full bg-white"
            style={{ height: "env(safe-area-inset-top, 0px)" }} />
        )}

        {!isLoginView && (
          <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur-md">
            <div className="flex items-center">
              <img
                src={logoUrl}
                alt="AlEx Grid"
                className="h-auto w-28 rounded-lg shadow-sm shadow-indigo-950/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${
                state.isOnline ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${state.isOnline ? "bg-emerald-500 animate-pulse" : "bg-red-500"}`} />
                <span>{state.isOnline ? "Online" : "Offline"}</span>
              </div>
              {state.tenantSession?.businessName && (
                <div className="hidden items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50 px-2.5 py-1 sm:flex">
                  <div className="flex h-4 w-4 items-center justify-center rounded bg-indigo-600 text-[9px] font-black text-white">
                    {state.tenantSession.businessName.charAt(0).toUpperCase()}
                  </div>
                  <span className="max-w-[100px] truncate text-xs font-bold text-slate-700">
                    {state.tenantSession.businessName}
                  </span>
                </div>
              )}
            </div>
          </header>
        )}

        {!state.isOnline && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-800">
            📡 Sem conexão — dados em cache disponíveis.
          </div>
        )}

        <main className="flex-1 overflow-x-hidden">{renderView()}</main>

        {showBottomNav && (
          <BottomNav
            currentView={state.currentView}
            systemRole={state.tenantSession?.systemRole}
            activeOrderCount={activeOrderCount}
            isAdmin={state.googleUser?.isAdmin}
          />
        )}
      </div>
    );
  }

  // ── Layout Desktop / Web ──────────────────────────────────────────────────

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-800 selection:bg-indigo-500 selection:text-white">
      {!isLoginView && (
        <Navbar
          currentView={state.currentView}
          isOnline={state.isOnline}
          businessName={state.tenantSession?.businessName}
          tenantId={state.tenantSession?.tenantId}
          userEmail={state.googleUser?.email}
          isAdmin={state.googleUser?.isAdmin}
          systemRole={state.tenantSession?.systemRole}
        />
      )}

      {!state.isOnline && (
        <div className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-800">
          📡 Sem conexão — dados em cache disponíveis. Sincronização e autenticação requerem internet.
        </div>
      )}

      <main className="flex-1 overflow-x-hidden">{renderView()}</main>

      <footer className="border-t border-slate-100 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-[11px] text-slate-400 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span>AlEx Grid v2.4 · PWA offline-first · IA nativa</span>
          </div>
          <span>© 2026 AlEx Platform · Powered by Alam Izaguirre A.I.</span>
        </div>
      </footer>
    </div>
  );
};

export default App;
