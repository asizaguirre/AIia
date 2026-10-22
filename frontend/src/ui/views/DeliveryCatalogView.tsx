import React, { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ConfiguredDeliveryPlatform,
  DeliveryCatalogItem,
  DeliveryPlatform,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";

const platforms: Array<{ id: DeliveryPlatform; label: string }> = [
  { id: "IFOOD", label: "iFood" },
  { id: "99FOOD", label: "99Food" },
  { id: "RAPPI", label: "Rappi" },
  { id: "UBER_EATS", label: "Uber Eats / Direct" },
  { id: "KEETA", label: "Keeta" },
];

const emptyItem = {
  id: "",
  name: "",
  description: "",
  category: "Geral",
  price: "",
  available: true,
};

const fieldClass =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600";
const labelClass = "mb-1 block text-xs font-medium text-slate-400";

interface DeliveryCatalogViewProps {
  configuredPlatforms: ConfiguredDeliveryPlatform[];
  onPublished: () => void;
}

export const DeliveryCatalogView: React.FC<DeliveryCatalogViewProps> = ({ configuredPlatforms, onPublished }) => {
  const [items, setItems] = useState<DeliveryCatalogItem[]>([]);
  const [form, setForm] = useState(emptyItem);
  const [selectedPlatform, setSelectedPlatform] = useState<DeliveryPlatform>("IFOOD");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);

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
    if (!Number.isFinite(price) || price < 0 || Math.round(price * 100) !== price * 100) {
      setError("Informe um preço válido, com no máximo duas casas decimais.");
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
      });
      setForm(emptyItem);
      setNotice("Item salvo no catálogo deste negócio.");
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
    });
    setNotice(null);
    setError(null);
  };

  const removeItem = async (item: DeliveryCatalogItem) => {
    if (!window.confirm(`Remover "${item.name}" do catálogo deste negócio?`)) return;
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.deleteCatalogItem(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      if (form.id === item.id) setForm(emptyItem);
      setNotice("Item removido do catálogo.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao remover o item.");
    }
  };

  const loadDemo = async () => {
    const examples: Array<Omit<DeliveryCatalogItem, "id" | "created_at" | "updated_at">> = [
      { name: "Prato executivo de demonstração", description: "Frango grelhado, arroz e salada. Item sintético para validar o fluxo.", category: "Pratos principais", price: 29.9, available: true },
      { name: "Suco natural de demonstração", description: "Suco de laranja 300 ml. Item sintético para validar o fluxo.", category: "Bebidas", price: 9.5, available: true },
      { name: "Sobremesa de demonstração", description: "Doce individual. Item sintético para validar o fluxo.", category: "Sobremesas", price: 12, available: false },
    ];
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      for (const item of examples) {
        await DeliveryPlatformManager.saveCatalogItem({ ...item, id: "" });
      }
      setNotice("Três itens sintéticos foram adicionados a este negócio; remova-os quando terminar o teste.");
      await loadCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao criar dados de demonstração.");
    } finally {
      setSaving(false);
    }
  };

  const exportCatalog = () => {
    const configured = configuredPlatforms.find((item) => item.platform === selectedPlatform);
    const exportData = {
      schema_version: "alex-grid-catalog-v1",
      exported_at: new Date().toISOString(),
      target_platform: selectedPlatform,
      merchant_id: configured?.merchant_id || null,
      items: items.map(({ id, name, description, category, price, available }) => ({
        id, name, description, category, price, available,
      })),
      publication_status: "NOT_SENT",
    };
    const file = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `alex-grid-cardapio-${selectedPlatform.toLowerCase()}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("Arquivo de exportação gerado. Ele não foi enviado ao parceiro.");
  };

  const publishToIfoodTestStore = async () => {
    const confirmed = window.confirm(
      "Esta ação criará/atualizará categorias e itens no catálogo da loja de teste iFood autorizada. Continuar?"
    );
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    setPublishResult(null);
    try {
      const result = await DeliveryPlatformManager.syncCatalog("IFOOD");
      const response = result as { items_published?: number; categories_created?: number };
      setPublishResult(
        `Solicitação aceita pelo iFood: ${response.items_published ?? items.length} item(ns) enviado(s), ${response.categories_created ?? 0} categoria(s) criada(s). Confira o resultado no Portal do Parceiro.`
      );
      onPublished();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível publicar o catálogo no iFood.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h2 className="font-semibold text-white">Cardápio do negócio</h2>
            <p className="mt-1 max-w-3xl text-xs text-slate-400">
              O catálogo é persistido no Back-Node e isolado por negócio. Exporte um JSON canônico para revisão.
              Para iFood, autorize a loja de teste e publique com confirmação; os demais parceiros ainda não têm adaptadores.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={saving || items.length > 0} onClick={() => void loadDemo()} className="rounded-lg bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-50">
              Criar dados sintéticos
            </button>
          </div>
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}

        <form onSubmit={saveItem} className="mt-5 grid gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <label><span className={labelClass}>Nome do item</span><input required maxLength={160} className={fieldClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label><span className={labelClass}>Categoria</span><input required maxLength={80} className={fieldClass} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
          <label><span className={labelClass}>Preço (R$)</span><input required type="number" inputMode="decimal" min="0" max="99999999.99" step="0.01" className={fieldClass} value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Descrição</span><textarea maxLength={1000} rows={2} className={fieldClass} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-300"><input type="checkbox" checked={form.available} onChange={(event) => setForm({ ...form, available: event.target.checked })} /> Disponível para venda</label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" disabled={saving} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">{saving ? "Salvando…" : form.id ? "Atualizar item" : "Adicionar item"}</button>
            {form.id && <button type="button" onClick={() => setForm(emptyItem)} className="rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-200 hover:bg-slate-700">Cancelar edição</button>}
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div><h2 className="font-semibold text-white">Revisão e exportação</h2><p className="mt-1 text-xs text-slate-400">Escolha o parceiro para incluir o merchant ID cadastrado no arquivo.</p></div>
          <div className="flex gap-2">
            <select aria-label="Parceiro para exportar" className={fieldClass} value={selectedPlatform} onChange={(event) => setSelectedPlatform(event.target.value as DeliveryPlatform)}>
              {platforms.map((platform) => <option key={platform.id} value={platform.id}>{platform.label}</option>)}
            </select>
            <button type="button" disabled={loading || items.length === 0} onClick={exportCatalog} className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">Baixar JSON</button>
          </div>
        </div>
        {configuredPlatforms.some((item) => item.platform === selectedPlatform) ? (
          <p className="mt-3 text-xs text-emerald-300">Plataforma cadastrada no Grid. Confira o estado de autorização antes de qualquer envio.</p>
        ) : (
          <p className="mt-3 text-xs text-amber-200">Plataforma ainda não cadastrada. O arquivo pode ser exportado para teste local.</p>
        )}
        {selectedPlatform === "IFOOD" && (() => {
          const ifood = configuredPlatforms.find((item) => item.platform === "IFOOD");
          const authorized = ifood?.status === "ACTIVE";
          return (
            <div className="mt-4 rounded-xl border border-rose-900/50 bg-rose-950/20 p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-sm font-semibold text-white">Publicar na loja de teste iFood</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {authorized
                      ? "A ação cria categorias ausentes e envia os itens do catálogo local para o merchant autorizado."
                      : "Conclua a autorização e o teste de conexão na aba APIs e agentes antes de publicar."}
                  </p>
                </div>
                <button type="button" disabled={saving || loading || items.length === 0 || !authorized || !navigator.onLine} onClick={() => void publishToIfoodTestStore()} className="shrink-0 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50">
                  {saving ? "Enviando…" : "Publicar no iFood"}
                </button>
              </div>
              {publishResult && <p role="status" className="mt-3 text-sm text-emerald-200">{publishResult}</p>}
            </div>
          );
        })()}
        <div className="mt-4 overflow-x-auto">
          {loading ? <p className="py-5 text-sm text-slate-400">Carregando itens…</p> : items.length === 0 ? (
            <p className="py-5 text-sm text-slate-400">Nenhum item cadastrado. Adicione um item ou crie dados sintéticos para testar o fluxo.</p>
          ) : (
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="text-xs uppercase text-slate-500"><tr><th className="py-2">Item</th><th>Categoria</th><th>Preço</th><th>Disponibilidade</th><th>Ações</th></tr></thead>
              <tbody>{items.map((item) => (
                <tr key={item.id} className="border-t border-slate-800">
                  <td className="py-3"><span className="font-medium text-white">{item.name}</span><span className="block max-w-sm truncate text-xs text-slate-400">{item.description}</span></td>
                  <td className="text-slate-300">{item.category}</td>
                  <td className="text-slate-300">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(item.price)}</td>
                  <td className={item.available ? "text-emerald-300" : "text-slate-500"}>{item.available ? "Disponível" : "Indisponível"}</td>
                  <td><div className="flex gap-2"><button type="button" onClick={() => editItem(item)} className="text-indigo-300 hover:text-indigo-200">Editar</button><button type="button" onClick={() => void removeItem(item)} className="text-rose-300 hover:text-rose-200">Remover</button></div></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
