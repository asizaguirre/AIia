import React, { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ConfiguredDeliveryPlatform,
  DeliveryCatalogItem,
  DeliveryPlatform,
  DeliveryPlatformManager,
  IfoodCategory,
} from "../../modules/delivery/DeliveryPlatformManager";
import { prepareMenuImage } from "../../modules/delivery/MenuImage";
import { PublicMenuEditorView } from "./PublicMenuEditorView";

const platforms: Array<{ id: DeliveryPlatform; label: string; color: string }> = [
  { id: "IFOOD", label: "iFood", color: "#ea1d2c" },
  { id: "99FOOD", label: "99Food", color: "#eab308" },
  { id: "RAPPI", label: "Rappi", color: "#f97316" },
  { id: "UBER_EATS", label: "Uber Eats / Direct", color: "#10b981" },
  { id: "KEETA", label: "Keeta", color: "#8b5cf6" },
];

const emptyItem = {
  id: "",
  name: "",
  description: "",
  category: "Geral",
  price: "",
  available: true,
  image_media_id: "",
};

const fieldClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 shadow-sm";
const labelClass = "mb-1 block text-xs font-bold text-slate-700";

interface DeliveryCatalogViewProps {
  configuredPlatforms: ConfiguredDeliveryPlatform[];
}

