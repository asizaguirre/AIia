package com.alexai.platform.model.menu;

import java.util.List;
import java.util.UUID;

/**
 * Menu category with hierarchical subcategories and items.
 */
public record MenuCategory(
        UUID categoryId,
        String name,
        String description,
        int displayOrder,
        UUID imageMediaId,
        boolean isActive,
        UUID parentCategoryId,
        List<MenuCategory> subcategories,
        List<MenuItem> items
) {}