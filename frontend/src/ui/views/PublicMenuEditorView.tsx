import React, { useEffect, useState } from "react";
import {
  DeliveryPlatformManager,
  PublicMenuSettings,
} from "../../modules/delivery/DeliveryPlatformManager";
import { prepareMenuImage } from "../../modules/delivery/MenuImage";

// ─── Estilos base dos inputs ───────────────────────────────────────────────
const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition";
const labelClass = "mb-1.5 block text-xs font-semibold text-slate-700";

// ─── Componente de seção com card ─────────────────────────────────────────
const Section: React.FC<{
  icon: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  badge?: string;
}> = ({ icon, title, subtitle, children, badge }) => (
  <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
    <div className="flex items-start gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
      <span className="text-xl">{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          {badge && (
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
              {badge}
            </span>
          )}
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
    </div>
    <div className="p-5">{children}</div>
  </section>
);

// ─── Preview do Card da Loja ───────────────────────────────────────────────
const MenuPreviewCard: React.FC<{
  settings: PublicMenuSettings;
  logoPreview: string | null;
}> = ({ settings, logoPreview }) => (
  <div
    className="overflow-hidden rounded-2xl border shadow-md"
    style={{ borderColor: settings.accent_color + "40" }}
  >
    {/* Banner de cor */}
    <div className="h-16 w-full" style={{ backgroundColor: settings.accent_color }} />

    {/* Conteúdo do card */}
    <div className="bg-white px-5 pb-5 -mt-8">
      {/* Logo */}
      <div
        className="mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-slate-100 shadow-md"
        style={{ borderColor: settings.accent_color + "30" }}
      >
        {logoPreview ? (
          <img src={logoPreview} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="text-2xl">🏪</span>
        )}
      </div>

      <h2
        className="text-lg font-black leading-tight"
        style={{ color: settings.accent_color }}
      >
        {settings.title || "Nome da Loja"}
      </h2>
      {settings.description && (
        <p className="mt-1 text-xs text-slate-500 line-clamp-2">{settings.description}</p>
      )}

      <div className="mt-3 flex items-center gap-2 flex-wrap">
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] text-slate-500">
          /menu/{settings.slug || "minha-loja"}
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            settings.published
              ? "bg-emerald-100 text-emerald-700"
              : "bg-slate-100 text-slate-500"
          }`}
        >
          {settings.published ? "● Publicado" : "○ Rascunho"}
        </span>
      </div>

      {/* Botão de exemplo */}
      <button
        className="mt-4 w-full rounded-xl py-2.5 text-sm font-bold text-white shadow-sm"
        style={{ backgroundColor: settings.accent_color }}
        tabIndex={-1}
        type="button"
      >
        + Adicionar ao Pedido
      </button>
    </div>
  </div>
);

// ─── Componente principal ─────────────────────────────────────────────────
export const PublicMenuEditorView: React.FC = () => {
  const [settings, setSettings] = useState<PublicMenuSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [activeTab, setActiveTab] = useState<"editor" | "preview">("editor");

  useEffect(() => {
    let cancelled = false;
    DeliveryPlatformManager.getPublicMenuSettings()
      .then((value) => {
        if (!cancelled) setSettings(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          setNotice({
            type: "error",
            text:
              reason instanceof Error
                ? reason.message
                : "Não foi possível carregar o menu público.",
          });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (patch: Partial<PublicMenuSettings>) => {
    setSettings((current) => (current ? { ...current, ...patch } : current));
    setNotice(null);
  };

  const uploadLogo = async (file?: File) => {
    if (!file || !settings) return;
    setUploadingLogo(true);
    setNotice(null);
    try {
      // Preview local imediato
      const reader = new FileReader();
      reader.onload = (e) => setLogoPreview(e.target?.result as string);
      reader.readAsDataURL(file);

      const dataUrl = await prepareMenuImage(file);
      const mediaId = await DeliveryPlatformManager.uploadPublicMenuImage(dataUrl);
      update({ logo_media_id: mediaId });
      setNotice({ type: "success", text: "Imagem enviada com sucesso." });
    } catch (reason) {
      setNotice({
        type: "error",
        text: reason instanceof Error ? reason.message : "Não foi possível enviar a imagem.",
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    try {
      await DeliveryPlatformManager.savePublicMenuSettings(settings);
      setNotice({
        type: "success",
        text: settings.published
          ? "✅ Menu público salvo e publicado com sucesso!"
          : "💾 Configurações salvas como rascunho.",
      });
    } catch (reason) {
      setNotice({
        type: "error",
        text: reason instanceof Error ? reason.message : "Não foi possível salvar o menu público.",
      });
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
      setNotice({ type: "success", text: "🔗 Link do menu copiado para a área de transferência." });
    } catch {
      setNotice({
        type: "error",
        text: "Não foi possível copiar automaticamente. Copie o endereço exibido abaixo.",
      });
    }
  };

  const presetColors = [
    "#4f46e5", "#0071e3", "#10b981", "#f59e0b",
    "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6",
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
          <p className="text-sm">Carregando configurações…</p>
        </div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {notice?.text || "Configuração do menu indisponível."}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ─── Cabeçalho da seção ─── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Página Pública do Cardápio</h2>
          <p className="mt-1 text-sm text-slate-500">
            Configure como seus clientes vão ver e pedir seus produtos. A página fica acessível por link único — sem app, sem cadastro.
          </p>
        </div>

        {/* Tabs editor / preview */}
        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className={`rounded-lg px-4 py-2 transition ${
              activeTab === "editor"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            ✏️ Editar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`rounded-lg px-4 py-2 transition ${
              activeTab === "preview"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            👁 Prévia
          </button>
        </div>
      </div>

      {/* ─── Feedback global ─── */}
      {notice && (
        <div
          role={notice.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            notice.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          <span className="text-base">{notice.type === "error" ? "⚠️" : "✅"}</span>
          <p>{notice.text}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="ml-auto text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>
      )}

      {activeTab === "preview" ? (
        /* ─── Aba de Prévia ─── */
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Veja como a apresentação da sua loja vai aparecer para os clientes na parte superior do cardápio público.
          </p>
          <div className="mx-auto max-w-sm">
            <MenuPreviewCard settings={settings} logoPreview={logoPreview} />
          </div>
          {settings.published && (
            <div className="flex flex-col items-center gap-3">
              <p className="text-xs font-medium text-slate-600">
                Link público do cardápio:
              </p>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-indigo-600 underline underline-offset-2"
                >
                  {publicUrl}
                </a>
              </div>
              <div className="flex gap-2">
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500"
                >
                  Abrir Cardápio ↗
                </a>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Copiar Link
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ─── Aba de Edição ─── */
        <form onSubmit={save} className="space-y-5">
          {/* SEÇÃO 1: Identidade da Loja */}
          <Section
            icon="🏪"
            title="Identidade da Loja"
            subtitle="Nome, descrição e logo que aparecem no topo do cardápio público."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className={labelClass}>Nome exibido *</span>
                <input
                  required
                  maxLength={120}
                  className={inputClass}
                  placeholder="Ex: Pizzaria do João"
                  value={settings.title}
                  onChange={(e) => update({ title: e.target.value })}
                />
                <span className="mt-1 block text-right text-[11px] text-slate-400">
                  {settings.title.length}/120
                </span>
              </label>

              <label className="sm:col-span-2">
                <span className={labelClass}>Apresentação da loja</span>
                <textarea
                  maxLength={1000}
                  rows={3}
                  className={inputClass}
                  placeholder="Ex: Pizzas artesanais com ingredientes frescos, entregamos em até 40 min."
                  value={settings.description}
                  onChange={(e) => update({ description: e.target.value })}
                />
                <span className="mt-1 block text-right text-[11px] text-slate-400">
                  {settings.description.length}/1000
                </span>
              </label>
            </div>
          </Section>

          {/* SEÇÃO 2: Logo */}
          <Section
            icon="🖼️"
            title="Logo ou Foto de Capa"
            subtitle="Imagem que representa sua loja. Recomendamos quadrada, mínimo 400×400px."
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              {/* Preview da logo */}
              <div className="flex-shrink-0">
                <div
                  className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-2 bg-slate-100 shadow-sm"
                  style={{ borderColor: settings.accent_color + "40" }}
                >
                  {logoPreview ? (
                    <img src={logoPreview} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-3xl">🏪</span>
                  )}
                </div>
                {uploadingLogo && (
                  <p className="mt-1 text-center text-[11px] text-indigo-600">Enviando…</p>
                )}
              </div>

              <div className="flex-1">
                <label className="block">
                  <span className={labelClass}>Selecionar imagem</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingLogo}
                    className="block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100 disabled:opacity-50"
                    onChange={(e) => void uploadLogo(e.target.files?.[0])}
                  />
                </label>
                <p className="mt-2 text-xs text-slate-400">
                  JPEG, PNG ou WebP. Máximo 500 KB. A imagem é comprimida automaticamente no navegador.
                </p>
              </div>
            </div>
          </Section>

          {/* SEÇÃO 3: Endereço e Cor */}
          <Section
            icon="🎨"
            title="Endereço e Identidade Visual"
            subtitle="Defina o link público do cardápio e a cor de destaque da sua marca."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              {/* Endereço público */}
              <label>
                <span className={labelClass}>Endereço público *</span>
                <div className="flex items-stretch rounded-xl border border-slate-300 shadow-sm focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 overflow-hidden">
                  <span className="flex items-center bg-slate-100 px-3 text-xs text-slate-500 font-medium border-r border-slate-300 select-none">
                    /menu/
                  </span>
                  <input
                    required
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    maxLength={80}
                    className="flex-1 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none"
                    placeholder="minha-loja"
                    title="Apenas letras minúsculas, números e hífens"
                    value={settings.slug}
                    onChange={(e) => update({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Apenas letras minúsculas, números e hífens. Ex: pizza-do-joao
                </p>
              </label>

              {/* Cor de destaque */}
              <div>
                <span className={labelClass}>Cor de destaque</span>
                <div className="space-y-3">
                  {/* Paleta de cores predefinidas */}
                  <div className="flex flex-wrap gap-2">
                    {presetColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        title={color}
                        onClick={() => update({ accent_color: color })}
                        className="h-8 w-8 rounded-xl border-2 transition hover:scale-110 active:scale-95"
                        style={{
                          backgroundColor: color,
                          borderColor:
                            settings.accent_color === color ? "white" : "transparent",
                          boxShadow:
                            settings.accent_color === color
                              ? `0 0 0 2px ${color}`
                              : "none",
                        }}
                      />
                    ))}
                  </div>

                  {/* Color picker + hex manual */}
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      className="h-10 w-12 cursor-pointer rounded-lg border border-slate-300 p-1"
                      value={settings.accent_color}
                      onChange={(e) => update({ accent_color: e.target.value })}
                    />
                    <input
                      type="text"
                      maxLength={7}
                      className="w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                      value={settings.accent_color}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (/^#[0-9a-fA-F]{0,6}$/.test(v)) update({ accent_color: v });
                      }}
                    />
                    {/* Amostra ao vivo */}
                    <span
                      className="flex-1 h-10 rounded-xl border border-slate-200"
                      style={{ backgroundColor: settings.accent_color }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* SEÇÃO 4: Publicação */}
          <Section
            icon="🚀"
            title="Publicação"
            subtitle="Controle se o cardápio está visível para os clientes."
            badge={settings.published ? "Publicado" : "Rascunho"}
          >
            <div className="space-y-4">
              <label className="flex cursor-pointer items-start gap-4 rounded-2xl border p-4 transition hover:bg-slate-50">
                <div className="mt-0.5">
                  <input
                    type="checkbox"
                    className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    checked={settings.published}
                    onChange={(e) => update({ published: e.target.checked })}
                  />
                </div>
                <div>
                  <span className="font-semibold text-slate-900">
                    {settings.published ? "✅ Menu publicado e visível" : "📝 Salvar como rascunho"}
                  </span>
                  <p className="mt-1 text-xs text-slate-500">
                    {settings.published
                      ? "Qualquer pessoa com o link pode ver os produtos e enviar pedidos para confirmação da loja."
                      : "O cardápio está em modo privado. Ative para disponibilizar o link público."}
                  </p>
                </div>
              </label>

              {settings.published && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-700 mb-2">Link público do cardápio:</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all font-mono text-xs text-indigo-600 underline underline-offset-2"
                    >
                      {publicUrl}
                    </a>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 transition"
                    >
                      Abrir Cardápio ↗
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyLink()}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                    >
                      Copiar Link
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Section>

          {/* ─── Botão de Salvar ─── */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            <p className="text-xs text-slate-500">
              As configurações se aplicam apenas ao cardápio público.{" "}
              <span className="font-semibold text-slate-700">Os produtos são gerenciados na aba Catálogo.</span>
            </p>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50 active:scale-95"
            >
              {saving ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Salvando…
                </>
              ) : (
                <>💾 Salvar configurações</>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