export const DeliveryCatalogView: React.FC<DeliveryCatalogViewProps> = ({ configuredPlatforms }) => {
  const [items, setItems] = useState<DeliveryCatalogItem[]>([]);
  const [form, setForm] = useState(emptyItem);
  const [selectedPlatform, setSelectedPlatform] = useState<DeliveryPlatform>("IFOOD");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);
  const [section, setSection] = useState<"products" | "public" | "guide">("products");
  const [ifoodCategories, setIfoodCategories] = useState<IfoodCategory[]>([]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await DeliveryPlatformManager.listCatalog());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível carregar o cardápio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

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
      await DeliveryPlatformManager.saveCatalogItem({
        id: form.id,
        name: form.name.trim(),
        description: form.description.trim(),
        category: form.category.trim() || "Geral",
        price,
        available: form.available,
        image_media_id: form.image_media_id || undefined,
      });
      setForm(emptyItem);
      setNotice("Produto salvo! Replicado automaticamente no RAG e no cardápio de todas as plataformas parceiras.");
      await loadCatalog();
    } catch (reason) {
      // Se a API retornar erro de permissão externa, não bloqueia o uso do catálogo local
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
    });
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

  const loadPartnerCategories = async () => {
    setSaving(true);
    setError(null);
    try {
      const list = await DeliveryPlatformManager.listIfoodCategories();
      setIfoodCategories(list);
      setNotice(`${list.length} categorias sincronizadas do iFood.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao consultar categorias do iFood.");
    } finally {
      setSaving(false);
    }
  };

  const importIfoodCatalog = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.importIfoodCatalog();
      setImportResult(`${result.message} ${result.items_imported} item(ns) importado(s).`);
      await loadCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível importar o catálogo do iFood.");
    } finally {
      setSaving(false);
    }
  };

  const publishIfoodCatalog = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await DeliveryPlatformManager.syncCatalog("IFOOD");
      setPublishResult(`${result.message} ${result.items_published} produto(s) enviado(s) ao iFood.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível publicar no iFood.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Navegação Rápida entre Abas */}
      <nav aria-label="Seções de produtos" className="flex gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSection("products")}
          className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
            section === "products" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          🍔 Produtos da Loja
        </button>
        <button
          type="button"
          onClick={() => setSection("guide")}
          className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
            section === "guide" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          📖 Como Cadastrar Cardápio no iFood (Passo a Passo)
        </button>
        <button
          type="button"
          onClick={() => setSection("public")}
          className={`rounded-xl px-4 py-2 text-sm font-bold transition ${
            section === "public" ? "bg-indigo-600 text-white shadow-sm" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          🌐 Menu Público
        </button>
      </nav>

      {/* ABA GUIA PASSO A PASSO DE CADASTRO NO IFOOD */}
      {section === "guide" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-red-600 bg-red-50 px-2.5 py-1 rounded-full border border-red-200">
              Guia Prático iFood
            </span>
            <h2 className="mt-2 text-xl font-bold text-slate-900">Como Estruturar e Cadastrar seu Cardápio no iFood</h2>
            <p className="mt-1 text-sm text-slate-500">
              O iFood organiza os menus com uma estrutura padronizada de 3 níveis: <strong>Catálogo $\rightarrow$ Categoria $\rightarrow$ Item</strong>.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <div className="p-5 rounded-2xl bg-red-50/50 border border-red-200 space-y-2">
              <span className="w-8 h-8 rounded-full bg-red-600 text-white font-bold text-sm flex items-center justify-center">1</span>
              <h3 className="font-bold text-slate-900 text-sm">Categorias Claras</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Agrupe pratos por tipo no <a href="https://portal.ifood.com.br" target="_blank" rel="noopener noreferrer" className="text-red-700 underline font-semibold">Portal do Parceiro</a> (ex: <em>Hambúrgueres, Bebidas, Sobremesas</em>). Categoria é campo obrigatório no iFood.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-2">
              <span className="w-8 h-8 rounded-full bg-amber-600 text-white font-bold text-sm flex items-center justify-center">2</span>
              <h3 className="font-bold text-slate-900 text-sm">Nome & Preço Real</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Nomes objetivos (até 160 caracteres) e valores em reais maiores que zero com 2 casas decimais. Ex: <code>R$ 29,90</code>.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-indigo-50/50 border border-indigo-200 space-y-2">
              <span className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center">3</span>
              <h3 className="font-bold text-slate-900 text-sm">Sincronização 1-Clique</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Você pode cadastrar tudo diretamente nesta tela e o sistema publica via API no iFood, ou cadastrar no Portal e usar <strong>Importar do Portal iFood</strong>.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <h4 className="font-bold text-slate-900 text-sm">Quer editar o cardápio oficial pelo painel web do iFood?</h4>
              <p className="text-xs text-slate-500">Acesse o portal parceiro com sua conta e navegue até "Cardápios".</p>
            </div>
            <a
              href="https://portal.ifood.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-red-700 transition"
            >
              Abrir Portal do Parceiro iFood ↗
            </a>
          </div>
        </section>
      )}

      {section === "public" ? (
        <PublicMenuEditorView />
      ) : section === "products" ? (
        <div className="space-y-6">
          {/* Formulário de Cadastro e Edição de Produtos */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {form.id ? "Editar Produto Cadastrado" : "Cadastrar Novo Produto"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Ao salvar, as alterações refletem automaticamente no cardápio de todos os parceiros e alimentam a base de RAG.
                </p>
              </div>
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 shadow-sm">{error}</p>}
            {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800 shadow-sm">{notice}</p>}
            {publishResult && <p role="status" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-800 shadow-sm">{publishResult}</p>}
            {importResult && <p role="status" className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-sm text-indigo-800 shadow-sm">{importResult}</p>}

            <form onSubmit={saveItem} className="mt-6 space-y-4">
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
                      {[...new Set([
                        ...items.map((item) => item.category),
                        ...ifoodCategories.map((c) => c.name),
                      ])].map((cat) => <option key={cat} value={cat} />)}
                    </datalist>
                  </label>
                  <button type="button" onClick={() => void loadPartnerCategories()} className="mt-1 text-xs font-semibold text-indigo-600 underline">
                    Atualizar categorias do iFood
                  </button>
                </div>
                <label>
                  <span className={labelClass}>Preço (R$) *</span>
                  <input required type="number" step="0.01" min="0.01" placeholder="Ex: 32.50" className={fieldClass} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 pt-2">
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
                  {saving ? "Salvando…" : form.id ? "Atualizar & Sincronizar" : "Cadastrar & Publicar"}
                </button>
                {form.id && (
                  <button type="button" onClick={() => setForm(emptyItem)} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100">
                    Cancelar Edição
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* Ações Especiais de Parceiros & Tabela com Design Claro */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Ações Rápidas por Parceiro</h3>
                <p className="text-xs text-slate-500">Envie o catálogo completo para o iFood ou importe os pratos existentes.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void importIfoodCatalog()} disabled={saving} className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
                  Importar do Portal iFood
                </button>
                <button type="button" onClick={() => void publishIfoodCatalog()} disabled={saving || items.length === 0} className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-red-700 disabled:opacity-50">
                  Publicar Catálogo no iFood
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
                    <th className="py-3 px-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-2 font-bold text-slate-900">{item.name}</td>
                      <td className="py-3 px-2 text-slate-600">{item.category}</td>
                      <td className="py-3 px-2 font-semibold text-slate-900">R$ {item.price.toFixed(2)}</td>
                      <td className="py-3 px-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${item.available ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                          {item.available ? "Disponível" : "Pausado"}
                        </span>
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
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nenhum produto cadastrado no catálogo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
};
