import React, { useEffect, useState } from "react";
import {
  DeliveryPlatformManager,
  PublicMenuSettings,
} from "../../modules/delivery/DeliveryPlatformManager";
import { prepareMenuImage } from "../../modules/delivery/MenuImage";

const fieldClass =
  "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white";

export const PublicMenuEditorView: React.FC = () => {
  const [settings, setSettings] = useState<PublicMenuSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenuSettings()
      .then((value) => {
        if (!cancelled) setSettings(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar o menu público.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  const update = (patch: Partial<PublicMenuSettings>) => {
    setSettings((current) => current ? { ...current, ...patch } : current);
    setNotice(null);
  };

  const uploadLogo = async (file?: File) => {
    if (!file || !settings) return;
    setSaving(true);
    setError(null);
    try {
      const dataUrl = await prepareMenuImage(file);
      const mediaId = await DeliveryPlatformManager.uploadPublicMenuImage(dataUrl);
      update({ logo_media_id: mediaId });
      setNotice("Imagem da loja enviada.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar a imagem.");
    } finally {
      setSaving(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await DeliveryPlatformManager.savePublicMenuSettings(settings);
      setNotice(settings.published ? "Menu público salvo e publicado." : "Menu público salvo como rascunho.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar o menu público.");
    } finally {
      setSaving(false);
    }
  };

  const publicUrl = settings
    ? `${window.location.origin}${window.location.pathname}#/menu/${settings.slug}`
    : "";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setNotice("Link do menu copiado.");
    } catch {
      setError("Não foi possível copiar o link. Copie o endereço exibido manualmente.");
    }
  };

  if (loading) return <p className="py-8 text-center text-sm text-slate-400">Carregando configurações do menu…</p>;
  if (!settings) return <p role="alert" className="rounded-lg bg-rose-950 p-3 text-sm text-rose-200">{error || "Configuração do menu indisponível."}</p>;

  return (
    <form onSubmit={save} className="space-y-5">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <h2 className="font-semibold text-white">Menu público da loja</h2>
        <p className="mt-1 text-xs text-slate-400">
          Personalize a página pública dos seus produtos. Clientes podem montar um pedido; a loja confirma manualmente. Não há cobrança online.
        </p>

        {error && <p role="alert" className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-400">Nome exibido</span>
            <input required maxLength={120} className={fieldClass} value={settings.title} onChange={(event) => update({ title: event.target.value })} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-400">Apresentação da loja</span>
            <textarea maxLength={1000} rows={3} className={fieldClass} value={settings.description} onChange={(event) => update({ description: event.target.value })} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-400">Endereço público</span>
            <div className="flex gap-2">
              <span className="flex items-center rounded-lg bg-slate-800 px-3 text-xs text-slate-400">/menu/</span>
              <input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={80} className={fieldClass} value={settings.slug} onChange={(event) => update({ slug: event.target.value.toLowerCase() })} />
            </div>
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-400">Cor de destaque</span>
            <input type="color" className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950 p-1" value={settings.accent_color} onChange={(event) => update({ accent_color: event.target.value })} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-400">Logo ou foto de capa</span>
            <input type="file" accept="image/*" disabled={saving} className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-white" onChange={(event) => void uploadLogo(event.target.files?.[0])} />
            <span className="mt-1 block text-xs text-slate-500">Imagem JPEG/PNG, preparada no navegador e limitada a 500 KB.</span>
          </label>
        </div>

        <label className="mt-5 flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-200">
          <input type="checkbox" className="mt-1" checked={settings.published} onChange={(event) => update({ published: event.target.checked })} />
          <span><strong>Publicar menu</strong><span className="mt-1 block text-xs text-slate-400">Quando publicado, qualquer pessoa com o link poderá ver produtos disponíveis e enviar pedidos para confirmação da loja.</span></span>
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            {saving ? "Salvando…" : "Salvar menu"}
          </button>
          {settings.published && (
            <>
              <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-indigo-300 underline">Visualizar menu público ↗</a>
              <button type="button" onClick={() => void copyLink()} className="rounded-lg bg-slate-800 px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-700">Copiar link</button>
            </>
          )}
        </div>
      </section>
    </form>
  );
};
