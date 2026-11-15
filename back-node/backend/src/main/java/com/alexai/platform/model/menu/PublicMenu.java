package com.alexai.platform.model.menu;

import java.util.List;
import java.util.UUID;

/**
 * Complete public menu response for delivery platforms.
 */
public record PublicMenu(
        String slug,
        String title,
        String description,
        String accentColor,
        UUID logoMediaId,
        String logoUrl,
        List<MenuCategory> categories,
        List<MenuItem> items,
        PickupLocation pickupLocation,
        List<PickupLocation> categoryPickups,
        List<BranchLogistics> branchLogistics,
        String agentName
) {
    public record PickupLocation(
            String address,
            String neighborhood,
            String city,
            String state,
            String cep,
            String notes
    ) {}

    public record BranchLogistics(
            String platform,
            String effectiveMode,
            String explicitMode,
            boolean hasMerchant,
            boolean requiresPartner
    ) {}
}