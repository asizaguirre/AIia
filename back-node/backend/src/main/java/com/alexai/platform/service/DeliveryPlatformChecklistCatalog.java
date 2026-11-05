/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public final class DeliveryPlatformChecklistCatalog {

  public record Checklist(
      String name,
      String partnerPortalUrl,
      String apiDocsUrl,
      String cnaeRequired,
      List<String> logisticsOptions,
      List<String> requiredDocuments,
      String automationStatus,
      List<String> stepByStepGuide) {}

  private static final Map<String, Checklist> CHECKLISTS =
      Map.ofEntries(
          Map.entry(
              "IFOOD",
              new Checklist(
                  "iFood",
                  "https://portal.ifood.com.br",
                  "https://developer.ifood.com.br",
                  "5611-2/01, 5611-2/03, 5612-1/00",
                  List.of("Entrega pela plataforma iFood", "Entrega própria", "Logística híbrida"),
                  List.of(
                      "CNPJ ativo com CNAE compatível",
                      "Alvará de funcionamento",
                      "Contrato social",
                      "Dados bancários PJ",
                      "Fotos do estabelecimento",
                      "Cardápio com preços"),
                  "Adaptador ativo com Distributed OAuth, publicação de catálogo v2.0 e recepção de webhooks.",
                  List.of(
                      "Acesse o Portal do Parceiro iFood (https://portal.ifood.com.br) e copie o Merchant ID (ID da loja).",
                      "Acesse o Portal Developer iFood (https://developer.ifood.com.br) e crie ou abra sua aplicação para copiar Client ID e Client Secret.",
                      "Para autorização centralizada, gere o código temporário no painel do AlEx Grid e autorize em https://portal.ifood.com.br/apps/code.",
                      "Insira os dados no AlEx Grid e clique em 'Testar Conexão / Sincronizar Catálogo'."))),
          Map.entry(
              "RAPPI",
              new Checklist(
                  "Rappi",
                  "https://restaurantes.rappi.com.br",
                  "https://developer.rappi.com",
                  "5611-2/01, 4721-1/02",
                  List.of("Rappiboy (entregadores Rappi)", "Frota própria"),
                  List.of(
                      "CNPJ ativo", "Alvará sanitário", "RG/CPF do responsável", "Dados bancários PJ"),
                  "Adaptador ativo para validação de chaves, cotação de entregadores Rappiboy e sincronização de catálogo.",
                  List.of(
                      "Acesse o Portal Rappi Partners (https://restaurantes.rappi.com.br) com sua conta comercial.",
                      "Acesse a aba 'Integrações de API' ou abra o Rappi Developer Hub (https://developer.rappi.com).",
                      "Copie o Store ID e gere sua API Key / Client Secret autorizada para leitura e publicação de pedidos.",
                      "Cole as chaves no AlEx Grid, configure o raio de entrega e clique em 'Salvar e Validar Integração'."))),
          Map.entry(
              "UBER_EATS",
              new Checklist(
                  "Uber Eats / Direct",
                  "https://merchants.ubereats.com",
                  "https://developer.uber.com/docs/eats",
                  "5611-2/01, 5612-1/00",
                  List.of("Uber Delivery (frota Uber)", "Entrega própria via Uber Direct"),
                  List.of(
                      "CNPJ ativo",
                      "Licença sanitária",
                      "Comprovante de endereço comercial",
                      "Conta bancária PJ"),
                  "Adaptador ativo com suporte a OAuth popup, API de Menus e cotação de entrega Uber Direct.",
                  List.of(
                      "Acesse o Uber Developer Dashboard (https://developer.uber.com/docs/eats) e crie uma aplicação vinculada à sua conta.",
                      "No Uber Eats Merchant Dashboard (https://merchants.ubereats.com), copie o Store UUID da sua loja.",
                      "Habilite os escopos de 'eats.store' e copie o Client ID e Client Secret.",
                      "No AlEx Grid, clique no botão 'Autorizar via Uber' ou insira as chaves manuais para testar a conexão."))),
          Map.entry(
              "99FOOD",
              new Checklist(
                  "99Food",
                  "https://food.99app.com/pt-BR/store",
                  "https://open.99app.com",
                  "5611-2/01",
                  List.of("99Moto (entregadores 99)", "Entrega própria"),
                  List.of(
                      "CNPJ com CNAE alimentação",
                      "Alvará de funcionamento",
                      "Nota fiscal mais recente"),
                  "Adaptador ativo com validação de credenciais 99 Open Platform, publicação de catálogo e despacho 99Moto.",
                  List.of(
                      "Acesse o Portal do Restaurante 99Food (https://food.99app.com/pt-BR/store) e confira seu contrato ativo.",
                      "Acesse a 99 Open Platform (https://open.99app.com) e crie seu aplicativo de integração de delivery.",
                      "Copie o Store ID do restaurante, o App ID e o App Secret gerados.",
                      "Insira os dados no AlEx Grid e selecione o modelo logístico (Frota própria ou 99Moto)."))),
          Map.entry(
              "KEETA",
              new Checklist(
                  "Keeta",
                  "https://www.keeta.com/merchant",
                  "https://developer.keeta.com",
                  "5611-2/01, 5611-2/03",
                  List.of("Entregadores Keeta", "Logística própria"),
                  List.of("CNPJ ativo", "Certificado de registro sanitário", "Contrato social"),
                  "Adaptador ativo para Keeta Open Platform com suporte a catálogo e webhook de pedidos.",
                  List.of(
                      "Acesse o Portal Keeta Merchant (https://www.keeta.com/merchant) e acesse o menu de Integrações.",
                      "No Keeta Developer Portal (https://developer.keeta.com), obtenha o Shop ID da loja parceira.",
                      "Gere o par de credenciais App Key e App Secret com permissões de Cardápio e Pedidos.",
                      "Cadastre no AlEx Grid para gerenciar seus pedidos unificados com as demais plataformas."))));

  private DeliveryPlatformChecklistCatalog() {}

  public static Map<String, Object> getChecklist(String platform, String environment) {
    String normalized = platform.trim().toUpperCase(Locale.ROOT);
    Checklist checklist =
        CHECKLISTS.getOrDefault(
            normalized,
            new Checklist(
                normalized,
                "",
                "",
                "Confirme o CNAE exigido diretamente com a plataforma.",
                List.of("Entrega própria", "Logística parceira"),
                List.of("CNPJ ativo", "Alvará sanitário"),
                "Adaptador ativo no AlEx Grid.",
                List.of("Consulte o portal do parceiro para obter suas credenciais.")));

    Map<String, Object> guide = new LinkedHashMap<>();
    guide.put("platform", normalized);
    guide.put("platform_name", checklist.name());
    guide.put("partner_portal_url", checklist.partnerPortalUrl());
    guide.put("api_docs_url", checklist.apiDocsUrl());
    guide.put("integration_environment", environment);
    guide.put("cnae_required", checklist.cnaeRequired());
    guide.put("logistics_options", checklist.logisticsOptions());
    guide.put("required_documents", checklist.requiredDocuments());
    guide.put("system_automation_status", checklist.automationStatus());
    guide.put("step_by_step_guide", checklist.stepByStepGuide());
    return guide;
  }
}
