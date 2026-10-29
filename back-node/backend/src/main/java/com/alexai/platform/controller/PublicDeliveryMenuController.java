package com.alexai.platform.controller;

import com.alexai.platform.security.ApiAuthenticationFilter;
import com.alexai.platform.service.DeliveryCarrierOptimizerService;
import com.alexai.platform.service.PublicMenuAssistantService;
import com.alexai.platform.service.TenantProvisioningService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

@RestController
public class PublicDeliveryMenuController {

    private static final Pattern SLUG_PATTERN = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final Pattern ORDER_ID_PATTERN = Pattern.compile(
            "(?i)\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b");
    private static final int MAX_IMAGE_BYTES = 500_000;

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final TenantProvisioningService tenants;
    private final DeliveryCarrierOptimizerService carrierService;
    private final PublicMenuAssistantService menuAssistant;

    public PublicDeliveryMenuController(
            JdbcTemplate jdbc, ObjectMapper mapper, TenantProvisioningService tenants,
            DeliveryCarrierOptimizerService carrierService, PublicMenuAssistantService menuAssistant) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.tenants = tenants;
        this.carrierService = carrierService;
        this.menuAssistant = menuAssistant;
    }

    @GetMapping("/api/tenant/delivery/menu")
    public ResponseEntity<?> getSettings(
            @RequestAttribute(ApiAuthenticationFilter.TENANT_ATTRIBUTE)
                    TenantProvisioningService.TenantAuthentication tenant) {
        List<Map<String, Object>> rows = jdbc.query("""
                SELECT slug, title, description, accent_color, logo_media_id, published
                FROM tenant_delivery_public_menus
                WHERE tenant_id = ?
                """, (rs, row) -> {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("slug", rs.getString("slug"));
            result.put("title", rs.getString("title"));
            result.put("description", rs.getString("description"));
            result.put("accent_color", rs.getString("accent_color"));
            result.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
            result.put("published", rs.getBoolean("published"));
            return result;
        }, tenant.tenantId());
        if (!rows.isEmpty()) return ResponseEntity.ok(rows.getFirst());

        String slugSuffix = tenant.tenantId().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "");
        return ResponseEntity.ok(Map.of(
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
        if (!SLUG_PATTERN.matcher(slug).matches() || slug.length() > 80
                || title.isBlank() || title.length() > 120 || description.length() > 1000
                || !accentColor.matches("#[0-9a-fA-F]{6}")
                || !(publishedValue instanceof Boolean)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Confira o endereço, título, descrição, cor e estado de publicação do menu."));
        }
        UUID logoId = null;
        if (!logoIdValue.isBlank()) {
            try {
                logoId = UUID.fromString(logoIdValue);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().body(Map.of("message", "Imagem de identidade inválida."));
            }
            Boolean belongsToTenant = jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM tenant_delivery_menu_media WHERE tenant_id = ? AND media_id = ?)
                    """, Boolean.class, tenant.tenantId(), logoId);
            if (!Boolean.TRUE.equals(belongsToTenant)) {
                return ResponseEntity.badRequest().body(Map.of("message", "A imagem selecionada não pertence a este negócio."));
            }
        }

        Boolean slugUsed = jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM tenant_delivery_public_menus WHERE slug = ? AND tenant_id <> ?)
                """, Boolean.class, slug, tenant.tenantId());
        if (Boolean.TRUE.equals(slugUsed)) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Esse endereço público já está sendo usado por outra loja."));
        }
        jdbc.update("""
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
                """, tenant.tenantId(), slug, title, description, accentColor, logoId, publishedValue);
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
            return ResponseEntity.badRequest().body(Map.of("message", "O arquivo de imagem está inválido."));
        }
        if (bytes.length == 0 || bytes.length > MAX_IMAGE_BYTES || !validImage(bytes, contentType)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "A imagem precisa ser JPEG/PNG válida e ter no máximo 500 KB."));
        }
        UUID mediaId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO tenant_delivery_menu_media (media_id, tenant_id, content_type, content)
                VALUES (?, ?, ?, ?)
                """, mediaId, tenant.tenantId(), contentType, bytes);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("media_id", mediaId.toString()));
    }

    @GetMapping("/api/public/delivery-menu/{slug}")
    public ResponseEntity<?> getPublicMenu(@PathVariable String slug) {
        List<Map<String, Object>> menus = jdbc.query("""
                SELECT tenant_id, slug, title, description, accent_color, logo_media_id
                FROM tenant_delivery_public_menus
                WHERE slug = ? AND published = TRUE
                """, (rs, row) -> {
            Map<String, Object> menu = new LinkedHashMap<>();
            menu.put("tenant_id", rs.getString("tenant_id"));
            menu.put("slug", rs.getString("slug"));
            menu.put("title", rs.getString("title"));
            menu.put("description", rs.getString("description"));
            menu.put("accent_color", rs.getString("accent_color"));
            menu.put("logo_media_id", rs.getObject("logo_media_id", UUID.class));
            return menu;
        }, slug);
        if (menus.isEmpty()) return ResponseEntity.notFound().build();
        Map<String, Object> menu = menus.getFirst();
        String tenantId = String.valueOf(menu.get("tenant_id"));
        menu.remove("tenant_id");
        UUID logoId = (UUID) menu.remove("logo_media_id");
        menu.put("logo_url", publicMediaUrl(logoId));
        List<Map<String, Object>> items = jdbc.query("""
                SELECT item_id, name, description, category, price, image_media_id
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND available = TRUE
                ORDER BY category, name
                """, (rs, row) -> {
            UUID imageId = rs.getObject("image_media_id", UUID.class);
            return Map.<String, Object>of(
                    "id", rs.getObject("item_id", UUID.class).toString(),
                    "name", rs.getString("name"),
                    "description", rs.getString("description"),
                    "category", rs.getString("category"),
                    "price", rs.getBigDecimal("price"),
                    "available", true,
                    "image_url", publicMediaUrl(imageId) == null ? "" : publicMediaUrl(imageId));
        }, tenantId);
        menu.put("items", items);
        // Inclui o nome do agente ativo para o frontend inicializar o chat corretamente
        menuAssistant.findPublicAgentName(tenantId).ifPresent(name -> menu.put("agent_name", name));
        return ResponseEntity.ok(menu);
    }

    @GetMapping("/api/public/delivery-menu/{slug}/delivery-options")
    public ResponseEntity<?> getPublicDeliveryOptions(
            @PathVariable String slug,
            @RequestParam(defaultValue = "3.5") double distanceKm,
            @RequestParam(defaultValue = "0.0") BigDecimal orderTotal) {
        String tenantId = jdbc.query("""
                SELECT tenant_id FROM tenant_delivery_public_menus WHERE slug = ? AND published = TRUE
                """, rs -> rs.next() ? rs.getString("tenant_id") : null, slug);
        if (tenantId == null) return ResponseEntity.notFound().build();

        try {
            return ResponseEntity.ok(carrierService.calculateBestDelivery(tenantId, distanceKm, orderTotal));
        } catch (IllegalArgumentException exception) {
            return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
        }
    }

    @PostMapping("/api/public/delivery-menu/{slug}/agent-chat")
    public ResponseEntity<?> chatWithMenuAgent(
            @PathVariable String slug,
            @RequestBody Map<String, ?> request) {
        List<PublicMenuDetails> menus = jdbc.query("""
                SELECT tenant_id, title, description
                FROM tenant_delivery_public_menus
                WHERE slug = ? AND published = TRUE
                """, (rs, row) -> new PublicMenuDetails(
                rs.getString("tenant_id"), rs.getString("title"), rs.getString("description")), slug);
        if (menus.isEmpty()) return ResponseEntity.notFound().build();
        PublicMenuDetails menu = menus.getFirst();

        Object rawMessage = request.get("message");
        String question = rawMessage instanceof String message ? message.trim() : "";
        if (question.isBlank() || question.length() > 1000) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Informe uma pergunta com até 1.000 caracteres."));
        }

        Object rawDistance = request.get("distance_km");
        double distanceKm = rawDistance instanceof Number number ? number.doubleValue() : 3.5;
        if (!Double.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 100) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "A distância para estimar a entrega deve ser maior que zero e até 100 km."));
        }

        List<PublicMenuAssistantService.CatalogItem> items = jdbc.query("""
                SELECT item_id, name, description, category, price
                FROM tenant_delivery_catalog_items
                WHERE tenant_id = ? AND available = TRUE
                ORDER BY category, name
                LIMIT 100
                """, (rs, row) -> new PublicMenuAssistantService.CatalogItem(
                rs.getObject("item_id", UUID.class).toString(),
                rs.getString("name"),
                rs.getString("description"),
                rs.getString("category"),
                rs.getBigDecimal("price")), menu.tenantId());

        List<PublicMenuAssistantService.CartItem> cart = parseCart(request.get("cart"), items);
        if (cart == null) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "O carrinho contém itens inválidos ou indisponíveis. Atualize o cardápio e tente novamente."));
        }
        List<PublicMenuAssistantService.ConversationTurn> history = parseChatHistory(request.get("history"));
        String latestOrderSummary = findCurrentOrderSummary(
                menu.tenantId(), request.get("latest_order_id"), question, history);
        // Resolve o nome do agente público (LLM tenant ou assistente padrão)
        String agentDisplayName = menuAssistant.findPublicAgentName(menu.tenantId())
                .orElse(menu.title());

        PublicMenuAssistantService.ChatReply reply = menuAssistant.answer(
                menu.tenantId(), question, menu.title(), menu.description(), items, distanceKm,
                cart, history, latestOrderSummary);

        return ResponseEntity.ok(Map.of(
                "agent_name", agentDisplayName,
                "answer", reply.answer(),
                "catalog_hits", reply.catalogHits(),
                "powered_by_ai", reply.poweredByAi()
        ));
    }

    private List<PublicMenuAssistantService.CartItem> parseCart(
            Object rawCart, List<PublicMenuAssistantService.CatalogItem> items) {
        if (rawCart == null) return List.of();
        if (!(rawCart instanceof List<?> requestedItems) || requestedItems.size() > 40) return null;

        Map<String, PublicMenuAssistantService.CatalogItem> availableItems = items.stream()
                .collect(java.util.stream.Collectors.toMap(
                        PublicMenuAssistantService.CatalogItem::id, item -> item));
        List<PublicMenuAssistantService.CartItem> cart = new java.util.ArrayList<>();
        java.util.Set<String> seenIds = new java.util.HashSet<>();
        for (Object rawItem : requestedItems) {
            if (!(rawItem instanceof Map<?, ?> item)) return null;
            Object rawId = item.get("item_id");
            Object rawQuantity = item.get("quantity");
            if (!(rawId instanceof String itemId) || !(rawQuantity instanceof Number quantityValue)) return null;

            int quantity = quantityValue.intValue();
            if (quantityValue.doubleValue() != quantity || quantity < 1 || quantity > 30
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
                .map(turn -> new PublicMenuAssistantService.ConversationTurn(
                        String.valueOf(turn.get("role")),
                        ((String) turn.get("content")).trim()))
                .filter(turn -> !turn.content().isBlank())
                .map(turn -> turn.content().length() > 1000
                        ? new PublicMenuAssistantService.ConversationTurn(
                                turn.role(), turn.content().substring(0, 1000))
                        : turn)
                .toList();
    }

    private String findCurrentOrderSummary(
            String tenantId, Object rawOrderId, String question,
            List<PublicMenuAssistantService.ConversationTurn> history) {
        String orderId = rawOrderId instanceof String id ? id : "";
        if (orderId.isBlank()) {
            List<String> messages = new java.util.ArrayList<>();
            messages.add(question);
            history.forEach(turn -> messages.add(turn.content()));
            orderId = messages.stream()
                    .map(message -> ORDER_ID_PATTERN.matcher(message))
                    .filter(java.util.regex.Matcher::find)
                    .map(java.util.regex.Matcher::group)
                    .reduce((first, second) -> second)
                    .orElse("");
        }
        if (orderId.isBlank()) return "";
        try {
            UUID.fromString(orderId);
            List<String> statuses = jdbc.query("""
                    SELECT status
                    FROM tenant_delivery_orders
                    WHERE tenant_id = ? AND platform = 'PUBLIC_MENU' AND platform_order_id = ?
                    """, (rs, row) -> rs.getString("status"), tenantId, orderId);
            if (statuses.isEmpty()) return "";
            String status = switch (statuses.getFirst()) {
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

    private record PublicMenuDetails(String tenantId, String title, String description) {}

    @PostMapping("/api/public/delivery-menu/{slug}/orders")
    public ResponseEntity<?> submitOrder(
            @PathVariable String slug,
            @RequestBody Map<String, Object> body) {
        String customerName = text(body, "customer_name");
        String customerPhone = text(body, "customer_phone").replaceAll("[^0-9]", "");
        String notes = text(body, "notes");
        Object rawItems = body.get("items");
        Object rawDistance = body.get("distance_km");
        double distanceKm = rawDistance instanceof Number number ? number.doubleValue() : Double.NaN;
        if (customerName.isBlank() || customerName.length() > 120
                || customerPhone.length() < 8 || customerPhone.length() > 15
                || !Double.isFinite(distanceKm) || distanceKm <= 0 || distanceKm > 200
                || notes.length() > 500 || !(rawItems instanceof List<?> requestedItems)
                || requestedItems.isEmpty() || requestedItems.size() > 40) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Informe nome, telefone, distância válida e pelo menos um item válido no pedido."));
        }
        String tenantId = jdbc.query("""
                SELECT tenant_id FROM tenant_delivery_public_menus WHERE slug = ? AND published = TRUE
                """, rs -> rs.next() ? rs.getString("tenant_id") : null, slug);
        if (tenantId == null) return ResponseEntity.notFound().build();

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
                int totalQuantity = quantities.merge(id, quantity, Integer::sum);
                if (totalQuantity > 30) throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Um ou mais produtos ou quantidades são inválidos."));
        }

        List<Map<String, Object>> orderItems = new ArrayList<>();
        BigDecimal total = BigDecimal.ZERO;
        for (Map.Entry<UUID, Integer> requested : quantities.entrySet()) {
            List<Map<String, Object>> found = jdbc.query("""
                    SELECT name, price FROM tenant_delivery_catalog_items
                    WHERE tenant_id = ? AND item_id = ? AND available = TRUE
                    """, (rs, row) -> Map.<String, Object>of(
                    "name", rs.getString("name"), "price", rs.getBigDecimal("price")),
                    tenantId, requested.getKey());
            if (found.isEmpty()) {
                return ResponseEntity.badRequest()
                        .body(Map.of("message", "Um produto do pedido não está mais disponível."));
            }
            BigDecimal price = (BigDecimal) found.getFirst().get("price");
            String name = String.valueOf(found.getFirst().get("name"));
            orderItems.add(Map.of("name", name, "quantity", requested.getValue(), "price", price));
            total = total.add(price.multiply(BigDecimal.valueOf(requested.getValue())));
        }

        Map<String, Object> delivery;
        try {
            delivery = carrierService.calculateBestDelivery(tenantId, distanceKm, total);
        } catch (IllegalArgumentException exception) {
            return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
        }
        if (!Boolean.TRUE.equals(delivery.get("delivery_available"))) {
            return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(Map.of(
                    "message", "A loja não oferece entrega própria ativa para esta distância e valor de pedido."));
        }
        BigDecimal deliveryFee = (BigDecimal) delivery.get("lowest_delivery_fee");
        total = total.add(deliveryFee);

        String orderId = UUID.randomUUID().toString();
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("customer_name", customerName.trim());
        details.put("customer_phone", customerPhone);
        details.put("items_total", total.subtract(deliveryFee));
        details.put("delivery_fee", deliveryFee);
        details.put("delivery_distance_km", distanceKm);
        details.put("delivery_provider", delivery.get("recommended_carrier"));
        details.put("total_amount", total);
        details.put("items", orderItems);
        details.put("notes", notes.trim());
        try {
            String encrypted = tenants.encryptTenantData("delivery-order:PUBLIC_MENU:" + orderId, details);
            jdbc.update("""
                    INSERT INTO tenant_delivery_orders
                        (tenant_id, platform, platform_order_id, status, details, updated_at)
                    VALUES (?, 'PUBLIC_MENU', ?, 'RECEIVED', ?::jsonb, CURRENT_TIMESTAMP)
                    """, tenantId, orderId, mapper.writeValueAsString(Map.of("ciphertext", encrypted)));
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível registrar o pedido da loja.", e);
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                "status", "RECEIVED",
                "order_id", orderId,
                "message", "Pedido enviado à loja para confirmação."));
    }

    @GetMapping("/api/public/delivery-menu/media/{mediaId}")
    public ResponseEntity<byte[]> getPublicImage(@PathVariable UUID mediaId) {
        List<Map<String, Object>> matches = jdbc.query("""
                SELECT m.content_type, m.content
                FROM tenant_delivery_menu_media m
                WHERE m.media_id = ?
                  AND (
                    EXISTS (SELECT 1 FROM tenant_delivery_catalog_items i
                            JOIN tenant_delivery_public_menus p ON p.tenant_id = i.tenant_id AND p.published = TRUE
                            WHERE i.image_media_id = m.media_id AND i.available = TRUE)
                    OR EXISTS (SELECT 1 FROM tenant_delivery_public_menus p
                               WHERE p.logo_media_id = m.media_id AND p.published = TRUE)
                  )
                """, (rs, row) -> Map.<String, Object>of(
                "content_type", rs.getString("content_type"), "content", rs.getBytes("content")), mediaId);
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
                        && width > 0 && height > 0 && width <= 5000 && height <= 5000;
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
}
