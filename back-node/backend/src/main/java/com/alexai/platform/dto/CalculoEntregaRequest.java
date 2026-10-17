package com.alexai.platform.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.UUID;

public record CalculoEntregaRequest(
        @NotNull UUID restauranteId,
        @NotNull @DecimalMin(value = "0.00") @Digits(integer = 8, fraction = 2) BigDecimal valorPedido,
        @NotNull @DecimalMin(value = "0.00") @Digits(integer = 5, fraction = 2) BigDecimal distanciaKm
) {
}
