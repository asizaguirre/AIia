package com.alexai.platform.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "access_requests")
public class AccessRequestEntity {
    @Id
    private String id;
    @Column(nullable = false, unique = true, columnDefinition = "citext")
    private String email;
    @Column(nullable = false)
    private String name = "";
    @Column(nullable = false)
    private String status = "PENDING";
    @Column(name = "created_at", nullable = false)
    private Long createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getCreatedAt() { return createdAt; }
    public void setCreatedAt(Long createdAt) { this.createdAt = createdAt; }
}
