/**
 * AppStore.ts — Gerenciador de Estado Reativo e Central do Frontend AlEx Grid
 * 
 * Mantém sincronizados:
 * - Sessão Google do usuário
 * - Status de aprovação do negócio
 * - Sessão ativa do back-conf
 * - Pedidos de entrega em tempo real
 * - Conectividade de rede (Online/Offline)
 */

import { GoogleUserSession, GoogleAuthService } from "../auth/GoogleAuthService";
import { DecryptedTenantSession, BackConfManager } from "../crypto/BackConfManager";
import { DeliveryOrder } from "../../modules/delivery/DeliveryPlatformManager";
import { EmailAuthService } from "../auth/EmailAuthService";
import { ServerConfigStore } from "../config/ServerConfigStore";

export type ViewType =
  | "auth"
  | "branch_login"
  | "branch_dashboard"
  | "branch_simple"           // Simplified branch view (Public Menu + Live Orders)
  | "pending_approval"
  | "admin_approvals"         // SUPER_ADMIN: Matriz approval + global view (legacy)
  | "admin_portal"            // SUPER_ADMIN: Legacy admin portal (approvals)
  | "system_admin"            // SUPER_ADMIN: Infrastructure admin portal (Docker, ports, deploy, backup, metrics)
  | "super_admin_dashboard"   // SUPER_ADMIN: Observability, backup/restore, security, audit
  | "matriz_dashboard"        // Matriz: Store approval, PIN, rate mgmt, menu, agents, inventory
  | "import_back_conf"
  | "delivery_hub"
  | "orders_kanban"
  | "agents_studio"
  | "catalog"
  | "public_menu_editor"      // Public Gamified Menu editor (shared by Branch & Matriz)
  | "server_setup";           // APK: configuração da URL do backend (primeira execução)

export interface AppState {
  currentView: ViewType;
  googleUser: GoogleUserSession | null;
  registrationStatus: "NONE" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  pendingProtocol?: string;
  tenantSession: DecryptedTenantSession | null;
  isOnline: boolean;
  orders: DeliveryOrder[];
}

export type StateListener = (state: AppState) => void;

const ADMIN_VIEWS = new Set<ViewType>([
  "admin_approvals",
  "admin_portal",
  "system_admin",
  "super_admin_dashboard",
]);

export class AppStore {
  private static state: AppState = {
    currentView: "auth",
    googleUser: null,
    registrationStatus: "NONE",
    tenantSession: null,
    isOnline: navigator.onLine,
    orders: [],
  };

  private static listeners: Set<StateListener> = new Set();
  private static initialized = false;

  public static init(): void {
    if (this.initialized) return;
    this.initialized = true;

    // Escuta mudanças de conectividade de rede
    window.addEventListener("online", () => this.update({ isOnline: true }));
    window.addEventListener("offline", () => this.update({ isOnline: false }));

    // Na APK: verificar primeira execução — sem URL configurada vai para server_setup
    ServerConfigStore.isFirstRun().then((firstRun) => {
      if (firstRun) {
        this.update({ currentView: "server_setup" });
        return;
      }
      this.restoreSession();
    }).catch(() => {
      this.restoreSession();
    });
  }

  private static restoreSession(): void {
    const requestedAdminView =
      this.state.currentView === "admin_portal" || this.state.currentView === "system_admin"
        ? this.state.currentView
        : null;

    // Tenta recuperar sessão existente - Branch auth tem prioridade
    const branchUser = EmailAuthService.getInstance().getBranchUser();
    if (branchUser && EmailAuthService.getInstance().isAuthenticated()) {
      this.update({
        currentView: "branch_dashboard",
      });
      return;
    }

    const user = GoogleAuthService.getCurrentUser();
    const session = BackConfManager.getActiveSession();

    if (user?.isAdmin && requestedAdminView) {
      this.update({
        googleUser: user,
        currentView: requestedAdminView,
      });
    } else if (session) {
      this.update({
        googleUser: user,
        tenantSession: session,
        currentView: "orders_kanban",
        registrationStatus: "APPROVED",
      });
    } else if (user) {
      this.update({
        googleUser: user,
        currentView: user.isAdmin ? "admin_approvals" : "pending_approval",
      });
    }
  }

  public static getState(): AppState {
    return { ...this.state };
  }

  public static update(partial: Partial<AppState>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((listener) => {
      try {
        listener(this.state);
      } catch (e) {
        console.error("[AppStore] Erro ao notificar listener:", e);
      }
    });
  }

  public static subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public static setView(view: ViewType): void {
    const nextView = this.state.googleUser?.isAdmin && !ADMIN_VIEWS.has(view)
      ? "admin_approvals"
      : view;
    this.update({ currentView: nextView });
  }

  public static addOrder(order: DeliveryOrder): void {
    const existingIndex = this.state.orders.findIndex((o) => o.order_id === order.order_id);
    let updatedOrders: DeliveryOrder[];

    if (existingIndex >= 0) {
      updatedOrders = [...this.state.orders];
      updatedOrders[existingIndex] = order;
    } else {
      updatedOrders = [order, ...this.state.orders];
    }

    this.update({ orders: updatedOrders });
  }

  public static updateOrderStatus(orderId: string, status: DeliveryOrder["status"]): void {
    const updated = this.state.orders.map((o) =>
      o.order_id === orderId ? { ...o, status } : o
    );
    this.update({ orders: updated });
  }
}
