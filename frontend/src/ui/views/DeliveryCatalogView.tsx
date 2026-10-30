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
  { id: "UBER_EATS", label: "Uber Eats / Direct", color: "#06C167", bg: "#DCFCE7" },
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

const fieldClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 shadow-sm";
const labelClass = "mb-1 block text-xs font-bold text-slate-700";

export const DeliveryCatalogView: React.FC = () => {
  const [items, setItems] = useState<DeliveryCatalogItem[]>([]);
  const [configuredPlatforms, setConfiguredPlatforms] = useState<ConfiguredDeliveryPlatform[]>([]);
  const [branches, setBranches] = useState<DeliveryBranch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState("");
  const [categoryConfigs, setCategoryConfigs] = useState<CategoryLocationConfig[]>([]);
  const [form, setForm] = useState(emptyItem);
  const [branchForm, setBranchForm] = useState(emptyBranch);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState<CategoryLocationConfig>(emptyCategoryConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);
  const [section, setSection] = useState<"products" | "categories" | "public" | "branches">("products");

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
    const slug = branchForm.slug.trim().toLowerCase()
      || branchForm.name.trim().toLowerCase().normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
    try {
      const saved = await DeliveryPlatformManager.saveBranch({
        ...branchForm,
        name: branchForm.name.trim(),
        slug,
        title: branchForm.title.trim() || branchForm.name.trim(),
      });
      setBranches((previous) => [...previous.filter((branch) => branch.branch_id !== saved.branch_id), saved]);
      setActiveBranchId(saved.branch_id);
      setForm({ ...emptyItem, branch_id: saved.branch_id });
      setBranchForm(emptyBranch);
      setNotice(`Filial "${saved.name}" criada. Cadastre os produtos na aba de produtos para montar o cardápio.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar a filial.");
    } finally {
      setSavingCat(false);
    }
  };

  // Todas as categorias presentes nos itens cadastrados
  const allCategories = [...new Set(items.map((item) => item.category))];
  const visibleItems = items.filter((item) => (item.branch_id || "") === activeBranchId);

  return (
    <div className="space-y-6">
      {/* Abas Superiores */}
      <nav aria-label="Seções de produtos" className="flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSection("products")}
          className={
            section === "products"
              ? "rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm"
              : "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
          }
        >
          🍔 Produtos da Loja
        </button>
        <button
          type="button"
          onClick={() => setSection("categories")}
          className={
            section === "categories"
              ? "rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm"
              : "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
          }
        >
          📍 Endereços de Retirada & Páginas por Categoria ({allCategories.length})
        </button>
        <button
          type="button"
          onClick={() => setSection("branches")}
          className={
            section === "branches"
              ? "rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm"
              : "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
          }
        >
          🏬 Filiais ({branches.length})
        </button>
        <button
          type="button"
          onClick={() => setSection("public")}
          className={
            section === "public"
              ? "rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm"
              : "rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
          }
        >
          🌐 Menu Público Principal
        </button>
      </nav>

      {section === "public" ? (
        <PublicMenuEditorView />
      ) : section === "categories" ? (
        /* ABA 2: GERENCIAMENTO DE ENDEREÇOS E PÁGINAS POR CATEGORIA */
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold text-slate-900">
                Endereços de Retirada & Páginas Públicas por Categoria
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Permita que categorias específicas tenham seu próprio endereço de retirada (filial, dark kitchen, ponto parceiro)
                e uma página pública dedicada com link próprio. Várias lojas podem compartilhar ou operar sob o mesmo cardápio principal.
              </p>
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 shadow-sm">{error}</p>}
            {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 shadow-sm">{notice}</p>}

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {allCategories.map((catName) => {
                const cfg = categoryConfigs.find((c) => c.category.toLowerCase() === catName.toLowerCase());
                const count = items.filter((i) => i.category.toLowerCase() === catName.toLowerCase()).length;
                const hasAddress = Boolean(cfg?.pickup_address);
                const hasCustomPage = Boolean(cfg?.custom_public_slug);

                return (
                  <div key={catName} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-300 transition flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-extrabold text-base text-slate-900">{catName}</h3>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          {count} produto(s)
                        </span>
                      </div>

                      <div className="mt-3 space-y-2 text-xs text-slate-600">
                        <div className="flex items-start gap-1.5">
                          <span className="font-bold text-slate-700">📍 Retirada:</span>
                          <span>
                            {hasAddress
                              ? `${cfg!.pickup_address}, ${cfg!.pickup_neighborhood || ""} - ${cfg!.pickup_city || ""}`
                              : "Mesmo endereço da loja principal"}
                          </span>
                        </div>

                        <div className="flex items-start gap-1.5">
                          <span className="font-bold text-slate-700">🌐 Página Própria:</span>
                          {hasCustomPage ? (
                            <a
                              href={`/#/menu/${encodeURIComponent(cfg!.custom_public_slug!)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-bold text-indigo-600 hover:underline"
                            >
                              /{cfg!.custom_public_slug} ↗
                            </a>
                          ) : (
                            <span className="text-slate-400">Usa página pública geral</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
                      <button
                        type="button"
                        onClick={() => openCategoryEdit(catName)}
                        className="rounded-xl bg-indigo-50 px-3.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
                      >
                        ⚙️ Configurar Endereço / Página
                      </button>
                    </div>
                  </div>
                );
              })}

              {allCategories.length === 0 && (
                <div className="col-span-full py-8 text-center text-slate-400">
                  Nenhuma categoria cadastrada ainda. Cadastre produtos na aba ao lado para configurar seus endereços e páginas.
                </div>
              )}
            </div>
          </section>
        </div>
      ) : section === "branches" ? (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold text-slate-900">Filiais e cardápios próprios</h2>
              <p className="mt-1 text-sm text-slate-600">
                Cada filial tem endereço, página pública e catálogo separados da loja principal.
              </p>
            </div>
            {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">{error}</p>}
            {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">{notice}</p>}
            <form onSubmit={(event) => void saveBranch(event)} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>
                <span className={labelClass}>Nome da filial *</span>
                <input required maxLength={120} className={fieldClass} placeholder="Ex.: Unidade Centro" value={branchForm.name} onChange={(event) => setBranchForm({ ...branchForm, name: event.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Título do cardápio</span>
                <input maxLength={120} className={fieldClass} placeholder="Ex.: Cardápio - Unidade Centro" value={branchForm.title} onChange={(event) => setBranchForm({ ...branchForm, title: event.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Slug da página pública</span>
                <input maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" className={fieldClass} placeholder="Gerado a partir do nome da filial" value={branchForm.slug} onChange={(event) => setBranchForm({ ...branchForm, slug: event.target.value.toLowerCase() })} />
              </label>
              <label className="sm:col-span-2">
                <span className={labelClass}>Endereço de retirada *</span>
                <input required maxLength={255} className={fieldClass} placeholder="Rua e número" value={branchForm.pickup_address} onChange={(event) => setBranchForm({ ...branchForm, pickup_address: event.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Bairro</span>
                <input maxLength={100} className={fieldClass} value={branchForm.pickup_neighborhood} onChange={(event) => setBranchForm({ ...branchForm, pickup_neighborhood: event.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Cidade *</span>
                <input required maxLength={100} className={fieldClass} value={branchForm.pickup_city} onChange={(event) => setBranchForm({ ...branchForm, pickup_city: event.target.value })} />
              </label>
              <label>
                <span className={labelClass}>Estado (UF)</span>
                <input maxLength={2} className={fieldClass} value={branchForm.pickup_state} onChange={(event) => setBranchForm({ ...branchForm, pickup_state: event.target.value.toUpperCase() })} />
              </label>
              <label>
                <span className={labelClass}>CEP</span>
                <input maxLength={10} className={fieldClass} value={branchForm.pickup_cep} onChange={(event) => setBranchForm({ ...branchForm, pickup_cep: event.target.value })} />
              </label>
              <label className="sm:col-span-2 lg:col-span-3">
                <span className={labelClass}>Descrição da página</span>
                <textarea maxLength={500} rows={2} className={fieldClass} value={branchForm.description} onChange={(event) => setBranchForm({ ...branchForm, description: event.target.value })} />
              </label>
              <label className="sm:col-span-2 lg:col-span-3">
                <span className={labelClass}>Instruções para retirada / entregador</span>
                <input maxLength={500} className={fieldClass} value={branchForm.pickup_notes} onChange={(event) => setBranchForm({ ...branchForm, pickup_notes: event.target.value })} />
              </label>
              <div className="sm:col-span-2 lg:col-span-3">
                <button type="submit" disabled={savingCat} className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50">
                  {savingCat ? "Salvando…" : "Criar filial"}
                </button>
              </div>
            </form>
          </section>
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {branches.map((branch) => {
              const branchItems = items.filter((item) => item.branch_id === branch.branch_id);
              return (
                <article key={branch.branch_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="font-bold text-slate-900">{branch.name}</h3><p className="mt-1 text-xs text-slate-500">{branch.title}</p></div>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">{branchItems.length} produto(s)</span>
                  </div>
                  <p className="mt-4 text-sm text-slate-700">
                    {branch.pickup_address}{branch.pickup_neighborhood ? `, ${branch.pickup_neighborhood}` : ""}
                    {branch.pickup_city ? ` - ${branch.pickup_city}` : ""}{branch.pickup_state ? `/${branch.pickup_state}` : ""}
                  </p>
                  <a href={`/#/menu/${encodeURIComponent(branch.slug)}`} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
                    Abrir página pública /{branch.slug} ↗
                  </a>
                  <button type="button" onClick={() => { setActiveBranchId(branch.branch_id); setForm({ ...emptyItem, branch_id: branch.branch_id }); setSection("products"); }} className="mt-4 block rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    Gerenciar cardápio da filial
                  </button>
                </article>
              );
            })}
            {branches.length === 0 && <p className="col-span-full rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">Nenhuma filial cadastrada.</p>}
          </section>
        </div>
      ) : (
        /* ABA 1: PRODUTOS DA LOJA */
        <div className="space-y-6">
          <label className="block max-w-sm rounded-xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-600">
            Cardápio em edição
            <select
              value={activeBranchId}
              onChange={(event) => {
                setActiveBranchId(event.target.value);
                setForm({ ...emptyItem, branch_id: event.target.value });
              }}
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="">Loja principal</option>
              {branches.map((branch) => <option key={branch.branch_id} value={branch.branch_id}>{branch.name}</option>)}
            </select>
          </label>
          {/* Formulário de Cadastro e Edição de Produtos */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {form.id ? "Editar Produto Cadastrado" : "Cadastrar Novo Produto"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Defina o preço, dados do item e selecione exatamente em quais parceiros de delivery este produto será publicado.
                </p>
              </div>
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 shadow-sm">{error}</p>}
            {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 shadow-sm">{notice}</p>}
            {publishResult && <p role="status" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-800 shadow-sm">{publishResult}</p>}

            <form onSubmit={saveItem} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label>
                  <span className={labelClass}>Nome do Produto *</span>
                  <input required maxLength={160} placeholder="Ex: X-Burger Artesanal com Fritas" className={fieldClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </label>
                <div>
                  <label>
                    <span className={labelClass}>Categoria *</span>
                    <input required maxLength={80} placeholder="Ex: Lanches, Bebidas..." list="partner-category-options" className={fieldClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                    <datalist id="partner-category-options">
                      {[...new Set(items.map((item) => item.category))].map((category) => <option key={category} value={category} />)}
                    </datalist>
                  </label>
                  <span className="mt-1 block text-[11px] text-slate-500">
                    💡 Cada categoria pode ter endereço de retirada próprio e página pública exclusiva.
                  </span>
                </div>
                <label>
                  <span className={labelClass}>Preço (R$) *</span>
                  <input required type="number" step="0.01" min="0.01" placeholder="Ex: 32.50" className={fieldClass} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
                </label>
              </div>

              {/* SELEÇÃO DE PLATAFORMAS PARCEIRAS PARA ESTE PRODUTO */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                      Plataformas Parceiras para Publicação deste Produto
                    </span>
                    <p className="text-xs text-slate-500">
                      Escolha quais parceiros receberão este item. Você pode publicar em todos ou apenas nos selecionados.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={selectAllPlatforms}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50 shadow-2xs"
                    >
                      ✓ Publicar em Todas
                    </button>
                    <button
                      type="button"
                      onClick={deselectAllPlatforms}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 shadow-2xs"
                    >
                      Desmarcar Todas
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
                            ? "bg-white border-2 shadow-xs"
                            : "bg-white/60 border-slate-200 opacity-60 hover:opacity-90"
                        }`}
                        style={{ borderColor: isSelected ? plat.color : undefined }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => togglePlatform(plat.id)}
                          className="rounded text-indigo-600 h-4 w-4"
                        />
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px] font-black text-white"
                            style={{ backgroundColor: plat.color }}
                          >
                            {plat.label.charAt(0)}
                          </span>
                          <span className="text-xs font-bold text-slate-800 truncate">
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
                  <textarea maxLength={1000} rows={2} placeholder="Ingredientes, acompanhamentos, porção..." className={fieldClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </label>
                <label>
                  <span className={labelClass}>Foto do Produto</span>
                  <input type="file" accept="image/*" disabled={saving} className="block w-full text-xs text-slate-500 file:mr-3 file:rounded-xl file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700" onChange={(e) => void uploadProductImage(e.target.files?.[0])} />
                </label>
                <label className="flex items-center gap-2 self-center pt-4 text-sm font-semibold text-slate-700">
                  <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} className="rounded text-indigo-600" />
                  Disponível para venda imediata
                </label>
              </div>

              <div className="flex flex-wrap gap-3 pt-4 border-t border-slate-100">
                <button type="submit" disabled={saving} className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50 transition">
                  {saving ? "Salvando…" : form.id ? "Atualizar produto" : "Cadastrar produto"}
                </button>
                {form.id && (
                  <button type="button" onClick={() => setForm({ ...emptyItem, branch_id: activeBranchId })} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">
                    Cancelar Edição
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Publicação genérica e tabela do catálogo */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Catálogo de produtos</h3>
                <p className="text-xs text-slate-500">Sincronize com as integrações configuradas para o negócio.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void publishCatalog()} disabled={saving || items.length === 0} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50">
                  {saving ? "Sincronizando…" : "Sincronizar em todas as integrações"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500">
                    <th className="py-3 px-2">Produto</th>
                    <th className="py-3 px-2">Categoria</th>
                    <th className="py-3 px-2">Preço</th>
                    <th className="py-3 px-2">Status</th>
                    <th className="py-3 px-2">Plataformas Selecionadas</th>
                    <th className="py-3 px-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleItems.map((item) => {
                    const targets = item.target_platforms ?? ALL_PLATFORMS.map((p) => p.id);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="py-3 px-2 font-bold text-slate-900">{item.name}</td>
                        <td className="py-3 px-2">
                          <button
                            type="button"
                            onClick={() => openCategoryEdit(item.category)}
                            title="Clique para configurar o endereço e página desta categoria"
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            <span>{item.category}</span>
                            <span>⚙️</span>
                          </button>
                        </td>
                        <td className="py-3 px-2 font-semibold text-slate-900">R$ {item.price.toFixed(2)}</td>
                        <td className="py-3 px-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${item.available ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                            {item.available ? "Disponível" : "Pausado"}
                          </span>
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {targets.map((tid) => {
                              const meta = ALL_PLATFORMS.find((p) => p.id === tid);
                              if (!meta) return null;
                              const cfg = configuredPlatforms.find((platform) => platform.platform === tid);
                              const linkMeta = PLATFORM_LINKS[tid];
                              if (!cfg || !linkMeta) {
                                return (
                                  <span
                                    key={tid}
                                    className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-black text-white"
                                    style={{ backgroundColor: meta.color }}
                                    title={`Selecionada para publicação no ${meta.label}`}
                                  >
                                    {meta.label}
                                  </span>
                                );
                              }
                              return (
                                <a
                                  key={tid}
                                  href={linkMeta.getUrl(cfg.merchant_id, item)}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={`Abrir ${item.name} no ${linkMeta.name}`}
                                  style={{
                                    backgroundColor: linkMeta.bgColor,
                                    color: linkMeta.color,
                                    borderColor: `${linkMeta.color}40`,
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold shadow-2xs hover:opacity-85 transition"
                                >
                                  <span>{linkMeta.name}</span>
                                  <span>↗</span>
                                  </a>
                              );
                            })}
                            {targets.length === 0 && <span className="text-[11px] text-slate-400 italic">Nenhuma plataforma selecionada</span>}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-right space-x-2">
                          <button type="button" onClick={() => editItem(item)} className="text-xs font-bold text-indigo-600 hover:underline">
                            Editar
                          </button>
                          <button type="button" onClick={() => void removeItem(item.id)} className="text-xs font-bold text-red-600 hover:underline">
                            Remover
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Nenhum produto cadastrado neste cardápio.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* MODAL DE CONFIGURAÇÃO DE CATEGORIA: ENDEREÇO & PÁGINA DEDICADA */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Configuração da Categoria: {catForm.category}
                </h3>
                <p className="text-xs text-slate-500">
                  Configure o endereço de retirada para esta categoria e seu slug de cardápio exclusivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={saveCategoryModal} className="mt-4 space-y-4">
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs text-indigo-900">
                💡 <b>Várias Lojas / Dark Kitchens:</b> se esta categoria é produzida ou retirada em um endereço diferente da loja principal (ou por uma filial parceira), preencha o endereço abaixo.
              </div>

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
                    onChange={(e) => setCatForm({ ...catForm, pickup_state: e.target.value.toUpperCase() })}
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

                <label className="sm:col-span-2">
                  <span className={labelClass}>Instruções para Retirada / Entregador</span>
                  <input
                    placeholder="Ex: Retirar no balcão 2 dos fundos, falar com gerente"
                    className={fieldClass}
                    value={catForm.pickup_notes}
                    onChange={(e) => setCatForm({ ...catForm, pickup_notes: e.target.value })}
                  />
                </label>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <h4 className="text-sm font-bold text-slate-800 mb-2">
                  Página Pública Exclusiva da Categoria
                </h4>

                <div className="space-y-3">
                  <label>
                    <span className={labelClass}>Slug da URL Pública</span>
                    <div className="flex items-center">
                      <span className="rounded-l-xl border border-r-0 border-slate-300 bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-500">
                        /#/menu/
                      </span>
                      <input
                        placeholder="minha-categoria-filial"
                        className={fieldClass + " rounded-l-none"}
                        value={catForm.custom_public_slug || ""}
                        onChange={(e) => setCatForm({ ...catForm, custom_public_slug: e.target.value })}
                      />
                    </div>
                  </label>

                  <label>
                    <span className={labelClass}>Título da Página</span>
                    <input
                      placeholder="Ex: Cardápio Especial - Filial Jardins"
                      className={fieldClass}
                      value={catForm.page_title || ""}
                      onChange={(e) => setCatForm({ ...catForm, page_title: e.target.value })}
                    />
                  </label>

                  <label>
                    <span className={labelClass}>Descrição de Apresentação</span>
                    <textarea
                      rows={2}
                      placeholder="Ex: Pedidos atendidos exclusivamente pela nossa unidade Jardins com entrega rápida na região."
                      className={fieldClass}
                      value={catForm.page_description || ""}
                      onChange={(e) => setCatForm({ ...catForm, page_description: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50"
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
