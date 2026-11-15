package com.alexai.platform.model.menu;

import java.util.List;
import java.util.UUID;

/**
 * Modifier group for menu items (e.g., "Size", "Toppings", "Crust").
 */
public record ModifierGroup(
        UUID groupId,
        String name,
        String description,
        int minSelections,
        int maxSelections,
        boolean isRequired,
        int displayOrder,
        UUID appliesToBranchId,
        List<ModifierOption> options
) {}