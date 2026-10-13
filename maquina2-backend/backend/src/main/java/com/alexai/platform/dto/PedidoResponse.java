package com.alexai.platform.dto;

import com.alexai.platform.persistence.PedidoEntity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PedidoResponse(
        UUID id,
        String idExterno,
        UUID restauranteId,
        UUID clienteId,
        String plataforma,
        String status,
        BigDecimal valorTotal,
        BigDecimal taxaEntrega,
        BigDecimal distanciaKm,
        String enderecoEntrega,
        String idempotenciaKey,
        Instant criadoEm,
        Instant atualizadoEm,
        List<ItemPedidoResponse> itens
) {
    public static PedidoResponse from(PedidoEntity entity) {
        return new PedidoResponse(
                entity.getId(), entity.getIdExterno(), entity.getRestauranteId(), entity.getClienteId(),
                entity.getPlataforma(), entity.getStatus(), entity.getValorTotal(), entity.getTaxaEntrega(),
                entity.getDistanciaKm(), entity.getEnderecoEntrega(), entity.getIdempotenciaKey(), entity.getCriadoEm(),
                entity.getAtualizadoEm(), entity.getItens().stream().map(ItemPedidoResponse::from).toList());
    }
}
