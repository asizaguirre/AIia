/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import com.alexai.platform.model.menu.MenuItem;
import com.alexai.platform.model.menu.ModifierGroup;
import com.alexai.platform.model.menu.ModifierOption;
import com.alexai.platform.model.menu.PublicMenu;
import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.security.PublicMenuAuthFilter;
import com.alexai.platform.security.PublicMenuAuthentication;
import com.alexai.platform.service.BranchLogisticsService;
import com.alexai.platform.service.DeliveryCarrierOptimizerService;
import com.alexai.platform.service.MenuCompilerService;
import com.alexai.platform.service.OrderOutboxService;
import com.alexai.platform.service.PublicMenuAssistantService;
import com.alexai.platform.service.TenantProvisioningService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.*;
import java.util.Locale;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
public class PublicDeliveryMenuController {

  private static final Pattern SLUG_PATTERN = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
  private static final Pattern ORDER_ID_PATTERN =
      Pattern.compile("(?i)\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b");
  private static final int MAX_IMAGE_BYTES = 500_000;
  private static final Logger logger = LoggerFactory.getLogger(PublicDeliveryMenuController.class);

  private final JdbcTemplate jdbc;
  private final ObjectMapper mapper;
  private final TenantProvisioningService tenants;
  private final DeliveryCarrierOptimizerService carrierService;
  private final PublicMenuAssistantService menuAssistant;
  private final BranchLogisticsService branchLogisticsService;
  private final MenuCompilerService menuCompiler;
  private final OrderOutboxService orderOutboxService;

  public PublicDeliveryMenuController(
      JdbcTemplate jdbc,
      ObjectMapper mapper,
      TenantProvisioningService tenants,
      DeliveryCarrierOptimizerService carrierService,
      PublicMenuAssistantService menuAssistant,
      BranchLogisticsService branchLogisticsService,
      MenuCompilerService menuCompiler,
      OrderOutboxService orderOutboxService) {
    this.jdbc = jdbc;
    this.mapper = mapper;
    this.tenants = tenants;
    this.carrierService = carrierService;
    this.menuAssistant = menuAssistant;
    this.branchLogisticsService = branchLogisticsService;
    this.menuCompiler = menuCompiler;
    this.orderOutboxService = orderOutboxService;
  }

