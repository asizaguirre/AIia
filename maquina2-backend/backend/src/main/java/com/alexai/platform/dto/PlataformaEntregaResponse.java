package com.alexai.platform.dto;

import com.alexai.platform.persistence.PlataformaEntregaEntity;

import java.math.BigDecimal;
import java.util.UUID;

public record PlataformaEntregaResponse(
        UUID id,
        UUID restauranteId,
        String nome,
        String tipo,
        boolean ativo,
        BigDecimal comissaoPercentual,
        BigDecimal taxaFixa,
        String observacoes
) {
    public static PlataformaEntregaResponse from(PlataformaEntregaEntity e) {
        return new PlataformaEntregaResponse(
                e.getId(),
                e.getRestauranteId(),
                e.getNome(),
                e.getTipo(),
                e.isAtivo(),
                e.getComissaoPercentual(),
                e.getTaxaFixa(),
                e.getObservacoes()
        );
    }
}
