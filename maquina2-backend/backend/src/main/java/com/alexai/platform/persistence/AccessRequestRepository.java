package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface AccessRequestRepository extends JpaRepository<AccessRequestEntity, String> {
    Optional<AccessRequestEntity> findByEmailIgnoreCase(String email);
}
