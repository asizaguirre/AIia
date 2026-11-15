package com.alexai.platform.model.menu;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

/**
 * Menu item with modifiers, pricing, and platform targeting.
 */
public record MenuItem(
        UUID itemId,
        UUID categoryId,
        String name,
        String description,
        String subcategory,
        BigDecimal price,
        boolean available,
        UUID imageMediaId,
        String imageUrl,
        int displayOrder,
        boolean hasModifiers,
        List<ModifierGroup> modifierGroups,
        List<String> targetPlatforms,
        boolean exclusiveToBranch,
        UUID branchId
) {}