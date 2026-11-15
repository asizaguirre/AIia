package com.alexai.platform.model.menu;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * Individual modifier option with price adjustment.
 */
public record ModifierOption(
        UUID optionId,
        UUID groupId,
        String name,
        String description,
        BigDecimal priceAdjustment,
        boolean isDefault,
        boolean isActive,
        int displayOrder,
        UUID imageMediaId,
        String imageUrl
) {}