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

// ── Separação Clara: NEGÓCIO vs CONFIGURAÇÃO ──

const BUSINESS_ITEMS: Array<{ view: ViewType; label: string; icon: string }> = [
  { view: "orders_kanban", label: "Pedidos ao Vivo", icon: "📋" },
  { view: "public_menu_editor", label: "Cardápio & Menu", icon: "🍽️" },
  { view: "agents_studio", label: "Agentes IA", icon: "🤖" },
];

const CONFIG_ITEMS: Array<{ view: ViewType; label: string; icon: string }> = [
  { view: "delivery_hub", label: "Parceiros & Delivery", icon: "🛵" },
  { view: "matriz_dashboard", label: "Filiais & Acessos", icon: "🏪" },
  { view: "import_back_conf", label: "Chaves & Segurança", icon: "🔐" },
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
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const isBusinessView = BUSINESS_ITEMS.some((i) => i.view === currentView);
  const isConfigView = CONFIG_ITEMS.some((i) => i.view === currentView);

  return (
    <header className="sticky top-0 z-50 border-b border-[#E5E5EA] bg-[#FFFFFF]/90 backdrop-blur-md transition-all">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        {/* ── Brand / Logo Apple-Style: Alto Contraste & Legibilidade ── */}
        <div
          className="flex items-center gap-2.5 cursor-pointer select-none group"
          onClick={() => AppStore.setView(isAdmin ? "admin_approvals" : "orders_kanban")}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-[#1D1D1F] to-[#2D2D2F] text-white shadow-sm shadow-black/10 group-hover:scale-105 transition-transform">
            <span className="text-base font-black tracking-tight">A</span>
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-1 leading-none">
              <span className="text-lg font-black tracking-tight text-[#1D1D1F]">AlEx</span>
              <span className="text-lg font-bold tracking-tight text-[#0071E3]">Grid</span>
              <span className="rounded-full bg-[#E5E5EA] px-1.5 py-0.5 text-[9px] font-bold text-[#6E6E73]">
                v2.4
              </span>
            </div>
            <span className="text-[10px] font-medium tracking-tight text-[#86868B] hidden sm:block mt-0.5">
              Intelligent Delivery Platform
            </span>
          </div>
        </div>

        {/* ── Status de Conexão Apple Pill ── */}
        <div className={`hidden sm:flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
          isOnline
            ? "border-[#C8E6C9] bg-[#E8F5E9] text-[#2E7D32]"
            : "border-[#FFCDD2] bg-[#FFEBEE] text-[#C62828]"
        }`}>
          <span className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-[#34C759] animate-pulse" : "bg-[#FF3B30]"}`} />
          <span>{isOnline ? "Conectado" : "Offline"}</span>
        </div>

        {/* ── Navegação Central Apple-Style: NEGÓCIO vs CONFIGURAÇÃO ── */}
        {tenantId && !isAdmin && (
          <nav className="hidden lg:flex items-center gap-1 bg-[#F5F5F7] p-1 rounded-full border border-[#E5E5EA]">
            {/* Bloco NEGÓCIO */}
            <div className="flex items-center gap-0.5 pr-1 border-r border-[#D1D1D6]">
              <span className="text-[10px] font-bold text-[#86868B] uppercase px-2 tracking-wider">
                Negócio
              </span>
              {BUSINESS_ITEMS.map((item) => {
                const active = currentView === item.view;
                return (
                  <button
                    key={item.view}
                    type="button"
                    onClick={() => AppStore.setView(item.view)}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#0071E3] text-white shadow-xs"
                        : "text-[#1D1D1F] hover:bg-[#E5E5EA]/70"
                    }`}
                  >
                    <span>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Bloco CONFIGURAÇÃO */}
            <div className="flex items-center gap-0.5 pl-1">
              <span className="text-[10px] font-bold text-[#86868B] uppercase px-2 tracking-wider">
                Config
              </span>
              {CONFIG_ITEMS.map((item) => {
                const active = currentView === item.view;
                return (
                  <button
                    key={item.view}
                    type="button"
                    onClick={() => AppStore.setView(item.view)}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#1D1D1F] text-white shadow-xs"
                        : "text-[#1D1D1F] hover:bg-[#E5E5EA]/70"
                    }`}
                  >
                    <span>{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
        {isAdmin && (
          <nav className="hidden lg:flex items-center rounded-full border border-indigo-100 bg-indigo-50 p-1">
            <button
              type="button"
              onClick={() => AppStore.setView("admin_approvals")}
              className="rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white"
              aria-current={["admin_approvals", "admin_portal", "system_admin", "super_admin_dashboard"].includes(currentView) ? "page" : undefined}
            >
              🛡️ Administração
            </button>
          </nav>
        )}

        {/* ── Lado Direito: Loja / Usuário Apple ID Chip ── */}
        <div className="flex items-center gap-2">
          {businessName && !isAdmin && (
            <div className="hidden sm:flex items-center gap-2 rounded-full border border-[#E5E5EA] bg-[#F5F5F7] px-3 py-1">
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1D1D1F] text-[10px] font-bold text-white">
                {businessName.charAt(0).toUpperCase()}
              </div>
              <span className="text-xs font-bold text-[#1D1D1F] max-w-[130px] truncate">
                {businessName}
              </span>
            </div>
          )}

          {userEmail ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E5E5EA] text-xs font-bold text-[#1D1D1F] hover:bg-[#D1D1D6] transition"
              >
                {userEmail.charAt(0).toUpperCase()}
              </button>

              {userDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserDropdownOpen(false)} />
                  <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-[#E5E5EA] bg-white p-2 shadow-xl shadow-black/5">
                    <div className="border-b border-[#E5E5EA] px-3 pb-2 pt-1">
                      <p className="text-xs font-bold text-[#1D1D1F] truncate">{userEmail}</p>
                      {businessName && !isAdmin && (
                        <p className="text-[11px] text-[#86868B] truncate mt-0.5">{businessName}</p>
                      )}
                      <span className="mt-1 inline-block rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-bold text-[#6E6E73]">
                        {systemRole || "Operador"}
                      </span>
                    </div>

                    <div className="pt-1">
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => {
                            AppStore.setView("admin_approvals");
                            setUserDropdownOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
                        >
                          🛡️ Administração da Plataforma
                        </button>
                      ) : (
                        <>
                      <button
                        type="button"
                        onClick={() => {
                          AppStore.setView("matriz_dashboard");
                          setUserDropdownOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
                      >
                        🏪 Gestão de Filiais
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          AppStore.setView("delivery_hub");
                          setUserDropdownOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
                      >
                        ⚙️ Configuração de Entrega
                      </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-[#FF3B30] hover:bg-[#FFEBEE]"
                      >
                        Sair da Conta
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => AppStore.setView("auth")}
              className="rounded-full bg-[#0071E3] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#0051B3] transition"
            >
              Entrar
            </button>
          )}

          {/* Botão Mobile */}
          {(tenantId || isAdmin) && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F5F7] text-[#1D1D1F] lg:hidden hover:bg-[#E5E5EA]"
            >
              ☰
            </button>
          )}
        </div>
      </div>

      {/* ── Menu Mobile Apple-Style ── */}
      {mobileMenuOpen && (tenantId || isAdmin) && (
        <div className="border-t border-[#E5E5EA] bg-white px-4 pb-4 pt-3 lg:hidden">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => {
                AppStore.setView("admin_approvals");
                setMobileMenuOpen(false);
              }}
              className="w-full rounded-xl bg-indigo-600 p-3 text-left text-sm font-bold text-white"
            >
              🛡️ Administração da Plataforma
            </button>
          ) : (
            <>
          <div className="mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#86868B] px-1">
              Área de Negócio
            </span>
            <div className="grid grid-cols-2 gap-1.5 mt-1">
              {BUSINESS_ITEMS.map((item) => (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => {
                    AppStore.setView(item.view);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-xs font-bold transition ${
                    currentView === item.view
                      ? "bg-[#0071E3] text-white"
                      : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E5E5EA]"
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#86868B] px-1">
              Configurações
            </span>
            <div className="grid grid-cols-2 gap-1.5 mt-1">
              {CONFIG_ITEMS.map((item) => (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => {
                    AppStore.setView(item.view);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-xs font-bold transition ${
                    currentView === item.view
                      ? "bg-[#1D1D1F] text-white"
                      : "bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E5E5EA]"
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
            </>
          )}
        </div>
      )}
    </header>
  );
};
