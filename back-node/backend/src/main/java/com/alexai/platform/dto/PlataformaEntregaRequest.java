package com.alexai.platform.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record PlataformaEntregaRequest(
        String nome,
        String tipo,
        Boolean ativo,
        BigDecimal comissaoPercentual,
        BigDecimal taxaFixa,
        String observacoes,
        UUID restauranteId
) {}