  @GetMapping("/api/tenant/delivery/menu")
  public ResponseEntity<?> getSettings(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant) {
    List<Map<String, Object>> rows =
        jdbc.query(
            """
                SELECT slug, title, description, accent_color, logo_media_id, published
                FROM tenant_delivery_public_menus
                WHERE tenant_id = ?
                """,
            (rs, row) -> {
              Map<String, Object> result = new LinkedHashMap<>();
              result.put("slug", rs.getString("slug"));
              result.put("title", rs.getString("title"));
              result.put("description", rs.getString("description"));
              result.put("accent_color", rs.getString("accent_color"));
              result.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
              result.put("published", rs.getBoolean("published"));
              return result;
            },
            tenant.tenantId());
    if (!rows.isEmpty()) return ResponseEntity.ok(rows.getFirst());

    String slugSuffix = tenant.tenantId().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "");
    return ResponseEntity.ok(
        Map.of(
            "slug", "loja-" + slugSuffix,
            "title", "Cardápio da loja",
            "description", "",
            "accent_color", "#4f46e5",
            "published", false));
  }

  @PutMapping("/api/tenant/delivery/menu")
  public ResponseEntity<?> saveSettings(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, Object> body) {
    String slug = text(body, "slug").toLowerCase(Locale.ROOT);
    String title = text(body, "title");
    String description = text(body, "description");
    String accentColor = text(body, "accent_color");
    Object publishedValue = body.get("published");
    String logoIdValue = text(body, "logo_media_id");
    if (!SLUG_PATTERN.matcher(slug).matches()
        || slug.length() > 80
        || title.isBlank()
        || title.length() > 120
        || description.length() > 1000
        || !accentColor.matches("#[0-9a-fA-F]{6}")
        || !(publishedValue instanceof Boolean)) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Confira o endereço, título, descrição, cor e estado de publicação do menu."));
    }
    Boolean slugUsedByAnotherPage =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_branches WHERE slug = ?
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_category_configs WHERE custom_public_slug = ?
                )
                """,
            Boolean.class,
            slug,
            slug);
    if (Boolean.TRUE.equals(slugUsedByAnotherPage)) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(Map.of("message", "Este endereço público já está reservado por outra página."));
    }
    UUID logoId = null;
    if (!logoIdValue.isBlank()) {
      try {
        logoId = UUID.fromString(logoIdValue);
      } catch (IllegalArgumentException e) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "Imagem de identidade inválida."));
      }
      Boolean belongsToTenant =
          jdbc.queryForObject(
              """
                    SELECT EXISTS (SELECT 1 FROM tenant_delivery_menu_media WHERE tenant_id = ? AND media_id = ?)
                    """,
              Boolean.class,
              tenant.tenantId(),
              logoId);
      if (!Boolean.TRUE.equals(belongsToTenant)) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "A imagem selecionada não pertence a este negócio."));
      }
    }

    Boolean slugUsed =
        jdbc.queryForObject(
            """
                SELECT EXISTS (SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id <> ?)
                """,
            Boolean.class,
            slug,
            tenant.tenantId());
    if (Boolean.TRUE.equals(slugUsed)) {
      return ResponseEntity.status(HttpStatus.CONFLICT)
          .body(Map.of("message", "Esse endereço público já está sendo usado por outra loja."));
    }
    jdbc.update(
        """
                INSERT INTO tenant_delivery_public_menus
                    (tenant_id, slug, title, description, accent_color, logo_media_id, published, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (tenant_id) DO UPDATE SET
                    slug = EXCLUDED.slug,
                    title = EXCLUDED.title,
                    description = EXCLUDED.description,
                    accent_color = EXCLUDED.accent_color,
                    logo_media_id = EXCLUDED.logo_media_id,
                    published = EXCLUDED.published,
                    updated_at = CURRENT_TIMESTAMP
                """,
        tenant.tenantId(),
        slug,
        title,
        description,
        accentColor,
        logoId,
        publishedValue);
    return ResponseEntity.ok(Map.of("status", "SAVED", "slug", slug, "published", publishedValue));
  }

  @PostMapping("/api/tenant/delivery/menu/media")
  public ResponseEntity<?> uploadImage(
      @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
          TenantProvisioningService.TenantAuthentication tenant,
      @RequestBody Map<String, String> body) {
    String dataUrl = body.getOrDefault("data_url", "");
    String contentType;
    String encoded;
    if (dataUrl.startsWith("data:image/jpeg;base64,")) {
      contentType = "image/jpeg";
      encoded = dataUrl.substring("data:image/jpeg;base64,".length());
    } else if (dataUrl.startsWith("data:image/png;base64,")) {
      contentType = "image/png";
      encoded = dataUrl.substring("data:image/png;base64,".length());
    } else {
      return ResponseEntity.badRequest().body(Map.of("message", "Envie uma imagem JPEG ou PNG."));
    }
    byte[] bytes;
    try {
      bytes = Base64.getDecoder().decode(encoded);
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "O arquivo de imagem está inválido."));
    }
    if (bytes.length == 0 || bytes.length > MAX_IMAGE_BYTES || !validImage(bytes, contentType)) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "A imagem precisa ser JPEG/PNG válida e ter no máximo 500 KB."));
    }
    UUID mediaId = UUID.randomUUID();
    jdbc.update(
        """
                INSERT INTO tenant_delivery_menu_media (media_id, tenant_id, content_type, content)
                VALUES (?, ?, ?, ?)
                """,
        mediaId,
        tenant.tenantId(),
        contentType,
        bytes);
    return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("media_id", mediaId.toString()));
  }

  @GetMapping("/api/public/delivery-menu/{slug}")
  public ResponseEntity<?> getPublicMenu(
      @PathVariable String slug,
      @RequestAttribute(PublicMenuAuthFilter.AUTH_ATTRIBUTE) PublicMenuAuthentication auth) {
    // Verify the authenticated key belongs to the slug's tenant (defense in depth)
    String authTenantId = auth.tenantId();
    boolean slugBelongsToTenant =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id = ? AND published = TRUE
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_category_configs c
                    JOIN tenant_delivery_public_menus m ON m.tenant_id = c.tenant_id
                    WHERE c.custom_public_slug = ? AND c.is_active = TRUE AND m.published = TRUE AND c.tenant_id = ?
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_branches b
                    WHERE b.slug = ? AND b.is_active = TRUE AND b.tenant_id = ?
                )
                """,
            Boolean.class,
            slug,
            authTenantId,
            slug,
            authTenantId,
            slug,
            authTenantId);
    if (!Boolean.TRUE.equals(slugBelongsToTenant)) {
      return ResponseEntity.status(HttpServletResponse.SC_FORBIDDEN)
          .body(Map.of("message", "Chave de acesso não autorizada para este menu"));
    }

    // 1. Tenta carregar menu principal pelo slug
    List<Map<String, Object>> menus =
        jdbc.query(
            """
                SELECT tenant_id, slug, title, description, accent_color, logo_media_id
                FROM tenant_delivery_public_menus
                WHERE slug = ? AND published = TRUE
                """,
            (rs, row) -> {
              Map<String, Object> menu = new LinkedHashMap<>();
              menu.put("tenant_id", rs.getString("tenant_id"));
              menu.put("slug", rs.getString("slug"));
              menu.put("title", rs.getString("title"));
              menu.put("description", rs.getString("description"));
              menu.put("accent_color", rs.getString("accent_color"));
              menu.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
              return menu;
            },
            slug);

    String categoryFilter = null;
    String branchFilter = null;
    Map<String, Object> categoryPickup = null;

    // 2. Se não achou no menu principal, verifica se é uma página pública dedicada de categoria /
    // filial
    if (menus.isEmpty()) {
      List<Map<String, Object>> catMenus =
          jdbc.query(
              """
                    SELECT c.tenant_id, c.category, c.pickup_address, c.pickup_neighborhood, c.pickup_city,
                           c.pickup_state, c.pickup_cep, c.pickup_notes, c.page_title, c.page_description,
                           m.accent_color, m.logo_media_id
                    FROM tenant_delivery_category_configs c
                    JOIN tenant_delivery_public_menus m ON m.tenant_id = c.tenant_id
                    WHERE c.custom_public_slug = ? AND c.is_active = TRUE AND m.published = TRUE
                    """,
              (rs, row) -> {
                Map<String, Object> menu = new LinkedHashMap<>();
                menu.put("tenant_id", rs.getString("tenant_id"));
                menu.put("slug", slug);
                String pageTitle = rs.getString("page_title");
                menu.put(
                    "title",
                    (pageTitle != null && !pageTitle.isBlank())
                        ? pageTitle
                        : rs.getString("category"));
                menu.put("description", rs.getString("page_description"));
                menu.put("accent_color", rs.getString("accent_color"));
                menu.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
                menu.put("filter_category", rs.getString("category"));

                Map<String, Object> pickup = new LinkedHashMap<>();
                pickup.put("address", rs.getString("pickup_address"));
                pickup.put("neighborhood", rs.getString("pickup_neighborhood"));
                pickup.put("city", rs.getString("pickup_city"));
                pickup.put("state", rs.getString("pickup_state"));
                pickup.put("cep", rs.getString("pickup_cep"));
                pickup.put("notes", rs.getString("pickup_notes"));
                menu.put("pickup_location", pickup);

                return menu;
              },
              slug);

      if (!catMenus.isEmpty()) {
        menus = catMenus;
        categoryFilter = String.valueOf(catMenus.getFirst().get("filter_category"));
        categoryPickup = stringObjectMap(catMenus.getFirst().get("pickup_location"));
      }
    }

    if (menus.isEmpty()) {
      List<Map<String, Object>> branchMenus =
          jdbc.query(
              """
                    SELECT b.tenant_id, b.branch_id, b.name, b.title, b.description,
                           b.pickup_address, b.pickup_neighborhood, b.pickup_city,
                           b.pickup_state, b.pickup_cep, b.pickup_notes,
                           m.accent_color, m.logo_media_id
                    FROM tenant_delivery_branches b
                    LEFT JOIN tenant_delivery_public_menus m ON m.tenant_id = b.tenant_id
                    WHERE b.slug = ? AND b.is_active = TRUE
                    """,
              (rs, row) -> {
                Map<String, Object> menu = new LinkedHashMap<>();
                menu.put("tenant_id", rs.getString("tenant_id"));
                menu.put("slug", slug);
                menu.put("title", rs.getString("title"));
                menu.put("description", rs.getString("description"));
                menu.put(
                    "accent_color",
                    rs.getString("accent_color") == null
                        ? "#4f46e5"
                        : rs.getString("accent_color"));
                menu.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
                menu.put("filter_branch_id", rs.getObject("branch_id", UUID.class).toString());
                Map<String, Object> pickup = new LinkedHashMap<>();
                pickup.put("address", rs.getString("pickup_address"));
                pickup.put("neighborhood", rs.getString("pickup_neighborhood"));
                pickup.put("city", rs.getString("pickup_city"));
                pickup.put("state", rs.getString("pickup_state"));
                pickup.put("cep", rs.getString("pickup_cep"));
                pickup.put("notes", rs.getString("pickup_notes"));
                menu.put("pickup_location", pickup);
                return menu;
              },
              slug);
      if (branchMenus.isEmpty()) return ResponseEntity.notFound().build();
      menus = branchMenus;
      branchFilter = String.valueOf(branchMenus.getFirst().get("filter_branch_id"));
      categoryPickup = stringObjectMap(branchMenus.getFirst().get("pickup_location"));
    }

    Map<String, Object> menu = menus.getFirst();
    String tenantId = String.valueOf(menu.get("tenant_id"));
    menu.remove("tenant_id");
    menu.remove("filter_branch_id");
    UUID logoId = (UUID) menu.remove("logo_media_id");
    menu.put("logo_url", publicMediaUrl(logoId));

    // Busca itens do cardápio (se for página de categoria dedicada, filtra pela categoria)
    String itemScope =
        branchFilter != null
            ? " AND branch_id = ? "
            : " AND branch_id IS NULL " + (categoryFilter != null ? " AND category = ? " : "");
    String sql =
        """
                SELECT item_id, name, description, category, price, image_media_id
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND available = TRUE
                """
            + itemScope
            + """
                ORDER BY category, name
                """;

    List<Object> params = new ArrayList<>();
    params.add(tenantId);
    if (branchFilter != null) params.add(UUID.fromString(branchFilter));
    else if (categoryFilter != null) params.add(categoryFilter);

    List<Map<String, Object>> items =
        jdbc.query(
            sql,
            (rs, row) -> {
              UUID imageId = rs.getObject("image_media_id", UUID.class);
              return Map.<String, Object>of(
                  "id", rs.getObject("item_id", UUID.class).toString(),
                  "name", rs.getString("name"),
                  "description", rs.getString("description"),
                  "category", rs.getString("category"),
                  "price", rs.getBigDecimal("price"),
                  "available", true,
                  "image_url", publicMediaUrl(imageId) == null ? "" : publicMediaUrl(imageId));
            },
            params.toArray());

    menu.put("items", items);
    if (categoryPickup != null) {
      menu.put("pickup_location", categoryPickup);
    }

    // Carrega também todos os endereços de retirada cadastrados por categoria da loja
    List<Map<String, Object>> allCategoryPickups =
        branchFilter == null
            ? jdbc.query(
                """
                        SELECT category, pickup_address, pickup_neighborhood, pickup_city, pickup_state, pickup_cep, pickup_notes
                        FROM tenant_delivery_category_configs
                        WHERE tenant_id = ? AND is_active = TRUE AND (pickup_address != '' OR pickup_city != '')
                        """,
                (rs, row) -> {
                  Map<String, Object> pick = new LinkedHashMap<>();
                  pick.put("category", rs.getString("category"));
                  pick.put("address", rs.getString("pickup_address"));
                  pick.put("neighborhood", rs.getString("pickup_neighborhood"));
                  pick.put("city", rs.getString("pickup_city"));
                  pick.put("state", rs.getString("pickup_state"));
                  pick.put("cep", rs.getString("pickup_cep"));
                  pick.put("notes", rs.getString("pickup_notes"));
                  return pick;
                },
                tenantId)
            : List.of();
    menu.put("category_pickups", allCategoryPickups);

    // A página da matriz anuncia o agente publicado; páginas de filial mantêm o nome atual.
    Optional<String> publicAgentName =
        branchFilter == null
            ? menuAssistant
                .findPublishedAgentName(tenantId)
                .or(() -> menuAssistant.findPublicAgentName(tenantId))
            : menuAssistant.findPublicAgentName(tenantId);
    publicAgentName.ifPresent(name -> menu.put("agent_name", name));
    return ResponseEntity.ok(menu);
  }

  @GetMapping("/api/public/delivery-menu/{slug}/delivery-options")
  public ResponseEntity<?> getPublicDeliveryOptions(
      @PathVariable String slug,
      @RequestParam(defaultValue = "3.5") double distanceKm,
      @RequestParam(defaultValue = "0.0") BigDecimal orderTotal,
      @RequestAttribute(PublicMenuAuthFilter.AUTH_ATTRIBUTE) PublicMenuAuthentication auth) {
    // Verify the authenticated key belongs to the slug's tenant
    String tenantId = auth.tenantId();
    boolean slugBelongsToTenant =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id = ? AND published = TRUE
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_category_configs c
                    JOIN tenant_delivery_public_menus m ON m.tenant_id = c.tenant_id
                    WHERE c.custom_public_slug = ? AND c.is_active = TRUE AND m.published = TRUE AND c.tenant_id = ?
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_branches b
                    WHERE b.slug = ? AND b.is_active = TRUE AND b.tenant_id = ?
                )
                """,
            Boolean.class,
            slug,
            tenantId,
            slug,
            tenantId,
            slug,
            tenantId);
    if (!Boolean.TRUE.equals(slugBelongsToTenant)) {
      return ResponseEntity.status(HttpServletResponse.SC_FORBIDDEN)
          .body(Map.of("message", "Chave de acesso não autorizada para este menu"));
    }

    // Resolve branch_id from slug
    UUID branchId = resolveBranchIdFromSlug(slug, tenantId);

    try {
      Map<String, Object> result =
          new LinkedHashMap<>(
              carrierService.calculateBestDelivery(tenantId, distanceKm, orderTotal));
      List<Map<String, Object>> deliveryOptions = new ArrayList<>();
      Object ownOptions = result.get("all_options");
      if (ownOptions instanceof List<?> options) {
        for (Object option : options) {
          if (option instanceof DeliveryCarrierOptimizerService.CarrierQuote quote) {
            // Check if branch allows own delivery
            boolean branchAllowsOwn = true;
            if (branchId != null) {
              branchAllowsOwn = branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, "IFOOD").equals("propria")
                  || branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, "UBER_EATS").equals("propria")
                  || branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, "99FOOD").equals("propria")
                  || branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, "RAPPI").equals("propria")
                  || branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, "KEETA").equals("propria");
            }
            if (branchAllowsOwn) {
              deliveryOptions.add(
                  Map.of(
                      "providerKey", quote.carrierKey(),
                      "providerName", quote.carrierName(),
                      "deliveryFee", quote.deliveryFee(),
                      "estimatedMinutes", quote.estimatedMinutes(),
                      "quoteStatus", "QUOTED",
                      "logisticsMode", "propria"));
            }
          }
        }
      }

      // 3. Partner delivery options - filter by branch logistics mode per platform
      List<String> platforms = List.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");
      for (String platform : platforms) {
        String effectiveMode = "propria";
        if (branchId != null) {
          effectiveMode = branchLogisticsService.getEffectiveLogisticsMode(tenantId, branchId, platform);
        } else {
          // Fallback to tenant-level config
          String tenantMode = jdbc.queryForObject(
              "SELECT logistics_mode FROM tenant_delivery_integrations WHERE tenant_id = ? AND platform = ?",
              String.class, tenantId, platform);
          if (tenantMode != null && !tenantMode.isBlank()) {
            effectiveMode = tenantMode.toLowerCase(Locale.ROOT);
          }
        }

        // Only include partner delivery if logistics mode is "plataforma"
        if ("plataforma".equals(effectiveMode)) {
          // Check if platform integration is active and healthy
          Boolean platformActive = jdbc.queryForObject(
              """
                    SELECT EXISTS (
                        SELECT 1 FROM tenant_delivery_integrations
                        WHERE tenant_id = ? AND platform = ?
                          AND UPPER(status) NOT IN (
                              'PENDING_AUTHORIZATION', 'PENDING_PARTNER_REGISTRATION', 'DISABLED')
                          AND UPPER(COALESCE(health_status, 'PENDING_APPROVAL')) NOT IN ('OFFLINE', 'AUTH_ERROR')
                    )
                    """,
              Boolean.class, tenantId, platform);

          if (Boolean.TRUE.equals(platformActive)) {
            // Also verify branch has merchant_id configured for this platform
            Boolean hasMerchant = false;
            if (branchId != null) {
              hasMerchant = jdbc.queryForObject(
                  """
                        SELECT EXISTS (
                            SELECT 1 FROM tenant_delivery_branch_merchants
                            WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                              AND merchant_id IS NOT NULL AND merchant_id <> ''
                        )
                        """,
                  Boolean.class, tenantId, branchId, platform);
            } else {
              // For main menu/category page, check if any branch has merchant for this platform
              hasMerchant = jdbc.queryForObject(
                  """
                        SELECT EXISTS (
                            SELECT 1 FROM tenant_delivery_branch_merchants
                            WHERE tenant_id = ? AND platform = ? AND is_active = TRUE
                              AND merchant_id IS NOT NULL AND merchant_id <> ''
                        )
                        """,
                  Boolean.class, tenantId, platform);
            }

            if (Boolean.TRUE.equals(hasMerchant)) {
              Map<String, Object> partnerOption = new LinkedHashMap<>();
              partnerOption.put("providerKey", platform);
              partnerOption.put("providerName", platform);
              partnerOption.put("deliveryFee", null);
              partnerOption.put("estimatedMinutes", null);
              partnerOption.put("quoteStatus", "PENDING");
              partnerOption.put("logisticsMode", "plataforma");
              deliveryOptions.add(partnerOption);
            }
          }
        }
      }

      boolean ownDeliveryAvailable = Boolean.TRUE.equals(result.get("delivery_available"));
      result.put("delivery_options", deliveryOptions);
      result.put("delivery_available", !deliveryOptions.isEmpty());
      if (!ownDeliveryAvailable && !deliveryOptions.isEmpty()) {
        Map<String, Object> firstOption = deliveryOptions.getFirst();
        result.put("lowest_delivery_fee", null);
        result.put("total_with_delivery", null);
        result.put("recommended_carrier", firstOption.get("providerName"));
        result.put("recommended_carrier_key", firstOption.get("providerKey"));
      }
      return ResponseEntity.ok(result);
    } catch (IllegalArgumentException exception) {
      return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
    }
  }

  @PostMapping("/api/public/delivery-menu/{slug}/agent-chat")
  public ResponseEntity<?> chatWithMenuAgent(
      @PathVariable String slug,
      @RequestBody Map<String, ?> request,
      @RequestAttribute(PublicMenuAuthFilter.AUTH_ATTRIBUTE) PublicMenuAuthentication auth) {
    String tenantId = auth.tenantId();

    // Verify the authenticated key belongs to the slug's tenant
    boolean slugBelongsToTenant =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id = ? AND published = TRUE
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_branches b
                    WHERE b.slug = ? AND b.is_active = TRUE AND b.tenant_id = ?
                )
                """,
            Boolean.class,
            slug,
            tenantId,
            slug,
            tenantId);
    if (!Boolean.TRUE.equals(slugBelongsToTenant)) {
      return ResponseEntity.status(HttpServletResponse.SC_FORBIDDEN)
          .body(Map.of("message", "Chave de acesso não autorizada para este menu"));
    }

    List<PublicMenuDetails> menus =
        jdbc.query(
            """
                SELECT tenant_id, title, description
                FROM tenant_delivery_public_menus
                WHERE slug = ? AND published = TRUE
                """,
            (rs, row) ->
                new PublicMenuDetails(
                    rs.getString("tenant_id"),
                    rs.getString("title"),
                    rs.getString("description"),
                    null),
            slug);
    if (menus.isEmpty()) {
      menus =
          jdbc.query(
              """
                    SELECT b.tenant_id, b.title, b.description, b.branch_id::text AS branch_id
                    FROM tenant_delivery_branches b
                    WHERE b.slug = ? AND b.is_active = TRUE
                    """,
              (rs, row) ->
                  new PublicMenuDetails(
                      rs.getString("tenant_id"),
                      rs.getString("title"),
                      rs.getString("description"),
                      rs.getString("branch_id")),
              slug);
    }
    if (menus.isEmpty()) return ResponseEntity.notFound().build();
    PublicMenuDetails menu = menus.getFirst();

    // Double-check menu tenant matches authenticated tenant
    if (!menu.tenantId().equals(tenantId)) {
      return ResponseEntity.status(HttpServletResponse.SC_FORBIDDEN)
          .body(Map.of("message", "Chave de acesso não autorizada para este menu"));
    }

    Object rawMessage = request.get("message");
    String question = rawMessage instanceof String message ? message.trim() : "";
    if (question.isBlank() || question.length() > 1000) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Informe uma pergunta com até 1.000 caracteres."));
    }

    Object rawDistance = request.get("distance_km");
    double distanceKm = rawDistance instanceof Number number ? number.doubleValue() : 3.5;
    if (!Double.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 100) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "A distância para estimar a entrega deve ser maior que zero e até 100 km."));
    }

    String catalogScope = menu.branchId() == null ? " AND branch_id IS NULL" : " AND branch_id = ?";
    List<Object> catalogParams = new ArrayList<>();
    catalogParams.add(menu.tenantId());
    if (menu.branchId() != null) catalogParams.add(UUID.fromString(menu.branchId()));
    List<PublicMenuAssistantService.CatalogItem> items =
        jdbc.query(
            """
                SELECT item_id, name, description, category, price
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND available = TRUE
                """
                + catalogScope
                + "\n"
                + """
                ORDER BY category, name
                LIMIT 100
                """,
            (rs, row) ->
                new PublicMenuAssistantService.CatalogItem(
                    rs.getObject("item_id", UUID.class).toString(),
                    rs.getString("name"),
                    rs.getString("description"),
                    rs.getString("category"),
                    rs.getBigDecimal("price")),
            catalogParams.toArray());

    List<PublicMenuAssistantService.CartItem> cart = parseCart(request.get("cart"), items);
    if (cart == null) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "O carrinho contém itens inválidos ou indisponíveis. Atualize o cardápio e tente novamente."));
    }
    List<PublicMenuAssistantService.ConversationTurn> history =
        parseChatHistory(request.get("history"));
    String latestOrderSummary =
        findCurrentOrderSummary(menu.tenantId(), request.get("latest_order_id"), question, history);
    String agentDisplayName =
        menuAssistant
            .findPublishedAgentName(menu.tenantId())
            .or(() -> menuAssistant.findPublicAgentName(menu.tenantId()))
            .orElse(menu.title());

    PublicMenuAssistantService.ChatReply reply =
        menuAssistant.answerWithPublishedBehavior(
            menu.tenantId(),
            question,
            menu.title(),
            menu.description(),
            items,
            distanceKm,
            cart,
            history,
            latestOrderSummary);

    return ResponseEntity.ok(
        Map.of(
            "agent_name", agentDisplayName,
            "answer", reply.answer(),
            "catalog_hits", reply.catalogHits(),
            "powered_by_ai", reply.poweredByAi()));
  }

  private List<PublicMenuAssistantService.CartItem> parseCart(
      Object rawCart, List<PublicMenuAssistantService.CatalogItem> items) {
    if (rawCart == null) return List.of();
    if (!(rawCart instanceof List<?> requestedItems) || requestedItems.size() > 40) return null;

    Map<String, PublicMenuAssistantService.CatalogItem> availableItems =
        items.stream()
            .filter(item -> item != null)
            .collect(java.util.stream.Collectors.toMap(item -> item.id(), item -> item));
    List<PublicMenuAssistantService.CartItem> cart = new java.util.ArrayList<>();
    java.util.Set<String> seenIds = new java.util.HashSet<>();
    for (Object rawItem : requestedItems) {
      if (!(rawItem instanceof Map<?, ?> item)) return null;
      Object rawId = item.get("item_id");
      Object rawQuantity = item.get("quantity");
      if (!(rawId instanceof String itemId) || !(rawQuantity instanceof Number quantityValue))
        return null;

      int quantity = quantityValue.intValue();
      if (quantityValue.doubleValue() != quantity
          || quantity < 1
          || quantity > 30
          || !seenIds.add(itemId)) {
        return null;
      }
      PublicMenuAssistantService.CatalogItem catalogItem = availableItems.get(itemId);
      if (catalogItem == null) return null;
      cart.add(new PublicMenuAssistantService.CartItem(catalogItem, quantity));
    }
    return List.copyOf(cart);
  }

  private List<PublicMenuAssistantService.ConversationTurn> parseChatHistory(Object rawHistory) {
    if (!(rawHistory instanceof List<?> turns)) return List.of();
    int firstTurn = Math.max(0, turns.size() - 12);
    return turns.subList(firstTurn, turns.size()).stream()
        .filter(Map.class::isInstance)
        .map(Map.class::cast)
        .filter(turn -> "user".equals(turn.get("role")) || "assistant".equals(turn.get("role")))
        .filter(turn -> turn.get("content") instanceof String)
        .map(
            turn ->
                new PublicMenuAssistantService.ConversationTurn(
                    String.valueOf(turn.get("role")), ((String) turn.get("content")).trim()))
        .filter(turn -> !turn.content().isBlank())
        .map(
            turn ->
                turn.content().length() > 1000
                    ? new PublicMenuAssistantService.ConversationTurn(
                        turn.role(), turn.content().substring(0, 1000))
                    : turn)
        .toList();
  }

  private String findCurrentOrderSummary(
      String tenantId,
      Object rawOrderId,
      String question,
      List<PublicMenuAssistantService.ConversationTurn> history) {
    String orderId = rawOrderId instanceof String id ? id : "";
    if (orderId.isBlank()) {
      List<String> messages = new java.util.ArrayList<>();
      messages.add(question);
      history.forEach(turn -> messages.add(turn.content()));
      orderId =
          messages.stream()
              .map(message -> ORDER_ID_PATTERN.matcher(message))
              .filter(matcher -> matcher.find())
              .map(matcher -> matcher.group())
              .reduce((first, second) -> second)
              .orElse("");
    }
    if (orderId.isBlank()) return "";
    try {
      UUID.fromString(orderId);
      List<String> statuses =
          jdbc.query(
              """
                    SELECT status
                    FROM tenant_delivery_orders
                    WHERE tenant_id = ? AND platform = 'PUBLIC_MENU' AND platform_order_id = ?
                    """,
              (rs, row) -> rs.getString("status"),
              tenantId,
              orderId);
      if (statuses.isEmpty()) return "";
      String status =
          switch (statuses.getFirst()) {
            case "RECEIVED" -> "foi recebido e aguarda confirmação da loja";
            case "CONFIRMED" -> "foi confirmado pela loja";
            case "PREPARING" -> "está sendo preparado";
            case "READY" -> "está pronto";
            case "DISPATCHED" -> "saiu para entrega";
            case "DELIVERED" -> "foi entregue";
            case "CANCELLED" -> "foi cancelado";
            default -> "está em atualização pela loja";
          };
      return "Seu pedido " + orderId + " " + status + ".";
    } catch (IllegalArgumentException exception) {
      return "";
    }
  }

  private record PublicMenuDetails(
      String tenantId, String title, String description, String branchId) {}

  private Map<String, Object> stringObjectMap(Object value) {
    if (!(value instanceof Map<?, ?> values)) return null;
    Map<String, Object> result = new LinkedHashMap<>();
    values.forEach(
        (key, entryValue) -> {
          if (key instanceof String stringKey) result.put(stringKey, entryValue);
        });
    return result;
  }

  @PostMapping("/api/public/delivery-menu/{slug}/orders")
  public ResponseEntity<?> submitOrder(
      @PathVariable String slug,
      @RequestBody Map<String, Object> body,
      @RequestAttribute(PublicMenuAuthFilter.AUTH_ATTRIBUTE) PublicMenuAuthentication auth) {
    String customerName = text(body, "customer_name");
    String customerPhone = text(body, "customer_phone").replaceAll("[^0-9]", "");
    String notes = text(body, "notes");
    String deliveryProvider = text(body, "delivery_provider");
    if (deliveryProvider.isBlank()) deliveryProvider = "PROPRIA";
    deliveryProvider = deliveryProvider.trim().toUpperCase(Locale.ROOT);
    Object rawItems = body.get("items");
    Object rawDistance = body.get("distance_km");
    double distanceKm = rawDistance instanceof Number number ? number.doubleValue() : Double.NaN;
    if (customerName.isBlank()
        || customerName.length() > 120
        || customerPhone.length() < 8
        || customerPhone.length() > 15
        || !deliveryProvider.matches("[A-Z0-9_-]{1,50}")
        || !Double.isFinite(distanceKm)
        || distanceKm <= 0
        || distanceKm > 200
        || notes.length() > 500
        || !(rawItems instanceof List<?> requestedItems)
        || requestedItems.isEmpty()
        || requestedItems.size() > 40) {
      return ResponseEntity.badRequest()
          .body(
              Map.of(
                  "message",
                  "Informe nome, telefone, distância válida e pelo menos um item válido no pedido."));
    }
    String tenantId = auth.tenantId();

    // Verify the authenticated key belongs to the slug's tenant
    boolean slugBelongsToTenant =
        jdbc.queryForObject(
            """
                SELECT EXISTS (
                    SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id = ? AND published = TRUE
                    UNION ALL
                    SELECT 1 FROM tenant_delivery_branches b
                    WHERE b.slug = ? AND b.is_active = TRUE AND b.tenant_id = ?
                )
                """,
            Boolean.class,
            slug,
            tenantId,
            slug,
            tenantId);
    if (!Boolean.TRUE.equals(slugBelongsToTenant)) {
      return ResponseEntity.status(HttpServletResponse.SC_FORBIDDEN)
          .body(Map.of("message", "Chave de acesso não autorizada para este menu"));
    }

    String branchId = null;
    // Check if slug belongs to a branch (for branch_id context)
    List<Map<String, String>> branches =
        jdbc.query(
            """
                SELECT b.branch_id::text AS branch_id
                FROM tenant_delivery_branches b
                WHERE b.slug = ? AND b.is_active = TRUE AND b.tenant_id = ?
                """,
            (rs, row) ->
                Map.of(
                    "branch_id", rs.getString("branch_id")),
            slug,
            tenantId);
    if (!branches.isEmpty()) {
      branchId = branches.getFirst().get("branch_id");
    }

    Map<UUID, Integer> quantities = new LinkedHashMap<>();
    try {
      for (Object requested : requestedItems) {
        if (!(requested instanceof Map<?, ?> item)) throw new IllegalArgumentException();
        UUID id = UUID.fromString(String.valueOf(item.get("id")));
        Object quantityValue = item.get("quantity");
        if (!(quantityValue instanceof Number number)) throw new IllegalArgumentException();
        int quantity = number.intValue();
        if (number.doubleValue() != quantity || quantity < 1 || quantity > 30) {
          throw new IllegalArgumentException();
        }
        Integer previousQuantity = quantities.get(id);
        int totalQuantity = (previousQuantity == null ? 0 : previousQuantity.intValue()) + quantity;
        if (totalQuantity > 30) throw new IllegalArgumentException();
        quantities.put(id, totalQuantity);
      }
    } catch (IllegalArgumentException e) {
      return ResponseEntity.badRequest()
          .body(Map.of("message", "Um ou mais produtos ou quantidades são inválidos."));
    }

    List<Map<String, Object>> orderItems = new ArrayList<>();
    BigDecimal total = BigDecimal.ZERO;
    for (Map.Entry<UUID, Integer> requested : quantities.entrySet()) {
      String branchScope = branchId == null ? " AND branch_id IS NULL" : " AND branch_id = ?";
      List<Object> itemParams = new ArrayList<>(List.of(tenantId, requested.getKey()));
      if (branchId != null) itemParams.add(UUID.fromString(branchId));
      List<Map<String, Object>> found =
          jdbc.query(
              """
                    SELECT name, price FROM tenant_delivery_catalog_items
                    WHERE tenant_id = ? AND item_id = ? AND available = TRUE
                    """
                  + branchScope,
              (rs, row) ->
                  Map.<String, Object>of(
                      "name", rs.getString("name"), "price", rs.getBigDecimal("price")),
              itemParams.toArray());
      if (found.isEmpty()) {
        return ResponseEntity.badRequest()
            .body(Map.of("message", "Um produto do pedido não está mais disponível."));
      }
      BigDecimal price = (BigDecimal) found.getFirst().get("price");
      String name = String.valueOf(found.getFirst().get("name"));
      orderItems.add(Map.of("name", name, "quantity", requested.getValue(), "price", price));
      total = total.add(price.multiply(BigDecimal.valueOf(requested.getValue())));
    }

    BigDecimal deliveryFee = null;
    String logisticsMode;
    String deliveryProviderName;
    if ("PROPRIA".equals(deliveryProvider)) {
      Map<String, Object> delivery;
      try {
        delivery = carrierService.calculateBestDelivery(tenantId, distanceKm, total);
      } catch (IllegalArgumentException exception) {
        return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
      }
      if (!Boolean.TRUE.equals(delivery.get("delivery_available"))) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
            .body(
                Map.of(
                    "message",
                    "A entrega própria não está disponível para esta distância e valor do pedido."));
      }
      deliveryFee = (BigDecimal) delivery.get("lowest_delivery_fee");
      logisticsMode = "propria";
      deliveryProviderName = "Entrega própria da loja";
    } else {
      List<String> configuredPartners =
          jdbc.query(
              """
                    SELECT platform
                    FROM tenant_delivery_integrations
                    WHERE tenant_id = ? AND platform = ?
                      AND UPPER(logistics_mode) = 'PLATAFORMA'
                      AND UPPER(status) NOT IN (
                          'PENDING_AUTHORIZATION', 'PENDING_PARTNER_REGISTRATION', 'DISABLED')
                      AND UPPER(COALESCE(health_status, 'PENDING_APPROVAL')) NOT IN ('OFFLINE', 'AUTH_ERROR')
                    """,
              (rs, row) -> rs.getString("platform"),
              tenantId,
              deliveryProvider);
      if (configuredPartners.isEmpty()) {
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY)
            .body(Map.of("message", "O parceiro de entrega escolhido não está disponível."));
      }
      logisticsMode = "plataforma";
      deliveryProviderName = configuredPartners.getFirst();
    }
    if (deliveryFee != null) total = total.add(deliveryFee);

    String orderId = UUID.randomUUID().toString();
    Map<String, Object> details = new LinkedHashMap<>();
    details.put("customer_name", customerName.trim());
    details.put("customer_phone", customerPhone);
    details.put("items_total", total.subtract(deliveryFee == null ? BigDecimal.ZERO : deliveryFee));
    details.put("delivery_fee", deliveryFee);
    details.put("delivery_distance_km", distanceKm);
    details.put("delivery_provider", deliveryProviderName);
    details.put("delivery_provider_key", deliveryProvider);
    details.put("delivery_fee_pending", deliveryFee == null);
    details.put("delivery_type", logisticsMode);
    details.put("total_amount", total);
    details.put("items", orderItems);
    details.put("notes", notes.trim());
    if (branchId != null) details.put("branch_id", branchId);

    String initialStatus = "RECEIVED";
    String responseMessage = "Pedido enviado à loja para confirmação.";

    try {
      String encrypted =
          tenants.encryptTenantData("delivery-order:PUBLIC_MENU:" + orderId, details);
      jdbc.update(
          """
                    INSERT INTO tenant_delivery_orders
                        (tenant_id, platform, platform_order_id, status, details, delivery_fee,
                         total_amount, customer_name, logistics_mode, notes, updated_at)
                    VALUES (?, 'PUBLIC_MENU', ?, ?, ?::jsonb, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                    """,
          tenantId,
          orderId,
          initialStatus,
          mapper.writeValueAsString(Map.of("ciphertext", encrypted)),
          deliveryFee,
          total,
          customerName.trim(),
          logisticsMode,
          notes.trim());
      if (deliveryFee != null) {
        jdbc.update(
            """
                        INSERT INTO tenant_delivery_quote_history
                          (tenant_id, platform, platform_order_id, delivery_fee, source)
                        VALUES (?, 'PUBLIC_MENU', ?, ?, 'ORDER_EVENT')
                        """,
            tenantId,
            orderId,
            deliveryFee);
      }

      // Se logística é "plataforma", enfileirar no outbox para envio ao parceiro
      if ("plataforma".equals(logisticsMode)) {
        initialStatus = "QUEUED_FOR_PARTNER";
        responseMessage = "Pedido enfileirado para envio ao parceiro de entrega.";

        // Atualizar status do pedido
        jdbc.update(
            """
                UPDATE tenant_delivery_orders
                SET status = ?, updated_at = CURRENT_TIMESTAMP
                WHERE tenant_id = ? AND platform = 'PUBLIC_MENU' AND platform_order_id = ?
                """,
            initialStatus, tenantId, orderId);

        // Obter merchant_id da filial para a plataforma
        UUID branchUuid = branchId != null ? UUID.fromString(branchId) : null;
        String merchantId = null;
        if (branchUuid != null) {
          merchantId = jdbc.queryForObject(
              """
                  SELECT merchant_id FROM tenant_delivery_branch_merchants
                  WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                  """,
              String.class, tenantId, branchUuid, deliveryProvider);
        }

        // Preparar payload para o outbox
        Map<String, Object> outboxPayload = new LinkedHashMap<>(details);
        outboxPayload.put("order_id", orderId);
        outboxPayload.put("customer", Map.of(
            "name", customerName.trim(),
            "phone", customerPhone
        ));
        outboxPayload.put("delivery_address", Map.of(
            // O endereço de entrega seria passado no pedido, por enquanto deixamos vazio
            // O frontend deve enviar delivery_address no body
            "distance_km", distanceKm
        ));

        // Enfileirar no outbox
        try {
          orderOutboxService.enqueueOrder(
              tenantId,
              branchUuid,
              deliveryProvider,
              orderId,
              outboxPayload).join(); // Wait for completion to catch errors
        } catch (Exception e) {
          // Se falhar ao enfileirar, marcar pedido como PARTNER_UNAVAILABLE
          logger.error("Falha ao enfileirar pedido no outbox: tenant={}, orderId={}", tenantId, orderId, e);
          jdbc.update(
              """
                  UPDATE tenant_delivery_orders
                  SET status = 'PARTNER_UNAVAILABLE', updated_at = CURRENT_TIMESTAMP
                  WHERE tenant_id = ? AND platform = 'PUBLIC_MENU' AND platform_order_id = ?
                  """,
              tenantId, orderId);
          initialStatus = "PARTNER_UNAVAILABLE";
          responseMessage = "Pedido recebido, mas o parceiro de entrega está indisponível no momento. A loja entrará em contato.";
        }
      }

    } catch (Exception e) {
      throw new IllegalStateException("Não foi possível registrar o pedido da loja.", e);
    }
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(
            Map.of(
                "status", initialStatus,
                "order_id", orderId,
                "message", responseMessage));
  }

  @GetMapping("/api/public/delivery-menu/media/{mediaId}")
  public ResponseEntity<byte[]> getPublicImage(@PathVariable UUID mediaId) {
    List<Map<String, Object>> matches =
        jdbc.query(
            """
                SELECT m.content_type, m.content
                FROM tenant_delivery_menu_media m
                WHERE m.media_id = ?
                  AND (
                    EXISTS (SELECT 1 FROM tenant_delivery_catalog_items i
                            JOIN tenant_delivery_public_menus p ON p.tenant_id = i.tenant_id AND p.published = TRUE
                            WHERE i.image_media_id = m.media_id AND i.available = TRUE)
                    OR EXISTS (SELECT 1 FROM tenant_delivery_catalog_items i
                               JOIN tenant_delivery_branches b ON b.branch_id = i.branch_id AND b.is_active = TRUE
                               WHERE i.image_media_id = m.media_id AND i.available = TRUE)
                    OR EXISTS (SELECT 1 FROM tenant_delivery_public_menus p
                               WHERE p.logo_media_id = m.media_id AND p.published = TRUE)
                    OR EXISTS (SELECT 1 FROM tenant_delivery_public_menus p
                               JOIN tenant_delivery_branches b ON b.tenant_id = p.tenant_id AND b.is_active = TRUE
                               WHERE p.logo_media_id = m.media_id)
                  )
                """,
            (rs, row) ->
                Map.<String, Object>of(
                    "content_type",
                    rs.getString("content_type"),
                    "content",
                    rs.getBytes("content")),
            mediaId);
    if (matches.isEmpty()) return ResponseEntity.notFound().build();
    Map<String, Object> image = matches.getFirst();
    return ResponseEntity.ok()
        .header(HttpHeaders.CACHE_CONTROL, "public, max-age=3600")
        .contentType(MediaType.parseMediaType(String.valueOf(image.get("content_type"))))
        .body((byte[]) image.get("content"));
  }

  private boolean validImage(byte[] bytes, String contentType) {
    try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
      if (input == null) return false;
      Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
      if (!readers.hasNext()) return false;
      ImageReader reader = readers.next();
      try {
        reader.setInput(input, true, true);
        String format = reader.getFormatName();
        int width = reader.getWidth(0);
        int height = reader.getHeight(0);
        return (("image/jpeg".equals(contentType) && format.equalsIgnoreCase("JPEG"))
                || ("image/png".equals(contentType) && format.equalsIgnoreCase("PNG")))
            && width > 0
            && height > 0
            && width <= 5000
            && height <= 5000;
      } finally {
        reader.dispose();
      }
    } catch (Exception e) {
      return false;
    }
  }

  private String publicMediaUrl(UUID id) {
    return id == null ? null : "/api/public/delivery-menu/media/" + id;
  }

  private String text(Map<String, ?> body, String key) {
    Object value = body.get(key);
    return value instanceof String string ? string.trim() : "";
  }

  /**
   * Resolve branch_id from slug by checking branch, category config, or main menu.
   * Returns null if no branch is associated (main menu or category page).
   */
  private UUID resolveBranchIdFromSlug(String slug, String tenantId) {
    // 1. Check branch page
    UUID branchId = jdbc.queryForObject(
        """
        SELECT branch_id FROM tenant_delivery_branches
        WHERE slug = ? AND tenant_id = ? AND is_active = TRUE
        """,
        UUID.class, slug, tenantId);
    if (branchId != null) return branchId;

    // 2. Check category config page
    return jdbc.queryForObject(
        """
        SELECT b.branch_id FROM tenant_delivery_branches b
        JOIN tenant_delivery_category_configs c ON c.tenant_id = b.tenant_id
        WHERE c.custom_public_slug = ? AND c.tenant_id = ? AND c.is_active = TRUE AND b.is_active = TRUE
        LIMIT 1
        """,
        UUID.class, slug, tenantId);
  }
}
