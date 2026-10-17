import React, { useState } from "react";
import {
  DeliveryPlatformManager,
  DeliveryOnboardingPayload,
  PlatformConfigPayload,
} from "../../modules/delivery/DeliveryPlatformManager";

export const DeliveryHubView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"onboarding" | "checklists" | "credentials" | "catalog">("onboarding");

  // Estado do formulário de onboarding
  const [onboarding, setOnboarding] = useState<DeliveryOnboardingPayload>({
    cnpj: "12.345.678/0001-90",
    cnae: "5611-2/01",
    razao_social: "Pizzaria Bela Napoli Ltda",
    nome_fantasia: "Bela Napoli Express",
    vertical: "alimentacao",
    banco_codigo: "001",
    banco_agencia: "1234",
    banco_conta: "56789-0",
    pix: "12345678000190",
    cep: "01310-100",
    logradouro: "Av. Paulista",
    numero: "1000",
    bairro: "Bela Vista",
    cidade: "São Paulo",
    estado: "SP",
    responsavel_nome: "Carlos Eduardo da Silva",
    responsavel_cpf: "123.456.789-00",
    logistica: "hibrida",
    raio_km: 7.5,
  });

  // Estado de credenciais da plataforma selecionada
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformConfigPayload["platform"]>("IFOOD");
  const [credentials, setCredentials] = useState({
    merchant_id: "",
    client_id: "",
    client_secret: "",
    logistics_mode: "propria" as "propria" | "plataforma",
  });

  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedbackMsg(null);
    try {
      await DeliveryPlatformManager.saveOnboarding(onboarding);
      setFeedbackMsg({ text: "Dados de onboarding salvos com sucesso e amarrados ao Token do Negócio!", type: "success" });
    } catch (err: any) {
      setFeedbackMsg({ text: err.message || "Erro ao salvar onboarding.", type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedbackMsg(null);
    try {
      await DeliveryPlatformManager.configurePlatform({
        platform: selectedPlatform,
        merchant_id: credentials.merchant_id,
        client_id: credentials.client_id,
        client_secret: credentials.client_secret,
        logistics_mode: credentials.logistics_mode,
      });
      setFeedbackMsg({ text: `Credenciais de ${selectedPlatform} criptografadas e salvas com sucesso!`, type: "success" });
    } catch (err: any) {
      setFeedbackMsg({ text: err.message || "Erro ao salvar credenciais.", type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-slate-800 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            <span>🛵</span> Hub de Interoperabilidade de Delivery
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Gestão unificada para iFood, 99Food, Rappi, Uber Eats, Keeta. Dados e credenciais amarrados ao Token do Negócio.
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            onClick={() => setActiveTab("onboarding")}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              activeTab === "onboarding" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
            }`}
          >
            📋 Onboarding Unificado
          </button>
          <button
            onClick={() => setActiveTab("checklists")}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              activeTab === "checklists" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
            }`}
          >
            ✅ Checklists Parceiros
          </button>
          <button
            onClick={() => setActiveTab("credentials")}
            className={`px-3 py-1.5 rounded-lg font-medium transition ${
              activeTab === "credentials" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
            }`}
          >
            🔑 Credenciais de API
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div
          className={`my-4 p-4 rounded-xl text-xs flex items-center gap-2 ${
            feedbackMsg.type === "success"
              ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-400"
              : "bg-rose-500/10 border border-rose-500/30 text-rose-400"
          }`}
        >
          <span>{feedbackMsg.type === "success" ? "✓" : "❌"}</span>
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* ABA 1: ONBOARDING UNIFICADO */}
      {activeTab === "onboarding" && (
        <form onSubmit={handleSaveOnboarding} className="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="border-b border-slate-800 pb-4">
            <h2 className="text-base font-semibold text-white">Dados Cadastrais Únicos</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Estes dados são compartilhados com as plataformas de entrega durante a homologação e emissão fiscal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">CNPJ da Empresa</label>
              <input
                type="text"
                value={onboarding.cnpj}
                onChange={(e) => setOnboarding({ ...onboarding, cnpj: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">CNAE Principal</label>
              <input
                type="text"
                value={onboarding.cnae}
                onChange={(e) => setOnboarding({ ...onboarding, cnae: e.target.value })}
                placeholder="Ex: 5611-2/01"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Vertical de Negócio</label>
              <select
                value={onboarding.vertical}
                onChange={(e) => setOnboarding({ ...onboarding, vertical: e.target.value as any })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs"
              >
                <option value="alimentacao">Alimentação & Restaurante</option>
                <option value="mercado">Mercado & Supermercado</option>
                <option value="farmacia">Farmácia & Drogaria</option>
                <option value="pet">Pet Shop</option>
                <option value="conveniencia">Conveniência</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Razão Social</label>
              <input
                type="text"
                value={onboarding.razao_social}
                onChange={(e) => setOnboarding({ ...onboarding, razao_social: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Nome Fantasia da Loja</label>
              <input
                type="text"
                value={onboarding.nome_fantasia}
                onChange={(e) => setOnboarding({ ...onboarding, nome_fantasia: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs"
              />
            </div>
          </div>

          {/* DADOS BANCÁRIOS PJ */}
          <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold text-slate-300">Conta Bancária PJ (Mesmo CNPJ)</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Banco (Código)</label>
                <input
                  type="text"
                  value={onboarding.banco_codigo}
                  onChange={(e) => setOnboarding({ ...onboarding, banco_codigo: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Agência</label>
                <input
                  type="text"
                  value={onboarding.banco_agencia}
                  onChange={(e) => setOnboarding({ ...onboarding, banco_agencia: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Conta Corrente</label>
                <input
                  type="text"
                  value={onboarding.banco_conta}
                  onChange={(e) => setOnboarding({ ...onboarding, banco_conta: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chave PIX (Opcional)</label>
                <input
                  type="text"
                  value={onboarding.pix}
                  onChange={(e) => setOnboarding({ ...onboarding, pix: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white text-xs font-mono"
                />
              </div>
            </div>
          </div>

          {/* ENDEREÇO & LOGÍSTICA */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">CEP</label>
              <input
                type="text"
                value={onboarding.cep}
                onChange={(e) => setOnboarding({ ...onboarding, cep: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">Logradouro e Número</label>
              <input
                type="text"
                value={`${onboarding.logradouro}, ${onboarding.numero}`}
                onChange={(e) => setOnboarding({ ...onboarding, logradouro: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-indigo-600/30 transition"
            >
              {isSaving ? "Gravando..." : "Salvar Dados de Onboarding"}
            </button>
          </div>
        </form>
      )}

      {/* ABA 2: CHECKLISTS POR PLATAFORMA */}
      {activeTab === "checklists" && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card iFood */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-rose-500 text-base">iFood</span>
              <a
                href="https://parceiros.ifood.com.br"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-indigo-400 hover:underline"
              >
                Portal de Parceiros ↗
              </a>
            </div>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
              <li>CNPJ ativo com CNAE de alimentação (5611-2 ou 4711-3).</li>
              <li>Conta corrente PJ no mesmo CNPJ da loja.</li>
              <li>Fotos dos pratos com alta resolução (mínimo 1080x1080).</li>
              <li>Aprovação de contrato digital no portal.</li>
            </ul>
          </div>

          {/* Card Rappi */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-orange-500 text-base">Rappi</span>
              <a
                href="https://restaurantes.rappi.com.br"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-indigo-400 hover:underline"
              >
                Portal Restaurantes ↗
              </a>
            </div>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
              <li>Cadastro do cardápio completo com descrições e alérgenos.</li>
              <li>Definição do modelo Turbo ou Entrega Padrão.</li>
              <li>Integração via API com Webhooks ativos.</li>
            </ul>
          </div>

          {/* Card 99Food */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-yellow-500 text-base">99Food</span>
              <a
                href="https://food.99app.com/pt-BR/store"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-indigo-400 hover:underline"
              >
                Cadastro de Loja ↗
              </a>
            </div>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
              <li>Validação do raio de entrega e tempo estimado de preparo.</li>
              <li>Homologação da taxa de comissão e repasses semanais.</li>
            </ul>
          </div>

          {/* Card Uber Eats / Direct & Keeta */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-400 text-base">Uber Direct & Keeta</span>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-400">Internacional</span>
            </div>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
              <li>Configuração de Client ID / Client Secret OAuth.</li>
              <li>Suporte a despacho sob demanda (Uber Direct API).</li>
              <li>Compatibilidade com formato de catálogo Keeta Global.</li>
            </ul>
          </div>
        </div>
      )}

      {/* ABA 3: CREDENCIAIS DE API */}
      {activeTab === "credentials" && (
        <form onSubmit={handleSaveCredentials} className="mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">Chaves de API das Plataformas</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Criptografia AES-256-GCM em trânsito e em repouso no Back-Node, amarradas ao Token do Negócio.
              </p>
            </div>
            <select
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value as any)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-xs font-semibold"
            >
              <option value="IFOOD">iFood</option>
              <option value="RAPPI">Rappi</option>
              <option value="99FOOD">99Food</option>
              <option value="UBER_EATS">Uber Eats / Direct</option>
              <option value="KEETA">Keeta</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Merchant ID / ID da Loja ({selectedPlatform})
              </label>
              <input
                type="text"
                required
                value={credentials.merchant_id}
                onChange={(e) => setCredentials({ ...credentials, merchant_id: e.target.value })}
                placeholder="Ex: ifood_merchant_98319"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Modelo Logístico</label>
              <select
                value={credentials.logistics_mode}
                onChange={(e) => setCredentials({ ...credentials, logistics_mode: e.target.value as any })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs"
              >
                <option value="propria">Logística Própria (Meus Motoboys)</option>
                <option value="plataforma">Logística da Plataforma (Entregadores Parceiros)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Client ID (OAuth)</label>
              <input
                type="text"
                value={credentials.client_id}
                onChange={(e) => setCredentials({ ...credentials, client_id: e.target.value })}
                placeholder="Ex: client_live_839a..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Client Secret</label>
              <input
                type="password"
                value={credentials.client_secret}
                onChange={(e) => setCredentials({ ...credentials, client_secret: e.target.value })}
                placeholder="••••••••••••••••"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-emerald-600/30 transition"
            >
              {isSaving ? "Criptografando..." : `Vincular API ${selectedPlatform}`}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
