package com.alexai.platform.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record CriarPedidoRequest(
        @NotNull UUID restauranteId,
        UUID clienteId,
        @NotBlank @Size(max = 50) String plataforma,
        @Size(max = 255) String idExterno,
        @NotBlank @Size(max = 4000) String enderecoEntrega,
        @NotNull @DecimalMin(value = "0.00") @Digits(integer = 5, fraction = 2) BigDecimal distanciaKm,
        @NotEmpty @Valid List<ItemPedidoRequest> itens
) {
}
