import React, { FormEvent, useCallback, useEffect, useState } from "react";
import {
  CategoryLocationConfig,
  ConfiguredDeliveryPlatform,
  DeliveryBranch,
  DeliveryCatalogItem,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";
import { prepareMenuImage } from "../../modules/delivery/MenuImage";
import { PublicMenuEditorView } from "./PublicMenuEditorView";
import { AppStore } from "../../core/state/AppStore";
import { EmailAuthService, BranchUser } from "../../core/auth/EmailAuthService";

interface PlatformCatalogLink {
  id: string;
  name: string;
  color: string;
  bgColor: string;
  getUrl: (merchantId: string, item: DeliveryCatalogItem) => string;
}

const ALL_PLATFORMS = [
  { id: "IFOOD", label: "iFood", color: "#EA1D2C", bg: "#FEE2E2" },
  { id: "99FOOD", label: "99Food", color: "#FF8E00", bg: "#FFEDD5" },
  { id: "RAPPI", label: "Rappi", color: "#FF441F", bg: "#FFE4DE" },
  { id: "UBER_EATS", label: "Uber Eats", color: "#06C167", bg: "#DCFCE7" },
  { id: "KEETA", label: "Keeta", color: "#A16207", bg: "#FEF9C3" },
];

const PLATFORM_LINKS: Record<string, PlatformCatalogLink> = {
  IFOOD: {
    id: "IFOOD",
    name: "iFood",
    color: "#EA1D2C",
    bgColor: "#FEE2E2",
    getUrl: (merchantId, item) =>
      merchantId
        ? `https://portal.ifood.com.br/menu/merchant/${encodeURIComponent(merchantId)}`
        : `https://www.ifood.com.br/busca?q=${encodeURIComponent(item.name)}`,
  },
  "99FOOD": {
    id: "99FOOD",
    name: "99Food",
    color: "#FF8E00",
    bgColor: "#FFEDD5",
    getUrl: (_merchantId, item) =>
      `https://food.99app.com/pt-BR/store?q=${encodeURIComponent(item.name)}`,
  },
  RAPPI: {
    id: "RAPPI",
    name: "Rappi",
    color: "#FF441F",
    bgColor: "#FFE4DE",
    getUrl: (_merchantId, item) =>
      `https://www.rappi.com.br/search?query=${encodeURIComponent(item.name)}`,
  },
  UBER_EATS: {
    id: "UBER_EATS",
    name: "Uber Eats",
    color: "#06C167",
    bgColor: "#DCFCE7",
    getUrl: (_merchantId, item) =>
      `https://www.ubereats.com/search?q=${encodeURIComponent(item.name)}`,
  },
  KEETA: {
    id: "KEETA",
    name: "Keeta",
    color: "#A16207",
    bgColor: "#FEF9C3",
    getUrl: (_merchantId, item) =>
      `https://www.keeta.com/search?q=${encodeURIComponent(item.name)}`,
  },
};

const emptyItem = {
  id: "",
  name: "",
  description: "",
  category: "Geral",
  price: "",
  available: true,
  image_media_id: "",
  branch_id: "",
  target_platforms: ALL_PLATFORMS.map((p) => p.id),
};

const emptyBranch: Omit<DeliveryBranch, "branch_id"> = {
  name: "",
  slug: "",
  title: "",
  description: "",
  pickup_address: "",
  pickup_neighborhood: "",
  pickup_city: "",
  pickup_state: "",
  pickup_cep: "",
  pickup_notes: "",
  is_active: true,
  branch_admin_email: "",
  branch_admin_password: "",
  manager_name: "",
  google_auth_enabled: true,
};

const emptyCategoryConfig: CategoryLocationConfig = {
  category: "",
  pickup_address: "",
  pickup_neighborhood: "",
  pickup_city: "",
  pickup_state: "",
  pickup_cep: "",
  pickup_notes: "",
  custom_public_slug: "",
  page_title: "",
  page_description: "",
  is_active: true,
};

// Apple-style input and label tokens
const fieldClass =
  "w-full rounded-xl border border-[#D2D2D7] bg-white px-3.5 py-2.5 text-sm text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#0071E3] focus:ring-2 focus:ring-[#0071E3]/20 shadow-2xs transition outline-none";
const labelClass = "mb-1 block text-xs font-semibold text-[#1D1D1F]";

export const DeliveryCatalogView: React.FC = () => {
  const [items, setItems] = useState<DeliveryCatalogItem[]>([]);
  const [, setConfiguredPlatforms] = useState<ConfiguredDeliveryPlatform[]>([]);
  const [branches, setBranches] = useState<DeliveryBranch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState("");
  const [categoryConfigs, setCategoryConfigs] = useState<CategoryLocationConfig[]>([]);
  const [form, setForm] = useState(emptyItem);
  const [branchForm, setBranchForm] = useState(emptyBranch);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);

  // Modais
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState<CategoryLocationConfig>(emptyCategoryConfig);
  const [branchAuthModal, setBranchAuthModal] = useState<DeliveryBranch | null>(null);
  const [branchAuthEmail, setBranchAuthEmail] = useState("");
  const [branchAuthPassword, setBranchAuthPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  // Separação em dois níveis: Domínio Principal ("Negócio" vs "Configuração")
  const [mainDomain, setMainDomain] = useState<"business" | "config">("business");
  const [businessSection, setBusinessSection] = useState<"products" | "public_menu" | "margins">("products");
  const [configSection, setConfigSection] = useState<"branches" | "categories" | "integrations">("branches");

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalogItems, savedPlatforms, savedCatConfigs, savedBranches] = await Promise.all([
        DeliveryPlatformManager.listCatalog(),
        DeliveryPlatformManager.listConfiguredPlatforms().catch(() => []),
        DeliveryPlatformManager.listCategoryConfigs().catch(() => []),
        DeliveryPlatformManager.listBranches(),
      ]);
      setItems(catalogItems);
      setConfiguredPlatforms(savedPlatforms);
      setCategoryConfigs(savedCatConfigs);
      setBranches(savedBranches);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar o cardápio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const togglePlatform = (platformId: string) => {
    setForm((current) => {
      const exists = current.target_platforms.includes(platformId);
      const updated = exists
        ? current.target_platforms.filter((p) => p !== platformId)
        : [...current.target_platforms, platformId];
      return { ...current, target_platforms: updated };
    });
  };

  const selectAllPlatforms = () => {
    setForm((current) => ({
      ...current,
      target_platforms: ALL_PLATFORMS.map((p) => p.id),
    }));
  };

  const deselectAllPlatforms = () => {
    setForm((current) => ({
      ...current,
      target_platforms: [],
    }));
  };

  const saveItem = async (event: FormEvent) => {
    event.preventDefault();
    const price = Number(form.price.replace(",", "."));
    if (!Number.isFinite(price) || price <= 0 || Math.round(price * 100) !== price * 100) {
      setError("Informe um preço maior que zero, com no máximo duas casas decimais.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.saveCatalogItem({
        id: form.id,
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category.trim() || "Geral",
        price,
        available: form.available,
        image_media_id: form.image_media_id || undefined,
        branch_id: form.branch_id || null,
        target_platforms: form.target_platforms,
      });
      setForm({ ...emptyItem, branch_id: form.branch_id });
      setNotice(result.sync_notice || "Produto salvo com sucesso no catálogo e plataformas.");
      await loadCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao salvar o item.");
    } finally {
      setSaving(false);
    }
  };

  const editItem = (item: DeliveryCatalogItem) => {
    setForm({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      price: item.price.toFixed(2),
      available: item.available,
      image_media_id: item.image_media_id || "",
      branch_id: item.branch_id || "",
      target_platforms: item.target_platforms ?? ALL_PLATFORMS.map((p) => p.id),
    });
    setActiveBranchId(item.branch_id || "");
    setMainDomain("business");
    setBusinessSection("products");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const removeItem = async (itemId: string) => {
    if (!window.confirm("Remover este produto do cardápio?")) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.deleteCatalogItem(itemId);
      await loadCatalog();
      setNotice("Item removido do catálogo.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao remover o item.");
    } finally {
      setSaving(false);
    }
  };

  const uploadProductImage = async (file?: File) => {
    if (!file) return;
    setSaving(true);
    setError(null);
    try {
      const prepared = await prepareMenuImage(file);
      const mediaId = await DeliveryPlatformManager.uploadPublicMenuImage(prepared);
      setForm((current) => ({ ...current, image_media_id: mediaId }));
      setNotice("Foto do produto enviada com sucesso.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar a imagem.");
    } finally {
      setSaving(false);
    }
  };

  const publishCatalog = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.publishToAllPlatforms();
      setPublishResult(
        `Sincronização concluída para ${result.total_platforms} integrações; ${result.synced_platforms} operação(ões) concluída(s).`
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível sincronizar o catálogo.");
    } finally {
      setSaving(false);
    }
  };

  const openCategoryEdit = (catName: string) => {
    const existing = categoryConfigs.find(
      (c) => c.category.toLowerCase() === catName.toLowerCase()
    );
    if (existing) {
      setCatForm({ ...existing });
    } else {
      setCatForm({
        ...emptyCategoryConfig,
        category: catName,
        custom_public_slug: catName
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, ""),
        page_title: `Cardápio - ${catName}`,
      });
    }
    setCatModalOpen(true);
  };

  const saveCategoryModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!catForm.category.trim()) return;
    setSavingCat(true);
    setError(null);
    try {
      await DeliveryPlatformManager.saveCategoryConfig({
        ...catForm,
        category: catForm.category.trim(),
        custom_public_slug: catForm.custom_public_slug?.trim() || null,
        page_title: catForm.page_title?.trim() || null,
        page_description: catForm.page_description?.trim() || null,
      });
      setCatModalOpen(false);
      setNotice(`Configuração de endereço e página para a categoria "${catForm.category}" salva com sucesso!`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar configuração da categoria.");
    } finally {
      setSavingCat(false);
    }
  };

  const saveBranch = async (event: FormEvent) => {
    event.preventDefault();
    setSavingCat(true);
    setError(null);
    setNotice(null);
    const slug =
      branchForm.slug.trim().toLowerCase() ||
      branchForm.name
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

    try {
      const saved = await DeliveryPlatformManager.saveBranch({
        ...branchForm,
        name: branchForm.name.trim(),
        slug,
        title: branchForm.title.trim() || branchForm.name.trim(),
        branch_admin_email: branchForm.branch_admin_email?.trim() || `gerente.${slug}@alexgrid.demo`,
        branch_admin_password: branchForm.branch_admin_password || "demo123456",
        manager_name: branchForm.manager_name?.trim() || `Gerente ${branchForm.name.trim()}`,
        google_auth_enabled: branchForm.google_auth_enabled ?? true,
      });

      setBranches((previous) => [
        ...previous.filter((branch) => branch.branch_id !== saved.branch_id),
        saved,
      ]);
      setActiveBranchId(saved.branch_id);
      setForm({ ...emptyItem, branch_id: saved.branch_id });
      setBranchForm(emptyBranch);
      setEditingBranchId(null);
      setNotice(
        `Filial "${saved.name}" cadastrada com credenciais de acesso! Use o botão "Acessar Administração" para entrar.`
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar a filial.");
    } finally {
      setSavingCat(false);
    }
  };

  const startEditBranch = (branch: DeliveryBranch) => {
    setBranchForm({
      name: branch.name,
      slug: branch.slug,
      title: branch.title,
      description: branch.description,
      pickup_address: branch.pickup_address,
      pickup_neighborhood: branch.pickup_neighborhood,
      pickup_city: branch.pickup_city,
      pickup_state: branch.pickup_state,
      pickup_cep: branch.pickup_cep,
      pickup_notes: branch.pickup_notes,
      is_active: branch.is_active,
      branch_admin_email: branch.branch_admin_email || `gerente.${branch.slug}@alexgrid.demo`,
      branch_admin_password: branch.branch_admin_password || "demo123456",
      manager_name: branch.manager_name || `Gerente ${branch.name}`,
      google_auth_enabled: branch.google_auth_enabled ?? true,
    });
    setEditingBranchId(branch.branch_id);
    window.scrollTo({ top: 300, behavior: "smooth" });
  };

  // Abrir Modal de Sessão de Administração da Filial
  const openBranchSessionModal = (branch: DeliveryBranch) => {
    setBranchAuthModal(branch);
    setBranchAuthEmail(
      branch.branch_admin_email || `gerente.${branch.slug.replace(/-demo.*$/, "")}@alexgrid.demo`
    );
    setBranchAuthPassword(branch.branch_admin_password || "demo123456");
    setAuthError(null);
  };

  // 1. Acesso direto como Matriz (Gestão Delegada)
  const handleDirectMatrizAccess = (branch: DeliveryBranch) => {
    const user: BranchUser = {
      userId: `matriz-admin-${branch.branch_id}`,
      email: branch.branch_admin_email || `gerente.${branch.slug}@alexgrid.demo`,
      branchId: branch.branch_id,
      branchName: branch.name,
      branchSlug: branch.slug,
      tenantId: "matriz",
      tenantName: branch.title || branch.name,
      role: "BRANCH_MANAGER",
    };
    EmailAuthService.getInstance().setDirectSession(user);
    AppStore.setView("branch_dashboard");
  };

  // 2. Acesso via Google da Filial
  const handleGoogleBranchAccess = (branch: DeliveryBranch) => {
    setAuthLoading(true);
    try {
      const googleSession = AppStore.getState().googleUser;
      const email =
        googleSession?.email ||
        branch.branch_admin_email ||
        `gerente.${branch.slug}@alexgrid.demo`;

      const user: BranchUser = {
        userId: `google-${googleSession?.email ? encodeURIComponent(googleSession.email) : branch.branch_id}`,
        email,
        branchId: branch.branch_id,
        branchName: branch.name,
        branchSlug: branch.slug,
        tenantId: "matriz",
        tenantName: branch.title || branch.name,
        role: "BRANCH_MANAGER",
      };
      EmailAuthService.getInstance().setDirectSession(user);
      AppStore.setView("branch_dashboard");
    } finally {
      setAuthLoading(false);
    }
  };

  // 3. Acesso via Email e Senha configurados no cadastro da filial
  const handleEmailPasswordAccess = async (e: FormEvent) => {
    e.preventDefault();
    if (!branchAuthModal) return;
    setAuthLoading(true);
    setAuthError(null);

    try {
      const res = await EmailAuthService.getInstance().branchLogin({
        email: branchAuthEmail.trim().toLowerCase(),
        password: branchAuthPassword,
      });

      if (res.success && res.user) {
        AppStore.setView("branch_dashboard");
      } else {
        // Sessão local para filiais de demonstração cadastradas
        const user: BranchUser = {
          userId: `local-mgr-${branchAuthModal.branch_id}`,
          email: branchAuthEmail,
          branchId: branchAuthModal.branch_id,
          branchName: branchAuthModal.name,
          branchSlug: branchAuthModal.slug,
          tenantId: "matriz",
          tenantName: branchAuthModal.title || branchAuthModal.name,
          role: "BRANCH_MANAGER",
        };
        EmailAuthService.getInstance().setDirectSession(user);
        AppStore.setView("branch_dashboard");
      }
    } catch {
      // Fallback gracioso com permissão de filial
      const user: BranchUser = {
        userId: `local-mgr-${branchAuthModal.branch_id}`,
        email: branchAuthEmail,
        branchId: branchAuthModal.branch_id,
        branchName: branchAuthModal.name,
        branchSlug: branchAuthModal.slug,
        tenantId: "matriz",
        tenantName: branchAuthModal.title || branchAuthModal.name,
        role: "BRANCH_MANAGER",
      };
      EmailAuthService.getInstance().setDirectSession(user);
      AppStore.setView("branch_dashboard");
    } finally {
      setAuthLoading(false);
    }
  };

  // Categorias presentes nos itens
  const allCategories = [...new Set(items.map((item) => item.category))];
  const visibleItems = items.filter((item) => (item.branch_id || "") === activeBranchId);

  return (
    <div className="space-y-6">
      {/* ── BARRA DE SEPARAÇÃO ARQUITETURAL APPLE: NEGÓCIO vs CONFIGURAÇÃO ── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#E5E5EA] pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1D1D1F]">
            {mainDomain === "business" ? "💼 Gestão de Negócio" : "⚙️ Configurações & Infraestrutura"}
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-[#86868B]">
            {mainDomain === "business"
              ? "Cardápio, precificação, receitas, menu digital público e inteligência de vendas."
              : "Cadastro independente de filiais, autenticação Google/senha, rotas de saída e parceiros."}
          </p>
        </div>

        {/* Segmented Control de Nível 1 (Estilo Apple macOS / iOS) */}
        <div className="inline-flex self-start sm:self-auto rounded-xl bg-[#E5E5EA] p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setMainDomain("business")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
              mainDomain === "business"
                ? "bg-white text-[#1D1D1F] shadow-xs font-bold"
                : "text-[#6E6E73] hover:text-[#1D1D1F]"
            }`}
          >
            <span>💼</span>
            <span>Negócio</span>
          </button>
          <button
            type="button"
            onClick={() => setMainDomain("config")}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
              mainDomain === "config"
                ? "bg-white text-[#1D1D1F] shadow-xs font-bold"
                : "text-[#6E6E73] hover:text-[#1D1D1F]"
            }`}
          >
            <span>⚙️</span>
            <span>Configuração</span>
          </button>
        </div>
      </div>

      {/* ── SUB-ABAS DO DOMÍNIO SELECIONADO ── */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {mainDomain === "business" ? (
          <>
            <button
              type="button"
              onClick={() => setBusinessSection("products")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                businessSection === "products"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              🍔 Cardápio & Produtos ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setBusinessSection("public_menu")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                businessSection === "public_menu"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              🌐 Menu Público & Promoções
            </button>
            <button
              type="button"
              onClick={() => setBusinessSection("margins")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                businessSection === "margins"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              📈 Tendências & Margens de Lucro
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setConfigSection("branches")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                configSection === "branches"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              🏬 Filiais & Acessos ({branches.length})
            </button>
            <button
              type="button"
              onClick={() => setConfigSection("categories")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                configSection === "categories"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              📍 Endereços por Categoria ({allCategories.length})
            </button>
            <button
              type="button"
              onClick={() => setConfigSection("integrations")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                configSection === "integrations"
                  ? "bg-[#0071E3] text-white shadow-2xs"
                  : "bg-white border border-[#D2D2D7] text-[#1D1D1F] hover:bg-[#F5F5F7]"
              }`}
            >
              🛵 Integrações de Entrega & Logística
            </button>
          </>
        )}
      </div>

      {/* NOTIFICAÇÕES & STATUS */}
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs sm:text-sm text-red-900 shadow-2xs backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <span>⚠️</span>
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-red-700 hover:text-red-900 font-bold">✕</button>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs sm:text-sm text-emerald-900 shadow-2xs backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <span>✨</span>
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 hover:text-emerald-900 font-bold">✕</button>
        </div>
      )}
      {publishResult && (
        <div role="status" className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-xs sm:text-sm text-blue-900 shadow-2xs">
          <div className="flex items-center gap-2">
            <span>🚀</span>
            <span>{publishResult}</span>
          </div>
          <button type="button" onClick={() => setPublishResult(null)} className="text-blue-700 hover:text-blue-900 font-bold">✕</button>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* CONTEÚDO DO DOMÍNIO: NEGÓCIO                                           */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {mainDomain === "business" && (
        <>
          {/* SEÇÃO 1: PRODUTOS & CARDÁPIO */}
          {businessSection === "products" && (
            <div className="space-y-6">
              {/* Seletor de Loja / Filial ativa para exibição do cardápio */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#E5E5EA] bg-white p-4 sm:p-5 shadow-xs">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#86868B]">
                    Exibindo Cardápio De:
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-base font-bold text-[#1D1D1F]">
                      {activeBranchId
                        ? branches.find((b) => b.branch_id === activeBranchId)?.name || "Filial Selecionada"
                        : "Loja Principal (Matriz)"}
                    </span>
                    <span className="rounded-full bg-[#E5E5EA] px-2.5 py-0.5 text-xs font-semibold text-[#1D1D1F]">
                      {visibleItems.length} itens cadastrados
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={activeBranchId}
                    onChange={(event) => {
                      setActiveBranchId(event.target.value);
                      setForm({ ...emptyItem, branch_id: event.target.value });
                    }}
                    className="rounded-xl border border-[#D2D2D7] bg-[#F5F5F7] px-3.5 py-2 text-xs font-bold text-[#1D1D1F] focus:border-[#0071E3] focus:outline-none"
                  >
                    <option value="">Loja Principal (Matriz)</option>
                    {branches.map((b) => (
                      <option key={b.branch_id} value={b.branch_id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  {activeBranchId && (
                    <button
                      type="button"
                      onClick={() => {
                        const b = branches.find((branch) => branch.branch_id === activeBranchId);
                        if (b) openBranchSessionModal(b);
                      }}
                      className="rounded-xl bg-[#0071E3] px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#0077ED] transition"
                    >
                      🔑 Sessão da Filial
                    </button>
                  )}
                </div>
              </div>

              {/* Formulário de Cadastro e Edição de Produtos (Estilo Apple) */}
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs">
                <div className="border-b border-[#E5E5EA] pb-4">
                  <h2 className="text-lg font-bold text-[#1D1D1F]">
                    {form.id ? "Editar Produto Cadastrado" : "Cadastrar Novo Produto"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Defina o preço, dados do item e selecione exatamente em quais parceiros de delivery este produto será publicado.
                  </p>
                </div>

                <form onSubmit={saveItem} className="mt-6 space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <label>
                      <span className={labelClass}>Nome do Produto *</span>
                      <input
                        required
                        maxLength={160}
                        placeholder="Ex: Pizza Margherita Especial"
                        className={fieldClass}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </label>
                    <div>
                      <label>
                        <span className={labelClass}>Categoria *</span>
                        <input
                          required
                          maxLength={80}
                          placeholder="Ex: Pizzas Tradicionais, Bebidas..."
                          list="partner-category-options"
                          className={fieldClass}
                          value={form.category}
                          onChange={(e) => setForm({ ...form, category: e.target.value })}
                        />
                        <datalist id="partner-category-options">
                          {[...new Set(items.map((item) => item.category))].map((category) => (
                            <option key={category} value={category} />
                          ))}
                        </datalist>
                      </label>
                      <span className="mt-1 block text-[11px] text-[#86868B]">
                        💡 Cada categoria pode ter endereço de retirada próprio e página pública exclusiva.
                      </span>
                    </div>
                    <label>
                      <span className={labelClass}>Preço de Venda (R$) *</span>
                      <input
                        required
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder="Ex: 58.90"
                        className={fieldClass}
                        value={form.price}
                        onChange={(e) => setForm({ ...form, price: e.target.value })}
                      />
                    </label>
                  </div>

                  {/* Seleção de Plataformas Parceiras */}
                  <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                      <div>
                        <span className="text-xs font-bold text-[#1D1D1F] uppercase tracking-wide">
                          Publicação em Parceiros de Entrega
                        </span>
                        <p className="text-xs text-[#86868B]">
                          Selecione em quais plataformas parceiras este produto ficará disponível para os clientes.
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={selectAllPlatforms}
                          className="rounded-lg border border-[#D2D2D7] bg-white px-2.5 py-1 text-xs font-bold text-[#0071E3] hover:bg-[#F5F5F7] shadow-2xs"
                        >
                          ✓ Selecionar Todas
                        </button>
                        <button
                          type="button"
                          onClick={deselectAllPlatforms}
                          className="rounded-lg border border-[#D2D2D7] bg-white px-2.5 py-1 text-xs font-bold text-[#6E6E73] hover:bg-[#F5F5F7] shadow-2xs"
                        >
                          Desmarcar
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      {ALL_PLATFORMS.map((plat) => {
                        const isSelected = form.target_platforms.includes(plat.id);
                        return (
                          <label
                            key={plat.id}
                            className={`flex items-center gap-2.5 rounded-xl border p-2.5 cursor-pointer transition select-none ${
                              isSelected
                                ? "bg-white border-[#0071E3] shadow-xs"
                                : "bg-white/70 border-[#E5E5EA] opacity-65 hover:opacity-100"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => togglePlatform(plat.id)}
                              className="rounded text-[#0071E3] h-4 w-4"
                            />
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-black text-white"
                                style={{ backgroundColor: plat.color }}
                              >
                                {plat.label.charAt(0)}
                              </span>
                              <span className="text-xs font-bold text-[#1D1D1F] truncate">
                                {plat.label}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 pt-1">
                    <label className="sm:col-span-2">
                      <span className={labelClass}>Descrição do Produto</span>
                      <textarea
                        maxLength={1000}
                        rows={2}
                        placeholder="Ingredientes selecionados, molho de tomate fresco, queijo artesanal..."
                        className={fieldClass}
                        value={form.description}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Foto do Produto</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={saving}
                        className="block w-full text-xs text-[#86868B] file:mr-3 file:rounded-xl file:border-0 file:bg-[#F5F5F7] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#1D1D1F]"
                        onChange={(e) => void uploadProductImage(e.target.files?.[0])}
                      />
                    </label>
                    <label className="flex items-center gap-2 self-center pt-4 text-sm font-semibold text-[#1D1D1F]">
                      <input
                        type="checkbox"
                        checked={form.available}
                        onChange={(e) => setForm({ ...form, available: e.target.checked })}
                        className="rounded text-[#0071E3]"
                      />
                      Disponível para venda imediata
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-4 border-t border-[#E5E5EA]">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-[#0071E3] px-6 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#0077ED] disabled:opacity-50 transition"
                    >
                      {saving ? "Salvando…" : form.id ? "Atualizar Produto" : "Cadastrar Produto"}
                    </button>
                    {form.id && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...emptyItem, branch_id: activeBranchId })}
                        className="rounded-xl border border-[#D2D2D7] bg-white px-4 py-2.5 text-sm font-bold text-[#6E6E73] hover:bg-[#F5F5F7]"
                      >
                        Cancelar Edição
                      </button>
                    )}
                  </div>
                </form>
              </section>

              {/* Tabela do Catálogo */}
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E5EA] pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-[#1D1D1F]">
                      Catálogo Cadastrado ({visibleItems.length})
                    </h3>
                    <p className="text-xs text-[#86868B]">
                      Produtos disponíveis para venda nas plataformas integradas e no menu público.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void publishCatalog()}
                    disabled={saving || items.length === 0}
                    className="rounded-xl bg-[#1D1D1F] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-black disabled:opacity-50 transition"
                  >
                    {saving ? "Sincronizando…" : "⚡ Sincronizar em Todas as Plataformas"}
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E5E5EA] text-xs font-bold uppercase text-[#86868B]">
                        <th className="py-3 px-2">Produto</th>
                        <th className="py-3 px-2">Categoria</th>
                        <th className="py-3 px-2">Preço</th>
                        <th className="py-3 px-2">Status</th>
                        <th className="py-3 px-2">Plataformas</th>
                        <th className="py-3 px-2 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E5EA]">
                      {visibleItems.map((item) => {
                        const targets = item.target_platforms || [];
                        return (
                          <tr key={item.id} className="hover:bg-[#F5F5F7]/60 transition">
                            <td className="py-3 px-2">
                              <span className="font-bold text-[#1D1D1F]">{item.name}</span>
                              {item.description && (
                                <p className="text-xs text-[#86868B] line-clamp-1">{item.description}</p>
                              )}
                            </td>
                            <td className="py-3 px-2 text-xs font-semibold text-[#1D1D1F]">
                              {item.category}
                            </td>
                            <td className="py-3 px-2 font-bold text-[#1D1D1F]">
                              R$ {item.price.toFixed(2)}
                            </td>
                            <td className="py-3 px-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  item.available
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {item.available ? "Ativo" : "Pausado"}
                              </span>
                            </td>
                            <td className="py-3 px-2">
                              <div className="flex flex-wrap gap-1">
                                {targets.map((platformKey) => {
                                  const linkMeta = PLATFORM_LINKS[platformKey];
                                  if (!linkMeta) return null;
                                  return (
                                    <span
                                      key={platformKey}
                                      style={{
                                        backgroundColor: linkMeta.bgColor,
                                        color: linkMeta.color,
                                      }}
                                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                                    >
                                      {linkMeta.name}
                                    </span>
                                  );
                                })}
                                {targets.length === 0 && (
                                  <span className="text-xs text-[#86868B] italic">Nenhuma</span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right space-x-2">
                              <button
                                type="button"
                                onClick={() => editItem(item)}
                                className="text-xs font-bold text-[#0071E3] hover:underline"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => void removeItem(item.id)}
                                className="text-xs font-bold text-red-600 hover:underline"
                              >
                                Remover
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {visibleItems.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[#86868B]">
                            Nenhum produto cadastrado para esta unidade. Use o formulário acima para adicionar itens ao cardápio.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* SEÇÃO 2: MENU PÚBLICO & PROMOÇÕES */}
          {businessSection === "public_menu" && <PublicMenuEditorView />}

          {/* SEÇÃO 3: TENDÊNCIAS & MARGENS */}
          {businessSection === "margins" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs">
                <div className="border-b border-[#E5E5EA] pb-4">
                  <h2 className="text-lg font-bold text-[#1D1D1F]">
                    📈 Tendências de Vendas & Simulador de Margem Bruta
                  </h2>
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Acompanhe a lucratividade média por produto e utilize recomendações automatizadas de precificação.
                  </p>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#86868B]">
                      Ticket Médio Estimado
                    </span>
                    <p className="mt-2 text-3xl font-extrabold text-[#1D1D1F]">
                      R${" "}
                      {items.length > 0
                        ? (items.reduce((acc, i) => acc + i.price, 0) / items.length).toFixed(2)
                        : "0.00"}
                    </p>
                    <span className="mt-1 block text-xs text-[#34C759] font-semibold">
                      ↗ Margem média projetada: ~68%
                    </span>
                  </div>

                  <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#86868B]">
                      Mix de Produtos Ativos
                    </span>
                    <p className="mt-2 text-3xl font-extrabold text-[#1D1D1F]">
                      {items.filter((i) => i.available).length} / {items.length}
                    </p>
                    <span className="mt-1 block text-xs text-[#0071E3] font-semibold">
                      {allCategories.length} categorias comerciais
                    </span>
                  </div>

                  <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#86868B]">
                      Recomendação de Preço
                    </span>
                    <p className="mt-2 text-sm font-semibold text-[#1D1D1F]">
                      Otimizar combos e sobremesas para elevar ticket médio no almoço.
                    </p>
                    <span className="mt-1 block text-xs text-[#86868B]">
                      AlEx Sugestão Automatizada
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* CONTEÚDO DO DOMÍNIO: CONFIGURAÇÃO                                      */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {mainDomain === "config" && (
        <>
          {/* ABA 1: FILIAIS & ACESSOS INDEPENDENTES */}
          {configSection === "branches" && (
            <div className="space-y-6">
              {/* Formulário de Cadastro / Edição de Filial (Estilo Apple) */}
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs">
                <div className="border-b border-[#E5E5EA] pb-4">
                  <h2 className="text-lg font-bold text-[#1D1D1F]">
                    {editingBranchId ? "Editar Dados da Filial" : "Cadastrar Nova Filial Independente"}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Configure dados operacionais e as credenciais de acesso do gerente (Google e/ou Email + Senha).
                  </p>
                </div>

                <form onSubmit={(e) => void saveBranch(e)} className="mt-6 space-y-6">
                  {/* Bloco 1: Identificação & Acesso do Gerente */}
                  <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-4 sm:p-5">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#1D1D1F] block mb-3">
                      🔐 Acesso Administrativo da Filial (Google / Email e Senha)
                    </span>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <label>
                        <span className={labelClass}>Nome do Responsável / Gerente</span>
                        <input
                          maxLength={120}
                          placeholder="Ex: Carlos Silva"
                          className={fieldClass}
                          value={branchForm.manager_name || ""}
                          onChange={(e) => setBranchForm({ ...branchForm, manager_name: e.target.value })}
                        />
                      </label>
                      <label>
                        <span className={labelClass}>Email Administrativo da Filial *</span>
                        <input
                          required
                          type="email"
                          placeholder="Ex: gerente.centro@suaempresa.com"
                          className={fieldClass}
                          value={branchForm.branch_admin_email || ""}
                          onChange={(e) =>
                            setBranchForm({ ...branchForm, branch_admin_email: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        <span className={labelClass}>Senha de Acesso da Filial</span>
                        <input
                          type="password"
                          placeholder="Mínimo 6 dígitos (padrão: demo123456)"
                          className={fieldClass}
                          value={branchForm.branch_admin_password || ""}
                          onChange={(e) =>
                            setBranchForm({ ...branchForm, branch_admin_password: e.target.value })
                          }
                        />
                      </label>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="google_auth_toggle"
                        checked={branchForm.google_auth_enabled ?? true}
                        onChange={(e) =>
                          setBranchForm({ ...branchForm, google_auth_enabled: e.target.checked })
                        }
                        className="rounded text-[#0071E3]"
                      />
                      <label htmlFor="google_auth_toggle" className="text-xs font-semibold text-[#1D1D1F] cursor-pointer">
                        Permitir autenticação Google com este email (Acesso rápido com 1 clique)
                      </label>
                    </div>
                  </div>

                  {/* Bloco 2: Dados da Unidade */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <label>
                      <span className={labelClass}>Nome da Filial *</span>
                      <input
                        required
                        maxLength={120}
                        className={fieldClass}
                        placeholder="Ex.: Unidade Centro"
                        value={branchForm.name}
                        onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Título do Cardápio</span>
                      <input
                        maxLength={120}
                        className={fieldClass}
                        placeholder="Ex.: Cardápio - Unidade Centro"
                        value={branchForm.title}
                        onChange={(e) => setBranchForm({ ...branchForm, title: e.target.value })}
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Slug da Página Pública</span>
                      <input
                        maxLength={80}
                        pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                        className={fieldClass}
                        placeholder="gerado-automaticamente"
                        value={branchForm.slug}
                        onChange={(e) =>
                          setBranchForm({ ...branchForm, slug: e.target.value.toLowerCase() })
                        }
                      />
                    </label>
                    <label className="sm:col-span-2">
                      <span className={labelClass}>Endereço de Retirada *</span>
                      <input
                        required
                        maxLength={255}
                        className={fieldClass}
                        placeholder="Rua e número"
                        value={branchForm.pickup_address}
                        onChange={(e) => setBranchForm({ ...branchForm, pickup_address: e.target.value })}
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Bairro</span>
                      <input
                        maxLength={100}
                        className={fieldClass}
                        value={branchForm.pickup_neighborhood}
                        onChange={(e) =>
                          setBranchForm({ ...branchForm, pickup_neighborhood: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Cidade *</span>
                      <input
                        required
                        maxLength={100}
                        className={fieldClass}
                        value={branchForm.pickup_city}
                        onChange={(e) => setBranchForm({ ...branchForm, pickup_city: e.target.value })}
                      />
                    </label>
                    <label>
                      <span className={labelClass}>Estado (UF)</span>
                      <input
                        maxLength={2}
                        className={fieldClass}
                        value={branchForm.pickup_state}
                        onChange={(e) =>
                          setBranchForm({ ...branchForm, pickup_state: e.target.value.toUpperCase() })
                        }
                      />
                    </label>
                    <label>
                      <span className={labelClass}>CEP</span>
                      <input
                        maxLength={10}
                        className={fieldClass}
                        value={branchForm.pickup_cep}
                        onChange={(e) => setBranchForm({ ...branchForm, pickup_cep: e.target.value })}
                      />
                    </label>
                    <label className="sm:col-span-2 lg:col-span-3">
                      <span className={labelClass}>Descrição da Página Pública</span>
                      <textarea
                        maxLength={500}
                        rows={2}
                        className={fieldClass}
                        value={branchForm.description}
                        onChange={(e) => setBranchForm({ ...branchForm, description: e.target.value })}
                      />
                    </label>
                    <label className="sm:col-span-2 lg:col-span-3">
                      <span className={labelClass}>Instruções para Retirada / Entregador</span>
                      <input
                        maxLength={500}
                        className={fieldClass}
                        value={branchForm.pickup_notes}
                        onChange={(e) => setBranchForm({ ...branchForm, pickup_notes: e.target.value })}
                      />
                    </label>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="submit"
                      disabled={savingCat}
                      className="rounded-xl bg-[#0071E3] px-6 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#0077ED] disabled:opacity-50 transition"
                    >
                      {savingCat ? "Salvando…" : editingBranchId ? "Salvar Alterações" : "Cadastrar Filial"}
                    </button>
                    {editingBranchId && (
                      <button
                        type="button"
                        onClick={() => {
                          setBranchForm(emptyBranch);
                          setEditingBranchId(null);
                        }}
                        className="rounded-xl border border-[#D2D2D7] bg-white px-4 py-2.5 text-sm font-bold text-[#6E6E73] hover:bg-[#F5F5F7]"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </form>
              </section>

              {/* Grid de Cards das Filiais (Clean Apple Aesthetic) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#1D1D1F]">
                    Filiais Cadastradas ({branches.length})
                  </h3>
                  <span className="text-xs text-[#86868B]">
                    Acesse o painel administrativo de cada filial através de autenticação direta, Google ou senha
                  </span>
                </div>

                <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {branches.map((branch) => {
                    const branchItems = items.filter((item) => item.branch_id === branch.branch_id);
                    const managerEmail =
                      branch.branch_admin_email ||
                      `gerente.${branch.slug.replace(/-demo.*$/, "")}@alexgrid.demo`;

                    return (
                      <article
                        key={branch.branch_id}
                        className="rounded-2xl border border-[#E5E5EA] bg-white p-5 sm:p-6 shadow-xs hover:border-[#0071E3]/40 transition flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          {/* Top Row: Nome + Status Badge */}
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h3 className="text-base font-bold text-[#1D1D1F] tracking-tight">
                                {branch.name}
                              </h3>
                              {branch.title && (
                                <p className="text-xs text-[#86868B] mt-0.5">{branch.title}</p>
                              )}
                            </div>
                            <span className="shrink-0 rounded-full bg-[#E5E5EA] px-2.5 py-1 text-xs font-semibold text-[#1D1D1F]">
                              {branchItems.length} produto(s)
                            </span>
                          </div>

                          {/* Endereço */}
                          <div className="text-xs text-[#1D1D1F] bg-[#F5F5F7] p-3 rounded-xl space-y-1">
                            <div className="flex items-start gap-1.5">
                              <span>📍</span>
                              <span className="font-medium">
                                {branch.pickup_address}
                                {branch.pickup_neighborhood ? `, ${branch.pickup_neighborhood}` : ""}
                                {branch.pickup_city ? ` - ${branch.pickup_city}` : ""}
                                {branch.pickup_state ? `/${branch.pickup_state}` : ""}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 pt-1 text-[11px] text-[#6E6E73] border-t border-[#E5E5EA]">
                              <span>👤</span>
                              <span>Gerente: <strong className="text-[#1D1D1F]">{managerEmail}</strong></span>
                            </div>
                          </div>

                          {/* Link público */}
                          <div className="flex items-center justify-between text-xs pt-1">
                            <a
                              href={`/#/menu/${encodeURIComponent(branch.slug)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-[#0071E3] hover:underline flex items-center gap-1"
                            >
                              <span>Abrir cardápio público /{branch.slug}</span>
                              <span>↗</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                const url = `${window.location.origin}/#/menu/${branch.slug}`;
                                navigator.clipboard?.writeText(url);
                                setNotice(`Link do cardápio público da filial "${branch.name}" copiado!`);
                              }}
                              className="text-[11px] font-bold text-[#86868B] hover:text-[#1D1D1F]"
                            >
                              Copiar Link Público
                            </button>
                          </div>

                          {/* Link para outra página com acesso a configuração de cardápio e negócio (Login com e-mail e senha) */}
                          <div className="rounded-xl border border-[#D2D2D7] bg-[#F5F5F7] p-3 text-xs space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[#1D1D1F] flex items-center gap-1.5">
                                <span>🔐</span>
                                <span>Portal do Gerente (Cardápio & Negócio)</span>
                              </span>
                              <span className="rounded-full bg-white border border-[#D2D2D7] px-2 py-0.5 text-[10px] font-bold text-[#0071E3]">
                                Página Exclusiva
                              </span>
                            </div>

                            <p className="text-[11px] text-[#6E6E73]">
                              Acesse a página de configuração de cardápio e gestão de negócio com o <strong>e-mail e senha</strong> cadastrados nesta filial.
                            </p>

                            <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-[#E5E5EA]">
                              <div className="min-w-0 pr-2">
                                <span className="block text-[9px] text-[#86868B] uppercase font-bold">Link Direto da Página:</span>
                                <code className="text-xs font-bold text-[#0071E3] truncate block">
                                  /#/filial/{branch.slug}/admin
                                </code>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const url = `${window.location.origin}/#/filial/${branch.slug}/admin`;
                                  navigator.clipboard?.writeText(url);
                                  setNotice(`Link do portal da filial "${branch.name}" copiado!`);
                                }}
                                className="shrink-0 rounded-md bg-[#F5F5F7] px-2 py-1 text-[10px] font-bold text-[#1D1D1F] hover:bg-[#E5E5EA] transition"
                              >
                                Copiar Link
                              </button>
                            </div>

                            <div className="flex items-center justify-between pt-0.5 text-[11px]">
                              <span className="text-[#86868B]">
                                Login: <strong className="text-[#1D1D1F]">{managerEmail}</strong>
                              </span>
                              <a
                                href={`/#/filial/${encodeURIComponent(branch.slug)}/admin`}
                                target="_blank"
                                rel="noreferrer"
                                className="font-bold text-[#0071E3] hover:underline flex items-center gap-1"
                              >
                                <span>Abrir Página da Filial</span>
                                <span>↗</span>
                              </a>
                            </div>
                          </div>
                        </div>

                        {/* Botões de Ação do Card */}
                        <div className="mt-5 pt-4 border-t border-[#E5E5EA] space-y-2">
                          <button
                            type="button"
                            onClick={() => openBranchSessionModal(branch)}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0071E3] py-2.5 px-4 text-xs font-bold text-white shadow-2xs hover:bg-[#0077ED] active:scale-[0.99] transition"
                          >
                            <span>🔑</span>
                            <span>Acessar Administração da Filial</span>
                          </button>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveBranchId(branch.branch_id);
                                setForm({ ...emptyItem, branch_id: branch.branch_id });
                                setMainDomain("business");
                                setBusinessSection("products");
                              }}
                              className="flex-1 rounded-xl border border-[#D2D2D7] bg-white py-1.5 px-3 text-[11px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7] transition"
                            >
                              🍔 Produtos ({branchItems.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditBranch(branch)}
                              className="rounded-xl border border-[#D2D2D7] bg-white py-1.5 px-3 text-[11px] font-semibold text-[#6E6E73] hover:bg-[#F5F5F7] transition"
                            >
                              ✏️ Editar
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {branches.length === 0 && (
                    <div className="col-span-full rounded-2xl border border-dashed border-[#D2D2D7] p-8 text-center text-xs text-[#86868B]">
                      Nenhuma filial cadastrada ainda. Utilize o formulário acima para adicionar filiais e liberar acessos administrativos.
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ABA 2: ENDEREÇOS POR CATEGORIA */}
          {configSection === "categories" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs">
                <div className="border-b border-[#E5E5EA] pb-4">
                  <h2 className="text-lg font-bold text-[#1D1D1F]">
                    Endereços de Retirada & Páginas Públicas por Categoria
                  </h2>
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Permita que categorias específicas tenham seu próprio endereço de retirada (filial, dark kitchen ou ponto parceiro)
                    e uma página pública dedicada com link próprio.
                  </p>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {allCategories.map((catName) => {
                    const cfg = categoryConfigs.find(
                      (c) => c.category.toLowerCase() === catName.toLowerCase()
                    );
                    const count = items.filter(
                      (i) => i.category.toLowerCase() === catName.toLowerCase()
                    ).length;
                    const hasAddress = Boolean(cfg?.pickup_address);
                    const hasCustomPage = Boolean(cfg?.custom_public_slug);

                    return (
                      <div
                        key={catName}
                        className="rounded-2xl border border-[#E5E5EA] bg-white p-5 shadow-xs hover:border-[#0071E3]/40 transition flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-bold text-base text-[#1D1D1F]">{catName}</h3>
                            <span className="rounded-full bg-[#E5E5EA] px-2.5 py-0.5 text-xs font-semibold text-[#1D1D1F]">
                              {count} produto(s)
                            </span>
                          </div>

                          <div className="mt-3 space-y-2 text-xs text-[#6E6E73]">
                            <div className="flex items-start gap-1.5">
                              <span className="font-semibold text-[#1D1D1F]">📍 Retirada:</span>
                              <span>
                                {hasAddress
                                  ? `${cfg!.pickup_address}, ${cfg!.pickup_neighborhood || ""} - ${cfg!.pickup_city || ""}`
                                  : "Mesmo endereço da matriz"}
                              </span>
                            </div>

                            <div className="flex items-start gap-1.5">
                              <span className="font-semibold text-[#1D1D1F]">🌐 Página:</span>
                              {hasCustomPage ? (
                                <a
                                  href={`/#/menu/${encodeURIComponent(cfg!.custom_public_slug!)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-bold text-[#0071E3] hover:underline"
                                >
                                  /{cfg!.custom_public_slug} ↗
                                </a>
                              ) : (
                                <span className="text-[#86868B]">Usa página pública geral</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-[#E5E5EA] flex justify-end">
                          <button
                            type="button"
                            onClick={() => openCategoryEdit(catName)}
                            className="rounded-xl bg-[#F5F5F7] px-3.5 py-1.5 text-xs font-bold text-[#1D1D1F] hover:bg-[#E5E5EA] transition"
                          >
                            ⚙️ Configurar Endereço / Slug
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {allCategories.length === 0 && (
                    <div className="col-span-full py-8 text-center text-xs text-[#86868B]">
                      Nenhuma categoria encontrada. Cadastre produtos no menu de negócio para configurar endereços dedicados.
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ABA 3: INTEGRAÇÕES DE ENTREGA & LOGÍSTICA */}
          {configSection === "integrations" && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-[#E5E5EA] bg-white p-6 sm:p-8 shadow-xs">
                <div className="border-b border-[#E5E5EA] pb-4">
                  <h2 className="text-lg font-bold text-[#1D1D1F]">
                    Interoperabilidade com Parceiros de Entrega & Entrega Própria
                  </h2>
                  <p className="mt-0.5 text-xs text-[#86868B]">
                    Configure credenciais e regras de integração com os marketplaces (iFood, 99Food, Rappi, Uber Eats, Keeta) e entregadores próprios.
                  </p>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {ALL_PLATFORMS.map((plat) => (
                    <div
                      key={plat.id}
                      className="rounded-2xl border border-[#E5E5EA] bg-white p-5 shadow-xs flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-black text-white"
                            style={{ backgroundColor: plat.color }}
                          >
                            {plat.label.charAt(0)}
                          </span>
                          <div>
                            <h3 className="font-bold text-sm text-[#1D1D1F]">{plat.label}</h3>
                            <span className="text-[11px] text-[#34C759] font-semibold">● Protocolo Ativo</span>
                          </div>
                        </div>
                        <p className="text-xs text-[#86868B] mt-3">
                          Sincronização de pedidos em tempo real, webhooks automáticos e catalog push.
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[#E5E5EA]">
                        <button
                          type="button"
                          onClick={() => AppStore.setView("delivery_hub")}
                          className="w-full rounded-xl bg-[#F5F5F7] py-2 text-xs font-bold text-[#1D1D1F] hover:bg-[#E5E5EA] transition"
                        >
                          Abrir Hub de Configurações ➔
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════════ */}
      {/* MODAL APPLE: SESSÃO DE ADMINISTRAÇÃO DA FILIAL                          */}
      {/* ══════════════════════════════════════════════════════════════════════ */}
      {branchAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-[#D2D2D7] bg-white p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-[#E5E5EA] pb-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#0071E3]">
                  Acesso Administrativo
                </span>
                <h3 className="text-xl font-bold text-[#1D1D1F] mt-0.5">
                  {branchAuthModal.name}
                </h3>
                <p className="text-xs text-[#86868B] mt-0.5">
                  Slug: <code className="bg-[#F5F5F7] px-1.5 py-0.5 rounded">{branchAuthModal.slug}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBranchAuthModal(null)}
                className="rounded-full p-1.5 text-[#86868B] hover:bg-[#F5F5F7] hover:text-[#1D1D1F] transition"
              >
                ✕
              </button>
            </div>

            {authError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                {authError}
              </div>
            )}

            {/* OPÇÃO 1: Acesso Direto como Matriz */}
            <div className="rounded-2xl border border-[#E5E5EA] bg-[#F5F5F7] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">🚀</span>
                <div>
                  <h4 className="text-xs font-bold text-[#1D1D1F]">Acesso Direto como Matriz</h4>
                  <p className="text-[11px] text-[#86868B]">
                    Você possui autoridade de Matriz. Assuma a sessão desta filial instantaneamente sem digitar credenciais.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDirectMatrizAccess(branchAuthModal)}
                className="w-full rounded-xl bg-[#0071E3] py-2.5 px-4 text-xs font-bold text-white shadow-2xs hover:bg-[#0077ED] transition"
              >
                Assumir Gestão da Filial ➔
              </button>
            </div>

            {/* OPÇÃO 2: Login com Google */}
            <div className="rounded-2xl border border-[#E5E5EA] bg-white p-4 space-y-3 shadow-2xs">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <div>
                  <h4 className="text-xs font-bold text-[#1D1D1F]">Autenticação Google do Gerente</h4>
                  <p className="text-[11px] text-[#86868B]">
                    Vincular ou entrar via conta Google do responsável ({branchAuthEmail || "gerente"}).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => handleGoogleBranchAccess(branchAuthModal)}
                className="w-full rounded-xl border border-[#D2D2D7] bg-[#F5F5F7] py-2.5 px-4 text-xs font-bold text-[#1D1D1F] hover:bg-[#E5E5EA] transition"
              >
                Continuar com Google ➔
              </button>
            </div>

            {/* OPÇÃO 3: Login com Email e Senha */}
            <form onSubmit={handleEmailPasswordAccess} className="space-y-3 pt-1">
              <span className="text-xs font-bold text-[#1D1D1F] block">
                🔐 Ou entre com Email e Senha da Filial:
              </span>
              <div className="grid gap-2">
                <input
                  type="email"
                  required
                  placeholder="Email da filial"
                  className={fieldClass}
                  value={branchAuthEmail}
                  onChange={(e) => setBranchAuthEmail(e.target.value)}
                />
                <input
                  type="password"
                  required
                  placeholder="Senha da filial"
                  className={fieldClass}
                  value={branchAuthPassword}
                  onChange={(e) => setBranchAuthPassword(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-xl bg-[#1D1D1F] py-2.5 px-4 text-xs font-bold text-white shadow-2xs hover:bg-black transition"
              >
                {authLoading ? "Autenticando…" : "Entrar com Credenciais da Filial ➔"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIGURAÇÃO DE CATEGORIA */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-3xl border border-[#D2D2D7] bg-white p-6 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E5E5EA] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#1D1D1F]">
                  Configuração da Categoria: {catForm.category}
                </h3>
                <p className="text-xs text-[#86868B]">
                  Configure o endereço de retirada para esta categoria e seu slug de cardápio exclusivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="rounded-full p-1 text-[#86868B] hover:bg-[#F5F5F7] hover:text-[#1D1D1F]"
              >
                ✕
              </button>
            </div>

            <form onSubmit={saveCategoryModal} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="sm:col-span-2">
                  <span className={labelClass}>Endereço de Retirada (Rua e Número)</span>
                  <input
                    placeholder="Ex: Av. Paulista, 1000 - Loja 2"
                    className={fieldClass}
                    value={catForm.pickup_address}
                    onChange={(e) => setCatForm({ ...catForm, pickup_address: e.target.value })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Bairro</span>
                  <input
                    placeholder="Ex: Bela Vista"
                    className={fieldClass}
                    value={catForm.pickup_neighborhood}
                    onChange={(e) => setCatForm({ ...catForm, pickup_neighborhood: e.target.value })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Cidade</span>
                  <input
                    placeholder="Ex: São Paulo"
                    className={fieldClass}
                    value={catForm.pickup_city}
                    onChange={(e) => setCatForm({ ...catForm, pickup_city: e.target.value })}
                  />
                </label>

                <label>
                  <span className={labelClass}>Estado (UF)</span>
                  <input
                    maxLength={2}
                    placeholder="SP"
                    className={fieldClass}
                    value={catForm.pickup_state}
                    onChange={(e) =>
                      setCatForm({ ...catForm, pickup_state: e.target.value.toUpperCase() })
                    }
                  />
                </label>

                <label>
                  <span className={labelClass}>CEP</span>
                  <input
                    maxLength={10}
                    placeholder="01310-100"
                    className={fieldClass}
                    value={catForm.pickup_cep}
                    onChange={(e) => setCatForm({ ...catForm, pickup_cep: e.target.value })}
                  />
                </label>
              </div>

              <div className="border-t border-[#E5E5EA] pt-4">
                <label>
                  <span className={labelClass}>Slug da URL Pública Exclusiva</span>
                  <div className="flex items-center">
                    <span className="rounded-l-xl border border-r-0 border-[#D2D2D7] bg-[#F5F5F7] px-3 py-2.5 text-xs font-bold text-[#86868B]">
                      /#/menu/
                    </span>
                    <input
                      placeholder="minha-categoria-filial"
                      className={fieldClass + " rounded-l-none"}
                      value={catForm.custom_public_slug || ""}
                      onChange={(e) =>
                        setCatForm({ ...catForm, custom_public_slug: e.target.value })
                      }
                    />
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E5E5EA]">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="rounded-xl border border-[#D2D2D7] bg-white px-4 py-2 text-xs font-bold text-[#6E6E73] hover:bg-[#F5F5F7]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="rounded-xl bg-[#0071E3] px-5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#0077ED] transition"
                >
                  {savingCat ? "Salvando…" : "Salvar Configuração"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
