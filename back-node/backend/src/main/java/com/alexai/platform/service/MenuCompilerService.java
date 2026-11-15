/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.alexai.platform.model.menu.MenuItem;
import com.alexai.platform.model.menu.MenuCategory;
import com.alexai.platform.model.menu.ModifierGroup;
import com.alexai.platform.model.menu.ModifierOption;
import com.alexai.platform.model.menu.PublicMenu;
import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;
import java.util.Arrays;
import java.util.Objects;
import java.util.Locale;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Service to compile the generic menu structure from database.
 * Builds categories, items, modifier groups, and options into a complete PublicMenu.
 */
@Service
public class MenuCompilerService {

    private final JdbcTemplate jdbc;

    public MenuCompilerService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Compile the complete public menu for a tenant and optional branch filter.
     */
    public PublicMenu compilePublicMenu(String tenantId, UUID branchId, String categoryFilter, String slug) {
        // 1. Load categories (hierarchical)
        List<MenuCategory> categories = loadCategories(tenantId);

        // 2. Load modifier groups and options
        Map<UUID, ModifierGroup> modifierGroups = loadModifierGroups(tenantId, branchId);
        Map<UUID, List<ModifierOption>> modifierOptions = loadModifierOptions(tenantId);

        // 3. Load catalog items with modifiers
        List<MenuItem> items = loadCatalogItems(tenantId, branchId, categoryFilter, modifierGroups, modifierOptions);

        // 4. Load pickup locations
        PublicMenu.PickupLocation pickupLocation = loadPickupLocation(tenantId, branchId, categoryFilter);
        List<PublicMenu.PickupLocation> categoryPickups = loadCategoryPickups(tenantId);

        // 5. Load branch logistics if branch is specified
        List<PublicMenu.BranchLogistics> branchLogistics = branchId != null
            ? loadBranchLogistics(tenantId, branchId)
            : List.of();

        // 6. Build category tree with items attached
        List<MenuCategory> categoryTree = buildCategoryTree(categories, items);

        // 7. Build flat item list for backward compatibility
        List<MenuItem> flatItems = items;

        return new PublicMenu(
            slug,
            "", // title will be set by controller
            "", // description will be set by controller
            "", // accentColor will be set by controller
            null, // logoMediaId will be set by controller
            null, // logoUrl will be set by controller
            categoryTree,
            flatItems,
            pickupLocation,
            categoryPickups,
            branchLogistics,
            null // agentName will be set by controller
        );
    }

