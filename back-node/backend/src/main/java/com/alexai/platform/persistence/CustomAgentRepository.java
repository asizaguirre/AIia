package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface CustomAgentRepository extends JpaRepository<CustomAgentEntity, String> {
    List<CustomAgentEntity> findByOwnerEmailIgnoreCaseOrderByCreatedAtDesc(String ownerEmail);
    Optional<CustomAgentEntity> findByNameIgnoreCaseAndOwnerEmailIgnoreCase(String name, String ownerEmail);
    java.util.List<CustomAgentEntity> findAllByOrderByCreatedAtDesc();
}
