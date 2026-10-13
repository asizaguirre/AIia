package com.alexai.platform.dto;

import com.alexai.platform.persistence.ConfiguracaoEntregaLojaEntity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record ConfiguracaoEntregaResponse(
        UUID restauranteId,
        boolean ativo,
        BigDecimal raioMaximoKm,
        BigDecimal taxaBase,
        BigDecimal valorPedidoMinimoFreteGratis,
        Instant criadoEm,
        Instant atualizadoEm
) {
    public static ConfiguracaoEntregaResponse from(ConfiguracaoEntregaLojaEntity entity) {
        return new ConfiguracaoEntregaResponse(
                entity.getRestauranteId(), entity.isAtivo(), entity.getRaioMaximoKm(),
                entity.getTaxaBase(), entity.getValorPedidoMinimoFreteGratis(),
                entity.getCriadoEm(), entity.getAtualizadoEm());
    }
}