    private List<MenuCategory> loadCategories(String tenantId) {
        return jdbc.query("""
            SELECT category_id, name, description, display_order, image_media_id, is_active, parent_category_id
            FROM tenant_delivery_menu_categories
            WHERE tenant_id = ? AND is_active = TRUE
            ORDER BY display_order, name
            """,
            (rs, row) -> new MenuCategory(
                rs.getObject("category_id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getInt("display_order"),
                rs.getObject("image_media_id", UUID.class),
                rs.getBoolean("is_active"),
                rs.getObject("parent_category_id", UUID.class),
                List.of(),
                List.of()
            ),
            tenantId);
    }

    private Map<UUID, ModifierGroup> loadModifierGroups(String tenantId, UUID branchId) {
        String sql = """
            SELECT group_id, name, description, min_selections, max_selections, is_required, display_order, applies_to_branch
            FROM tenant_delivery_modifier_groups
            WHERE tenant_id = ? AND (applies_to_branch IS NULL OR applies_to_branch = ?)
            ORDER BY display_order, name
            """;
        return jdbc.query(sql,
            (rs, row) -> new ModifierGroup(
                rs.getObject("group_id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getInt("min_selections"),
                rs.getInt("max_selections"),
                rs.getBoolean("is_required"),
                rs.getInt("display_order"),
                rs.getObject("applies_to_branch", UUID.class),
                List.of()
            ),
            tenantId, branchId).stream()
            .collect(Collectors.toMap(ModifierGroup::groupId, g -> g));
    }

    private Map<UUID, List<ModifierOption>> loadModifierOptions(String tenantId) {
        return jdbc.query("""
            SELECT option_id, group_id, name, description, price_adjustment, is_default, is_active, display_order, image_media_id
            FROM tenant_delivery_modifier_options
            WHERE tenant_id = ? AND is_active = TRUE
            ORDER BY group_id, display_order, name
            """,
            (rs, row) -> new ModifierOption(
                rs.getObject("option_id", UUID.class),
                rs.getObject("group_id", UUID.class),
                rs.getString("name"),
                rs.getString("description"),
                rs.getBigDecimal("price_adjustment"),
                rs.getBoolean("is_default"),
                rs.getBoolean("is_active"),
                rs.getInt("display_order"),
                rs.getObject("image_media_id", UUID.class),
                null // imageUrl will be set by controller
            ),
            tenantId).stream()
            .collect(Collectors.groupingBy(ModifierOption::groupId));
    }

    private List<MenuItem> loadCatalogItems(String tenantId, UUID branchId, String categoryFilter,
                                             Map<UUID, ModifierGroup> modifierGroups,
                                             Map<UUID, List<ModifierOption>> modifierOptions) {
        StringBuilder sql = new StringBuilder("""
            SELECT ci.item_id, ci.name, ci.description, ci.category, ci.subcategory, ci.price,
                   ci.available, ci.image_media_id, ci.display_order, ci.has_modifiers,
                   ci.target_platforms, ci.exclusive_to_branch, ci.branch_id, ci.category_id
            FROM tenant_delivery_catalog_items ci
            WHERE ci.tenant_id = ? AND ci.available = TRUE
            """);

        List<Object> params = new ArrayList<>();
        params.add(tenantId);

        if (branchId != null) {
            sql.append(" AND (ci.branch_id IS NULL OR ci.branch_id = ?)");
            params.add(branchId);
        } else {
            sql.append(" AND ci.branch_id IS NULL");
        }

        if (categoryFilter != null) {
            sql.append(" AND ci.category = ?");
            params.add(categoryFilter);
        }

        sql.append(" ORDER BY ci.category, ci.display_order, ci.name");

        return jdbc.query(sql.toString(),
            (rs, row) -> {
                UUID itemId = rs.getObject("item_id", UUID.class);
                UUID categoryId = rs.getObject("category_id", UUID.class);

                // Load modifier groups for this item
                List<ModifierGroup> itemModifierGroups = loadItemModifierGroups(tenantId, itemId, modifierGroups, modifierOptions);

                return new MenuItem(
                    itemId,
                    categoryId,
                    rs.getString("name"),
                    rs.getString("description"),
                    rs.getString("subcategory"),
                    rs.getBigDecimal("price"),
                    rs.getBoolean("available"),
                    rs.getObject("image_media_id", UUID.class),
                    null, // imageUrl set by controller
                    rs.getInt("display_order"),
                    rs.getBoolean("has_modifiers"),
                    itemModifierGroups,
                    parseTargetPlatforms(rs.getString("target_platforms")),
                    rs.getBoolean("exclusive_to_branch"),
                    rs.getObject("branch_id", UUID.class)
                );
            },
            params.toArray());
    }

    private List<ModifierGroup> loadItemModifierGroups(String tenantId, UUID itemId,
                                                        Map<UUID, ModifierGroup> allGroups,
                                                        Map<UUID, List<ModifierOption>> allOptions) {
        return jdbc.query("""
            SELECT img.group_id, img.is_required, img.display_order
            FROM tenant_delivery_item_modifier_groups img
            WHERE img.tenant_id = ? AND img.item_id = ?
            ORDER BY img.display_order
            """,
            (rs, row) -> {
                UUID groupId = rs.getObject("group_id", UUID.class);
                ModifierGroup baseGroup = allGroups.get(groupId);
                if (baseGroup == null) return null;

                List<ModifierOption> options = allOptions.getOrDefault(groupId, List.of());
                return new ModifierGroup(
                    baseGroup.groupId(),
                    baseGroup.name(),
                    baseGroup.description(),
                    baseGroup.minSelections(),
                    baseGroup.maxSelections(),
                    rs.getBoolean("is_required"), // Override from item mapping
                    rs.getInt("display_order"),   // Override from item mapping
                    baseGroup.appliesToBranchId(),
                    options
                );
            },
            tenantId, itemId).stream()
            .filter(Objects::nonNull)
            .toList();
    }

    private List<String> parseTargetPlatforms(String json) {
        if (json == null || json.isBlank()) {
            return List.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");
        }
        try {
            // Simple JSON array parsing - in production use Jackson
            String cleaned = json.replace("[", "").replace("]", "").replace("\"", "");
            return Arrays.stream(cleaned.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        } catch (Exception e) {
            return List.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA");
        }
    }

    private PublicMenu.PickupLocation loadPickupLocation(String tenantId, UUID branchId, String categoryFilter) {
        if (branchId != null) {
            // Branch-specific pickup
            return jdbc.query("""
                SELECT pickup_address, pickup_neighborhood, pickup_city, pickup_state, pickup_cep, pickup_notes
                FROM tenant_delivery_branches
                WHERE tenant_id = ? AND branch_id = ?
                """,
                (rs, row) -> new PublicMenu.PickupLocation(
                    rs.getString("pickup_address"),
                    rs.getString("pickup_neighborhood"),
                    rs.getString("pickup_city"),
                    rs.getString("pickup_state"),
                    rs.getString("pickup_cep"),
                    rs.getString("pickup_notes")
                ),
                tenantId, branchId).stream().findFirst().orElse(null);
        } else if (categoryFilter != null) {
            // Category-specific pickup
            return jdbc.query("""
                SELECT pickup_address, pickup_neighborhood, pickup_city, pickup_state, pickup_cep, pickup_notes
                FROM tenant_delivery_category_configs
                WHERE tenant_id = ? AND category = ? AND is_active = TRUE
                """,
                (rs, row) -> new PublicMenu.PickupLocation(
                    rs.getString("pickup_address"),
                    rs.getString("pickup_neighborhood"),
                    rs.getString("pickup_city"),
                    rs.getString("pickup_state"),
                    rs.getString("pickup_cep"),
                    rs.getString("pickup_notes")
                ),
                tenantId, categoryFilter).stream().findFirst().orElse(null);
        }
        return null;
    }

    private List<PublicMenu.PickupLocation> loadCategoryPickups(String tenantId) {
        return jdbc.query("""
            SELECT category, pickup_address, pickup_neighborhood, pickup_city, pickup_state, pickup_cep, pickup_notes
            FROM tenant_delivery_category_configs
            WHERE tenant_id = ? AND is_active = TRUE AND (pickup_address != '' OR pickup_city != '')
            """,
            (rs, row) -> new PublicMenu.PickupLocation(
                rs.getString("pickup_address"),
                rs.getString("pickup_neighborhood"),
                rs.getString("pickup_city"),
                rs.getString("pickup_state"),
                rs.getString("pickup_cep"),
                rs.getString("pickup_notes")
            ),
            tenantId);
    }

    private List<PublicMenu.BranchLogistics> loadBranchLogistics(String tenantId, UUID branchId) {
        List<PublicMenu.BranchLogistics> logistics = new ArrayList<>();
        for (String platform : List.of("IFOOD", "UBER_EATS", "99FOOD", "RAPPI", "KEETA")) {
            // Use same fallback logic as BranchLogisticsService.getEffectiveLogisticsMode
            String effectiveMode = getEffectiveLogisticsModeFromDb(tenantId, branchId, platform);

            String explicitMode = jdbc.queryForObject(
                "SELECT logistics_mode FROM tenant_delivery_branch_merchants WHERE tenant_id = ? AND branch_id = ? AND platform = ?",
                String.class, tenantId, branchId, platform);

            Boolean hasMerchant = jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM tenant_delivery_branch_merchants WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE AND merchant_id IS NOT NULL AND merchant_id <> '')",
                Boolean.class, tenantId, branchId, platform);

            logistics.add(new PublicMenu.BranchLogistics(
                platform,
                effectiveMode,
                explicitMode,
                Boolean.TRUE.equals(hasMerchant),
                "plataforma".equals(effectiveMode)
            ));
        }
        return logistics;
    }

    /**
     * Replicates BranchLogisticsService.getEffectiveLogisticsMode logic for menu compilation.
     * Fallback chain:
     * 1. Branch explicit config (tenant_delivery_branch_merchants.logistics_mode)
     * 2. Tenant default config (tenant_delivery_integrations.logistics_mode)
     * 3. Default: "propria"
     */
    private String getEffectiveLogisticsModeFromDb(String tenantId, UUID branchId, String platform) {
        String normalizedPlatform = platform.trim().toUpperCase(Locale.ROOT);

        // 1. Check branch explicit config
        String branchLogisticsMode = jdbc.queryForObject(
                """
                SELECT logistics_mode FROM tenant_delivery_branch_merchants
                WHERE tenant_id = ? AND branch_id = ? AND platform = ? AND is_active = TRUE
                """,
                String.class,
                tenantId, branchId, normalizedPlatform);

        if (branchLogisticsMode != null && !branchLogisticsMode.isBlank()) {
            return branchLogisticsMode.toLowerCase(Locale.ROOT);
        }

        // 2. Fallback to tenant default config
        String tenantLogisticsMode = jdbc.queryForObject(
                """
                SELECT logistics_mode FROM tenant_delivery_integrations
                WHERE tenant_id = ? AND platform = ?
                """,
                String.class,
                tenantId, normalizedPlatform);

        if (tenantLogisticsMode != null && !tenantLogisticsMode.isBlank()) {
            return tenantLogisticsMode.toLowerCase(Locale.ROOT);
        }

        // 3. Default
        return "propria";
    }

    private List<MenuCategory> buildCategoryTree(List<MenuCategory> categories, List<MenuItem> items) {
        Map<UUID, MenuCategory> categoryMap = new HashMap<>();
        for (MenuCategory cat : categories) {
            categoryMap.put(cat.categoryId(), cat);
        }

        // Attach items to categories
        Map<UUID, List<MenuItem>> itemsByCategory = items.stream()
            .filter(item -> item.categoryId() != null)
            .collect(Collectors.groupingBy(MenuItem::categoryId));

        // Build subcategories
        Map<UUID, List<MenuCategory>> subcategoriesByParent = categories.stream()
            .filter(cat -> cat.parentCategoryId() != null)
            .collect(Collectors.groupingBy(MenuCategory::parentCategoryId));

        // Build final tree (immutable records, so we rebuild)
        List<MenuCategory> roots = new ArrayList<>();
        for (MenuCategory cat : categories) {
            if (cat.parentCategoryId() == null) {
                roots.add(buildCategoryRecursive(cat, categoryMap, subcategoriesByParent, itemsByCategory));
            }
        }
        return roots;
    }

    private MenuCategory buildCategoryRecursive(MenuCategory cat, Map<UUID, MenuCategory> categoryMap,
                                                 Map<UUID, List<MenuCategory>> subcategoriesByParent,
                                                 Map<UUID, List<MenuItem>> itemsByCategory) {
        List<MenuCategory> subcategories = subcategoriesByParent.getOrDefault(cat.categoryId(), List.of())
            .stream()
            .map(sub -> buildCategoryRecursive(sub, categoryMap, subcategoriesByParent, itemsByCategory))
            .toList();

        List<MenuItem> categoryItems = itemsByCategory.getOrDefault(cat.categoryId(), List.of());

        return new MenuCategory(
            cat.categoryId(),
            cat.name(),
            cat.description(),
            cat.displayOrder(),
            cat.imageMediaId(),
            cat.isActive(),
            cat.parentCategoryId(),
            subcategories,
            categoryItems
        );
    }
}
