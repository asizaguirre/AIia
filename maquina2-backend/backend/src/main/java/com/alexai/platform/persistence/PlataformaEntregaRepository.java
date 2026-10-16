package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PlataformaEntregaRepository extends JpaRepository<PlataformaEntregaEntity, UUID> {

    List<PlataformaEntregaEntity> findAllByRestauranteIdAndOwnerEmailIgnoreCase(UUID restauranteId, String ownerEmail);

    Optional<PlataformaEntregaEntity> findByRestauranteIdAndTipoAndOwnerEmailIgnoreCase(UUID restauranteId, String tipo, String ownerEmail);

    Optional<PlataformaEntregaEntity> findByIdAndOwnerEmailIgnoreCase(UUID id, String ownerEmail);
}
