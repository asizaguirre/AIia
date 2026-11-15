import { useState } from "react";
import AdminAccessView from "./AdminAccessView";
import AdminDeployView from "./AdminDeployView";
import AdminPortalView from "./AdminPortalView";
import BranchManagementView from "./BranchManagementView";

type AdminTab = "access" | "infrastructure" | "operations" | "branches";

interface AdminApprovalsViewProps {
  initialTab?: AdminTab;
}

const TABS: Array<{ id: AdminTab; label: string; icon: string }> = [
  { id: "access", label: "Acessos", icon: "🔑" },
  { id: "infrastructure", label: "Infraestrutura", icon: "🛠️" },
  { id: "operations", label: "Operações", icon: "🚀" },
  { id: "branches", label: "Filiais", icon: "🏪" },
];

export const AdminApprovalsView: React.FC<AdminApprovalsViewProps> = ({
  initialTab = "access",
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab);

  return (
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-xl">🛡️</span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Administração da plataforma</h1>
            <p className="mt-1 text-xs text-slate-500">Acessos, infraestrutura, operações e filiais do AlEx Grid.</p>
          </div>
        </div>
        <span className="rounded-full border border-indigo-100 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
          Admin do sistema
        </span>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Seções administrativas">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              tab === item.id
                ? "bg-indigo-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "access" && <AdminAccessView />}
      {tab === "infrastructure" && <AdminPortalView />}
      {tab === "operations" && <AdminDeployView />}
      {tab === "branches" && <BranchManagementView />}
    </section>
  );
};
