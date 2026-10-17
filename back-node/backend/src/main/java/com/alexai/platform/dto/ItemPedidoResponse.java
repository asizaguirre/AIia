package com.alexai.platform.dto;

import com.alexai.platform.persistence.ItemPedidoEntity;

import java.math.BigDecimal;
import java.util.UUID;

public record ItemPedidoResponse(
        UUID id,
        String nome,
        int quantidade,
        BigDecimal precoUnitario
) {
    public static ItemPedidoResponse from(ItemPedidoEntity entity) {
        return new ItemPedidoResponse(entity.getId(), entity.getNome(), entity.getQuantidade(), entity.getPrecoUnitario());
    }
}
