package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PedidoRepository extends JpaRepository<PedidoEntity, UUID> {
    Optional<PedidoEntity> findByIdempotenciaKey(String idempotenciaKey);
    List<PedidoEntity> findAllByOwnerEmailIgnoreCaseOrderByCriadoEmDesc(String ownerEmail);
    Optional<PedidoEntity> findByIdAndOwnerEmailIgnoreCase(UUID id, String ownerEmail);
}
