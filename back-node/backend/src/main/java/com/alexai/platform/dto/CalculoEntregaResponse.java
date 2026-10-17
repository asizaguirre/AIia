package com.alexai.platform.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record CalculoEntregaResponse(
        UUID restauranteId,
        BigDecimal distanciaKm,
        BigDecimal valorPedido,
        BigDecimal taxaEntrega,
        boolean freteGratis
) {
}
