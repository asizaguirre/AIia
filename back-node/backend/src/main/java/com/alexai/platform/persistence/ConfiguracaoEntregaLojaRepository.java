package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface ConfiguracaoEntregaLojaRepository extends JpaRepository<ConfiguracaoEntregaLojaEntity, UUID> {
    Optional<ConfiguracaoEntregaLojaEntity> findByRestauranteId(UUID restauranteId);
    Optional<ConfiguracaoEntregaLojaEntity> findByRestauranteIdAndOwnerEmailIgnoreCase(UUID restauranteId, String ownerEmail);
}
