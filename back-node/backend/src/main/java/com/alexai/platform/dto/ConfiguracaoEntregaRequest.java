package com.alexai.platform.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record ConfiguracaoEntregaRequest(
        Boolean ativo,
        @NotNull @DecimalMin(value = "0.01") @Digits(integer = 3, fraction = 2) BigDecimal raioMaximoKm,
        @NotNull @DecimalMin(value = "0.00") @Digits(integer = 8, fraction = 2) BigDecimal taxaBase,
        @DecimalMin(value = "0.00") @Digits(integer = 8, fraction = 2) BigDecimal valorPedidoMinimoFreteGratis
) {
}
