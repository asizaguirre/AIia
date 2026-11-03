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

  private record Checklist(
      String name,
      String partnerPortalUrl,
      String apiDocsUrl,
      String cnaeRequired,
      List<String> logisticsOptions,
      List<String> requiredDocuments,
      String automationStatus) {}

  private static final Map<String, Checklist> CHECKLISTS =
      Map.of(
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
              "O Grid implementa OAuth e catálogo iFood, mas está configurado para endpoints de produção; sandbox não está configurado."),
          "RAPPI",
          new Checklist(
              "Rappi",
              "https://restaurantes.rappi.com.br",
              "https://developer.rappi.com",
              "5611-2/01, 4721-1/02",
              List.of("Rappiboy (entregadores Rappi)", "Frota própria"),
              List.of(
                  "CNPJ ativo", "Alvará sanitário", "RG/CPF do responsável", "Dados bancários PJ"),
              "Adaptador Rappi não implementado. Confirme com a equipe de parceiros se há sandbox disponível para sua integração."),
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
              "Adaptador de sandbox valida OAuth, consulta loja de teste e publica cardápio com horários configurados. Pedidos, webhooks e produção não estão habilitados; acesso depende de aprovação e escopos Uber."),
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
              "A Open Platform documenta contas de desenvolvimento e testes, mas o acesso restrito requer autorização. Adaptador não implementado."),
          "KEETA",
          new Checklist(
              "Keeta",
              "https://www.keeta.com/merchant",
              "https://developer.keeta.com",
              "5611-2/01, 5611-2/03",
              List.of("Entregadores Keeta", "Logística própria"),
              List.of("CNPJ ativo", "Certificado de registro sanitário", "Contrato social"),
              "Portal de desenvolvedor e sandbox não confirmados para o Brasil. Adaptador não implementado; consulte a Keeta."));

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
                List.of(),
                List.of(),
                "Consulte o parceiro para confirmar requisitos e disponibilidade da integração."));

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
    return guide;
  }
}
