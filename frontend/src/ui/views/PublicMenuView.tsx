import React, { useEffect, useMemo, useState } from "react";
import {
  DeliveryCatalogItem,
  DeliveryPlatformManager,
} from "../../modules/delivery/DeliveryPlatformManager";

interface PublicMenu {
  title: string;
  description: string;
  accent_color: string;
  logo_url: string | null;
  items: DeliveryCatalogItem[];
}

export const PublicMenuView: React.FC<{ slug: string }> = ({ slug }) => {
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenu(slug)
      .then((result) => {
        if (!cancelled) setMenu(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar este menu.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [slug]);

  const selected = useMemo(
    () => menu?.items.filter((item) => (quantities[item.id] || 0) > 0) || [],
    [menu, quantities]
  );
  const total = selected.reduce((sum, item) => sum + item.price * quantities[item.id], 0);
  const money = (value: number) => new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);

  const changeQuantity = (itemId: string, delta: number) => {
    setQuantities((current) => {
      const next = Math.max(0, Math.min(30, (current[itemId] || 0) + delta));
      return { ...current, [itemId]: next };
    });
    setSuccess(null);
  };

  const submitOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!menu || selected.length === 0) {
      setError("Adicione pelo menos um produto ao pedido.");
      return;
    }
    setSending(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await DeliveryPlatformManager.submitPublicMenuOrder(slug, {
        customer_name: customerName.trim(),
        customer_phone: customerPhone,
        notes: notes.trim(),
        items: selected.map((item) => ({ id: item.id, quantity: quantities[item.id] })),
      });
      setSuccess(`${result.message} Número do pedido: ${result.order_id}`);
      setQuantities({});
      setCustomerName("");
      setCustomerPhone("");
      setNotes("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-300">Carregando menu…</main>;
  }
  if (!menu) {
    return <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-center text-slate-300">{error || "Este menu não está disponível."}</main>;
  }

  const groups = menu.items.reduce((result, item) => {
    const group = result.get(item.category) || [];
    group.push(item);
    result.set(item.category, group);
    return result;
  }, new Map<string, DeliveryCatalogItem[]>());

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100" style={{ "--menu-accent": menu.accent_color } as React.CSSProperties}>
      <header className="border-b border-slate-800 bg-slate-900">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-6 sm:px-6">
          {menu.logo_url && <img src={menu.logo_url} alt="" className="h-16 w-16 rounded-2xl object-cover" />}
          <div>
            <h1 className="text-2xl font-bold" style={{ color: menu.accent_color }}>{menu.title}</h1>
            {menu.description && <p className="mt-1 max-w-2xl text-sm text-slate-400">{menu.description}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-8 lg:grid-cols-[1fr_350px] sm:px-6">
        <section className="space-y-8">
          {menu.items.length === 0 ? (
            <p className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-slate-400">A loja ainda não publicou produtos disponíveis.</p>
          ) : Array.from(groups.entries()).map(([category, items]) => (
            <section key={category}>
              <h2 className="mb-3 border-b border-slate-800 pb-2 text-lg font-semibold">{category}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {items.map((item) => (
                  <article key={item.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    {item.image_url && <img src={item.image_url} alt="" className="h-44 w-full object-cover" loading="lazy" />}
                    <div className="p-4">
                      <h3 className="font-semibold">{item.name}</h3>
                      {item.description && <p className="mt-1 text-sm text-slate-400">{item.description}</p>}
                      <div className="mt-4 flex items-center justify-between">
                        <strong style={{ color: menu.accent_color }}>{money(item.price)}</strong>
                        <div className="flex items-center gap-3">
                          <button type="button" aria-label={`Remover ${item.name}`} onClick={() => changeQuantity(item.id, -1)} className="h-8 w-8 rounded-full bg-slate-800">−</button>
                          <span className="min-w-4 text-center">{quantities[item.id] || 0}</span>
                          <button type="button" aria-label={`Adicionar ${item.name}`} onClick={() => changeQuantity(item.id, 1)} className="h-8 w-8 rounded-full text-white" style={{ backgroundColor: menu.accent_color }}>+</button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </section>

        <aside className="h-fit rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:sticky lg:top-6">
          <h2 className="text-lg font-semibold">Seu pedido</h2>
          {selected.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">Adicione produtos para montar o pedido.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {selected.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span>{quantities[item.id]} × {item.name}</span>
                  <span>{money(item.price * quantities[item.id])}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 border-t border-slate-800 pt-3 text-right font-bold">Total {money(total)}</p>
          <form onSubmit={submitOrder} className="mt-4 space-y-3">
            <label className="block text-xs text-slate-400">Seu nome<input required maxLength={120} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></label>
            <label className="block text-xs text-slate-400">Telefone<input required type="tel" maxLength={20} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} /></label>
            <label className="block text-xs text-slate-400">Observações (opcional)<textarea maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            {success && <p role="status" className="text-sm text-emerald-300">{success}</p>}
            <p className="text-xs text-slate-500">O pedido será enviado à loja para confirmação. Nenhum pagamento será cobrado nesta página.</p>
            <button disabled={sending || selected.length === 0} className="w-full rounded-lg py-3 text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: menu.accent_color }}>
              {sending ? "Enviando pedido…" : "Enviar pedido"}
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
};
