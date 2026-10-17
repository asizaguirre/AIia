package com.alexai.platform.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface PageRepository extends JpaRepository<PageEntity, String> {
    Optional<PageEntity> findBySlugIgnoreCaseAndDeletedAtIsNull(String slug);
    List<PageEntity> findByDeletedAtIsNullOrderByCreatedAtDesc();
    List<PageEntity> findByOwnerEmailIgnoreCaseAndDeletedAtIsNullOrderByCreatedAtDesc(String ownerEmail);
    boolean existsBySlugIgnoreCaseAndDeletedAtIsNull(String slug);
}
