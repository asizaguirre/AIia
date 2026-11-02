/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Administrators are explicitly configured through ADMIN_EMAILS. */
@Service
public class AdminAuthService {

  private final List<String> admins;

  public AdminAuthService(@Value("${alex.admin-emails}") String adminEmails) {
    this.admins =
        Arrays.stream(adminEmails.split(","))
            .map(email -> email == null ? "" : email.trim())
            .map(email -> email.toLowerCase())
            .filter(email -> !email.isBlank())
            .toList();
    if (admins.isEmpty()) {
      throw new IllegalStateException("ADMIN_EMAILS precisa conter ao menos um administrador.");
    }
  }

  /** Lista de e-mails com privilégios de administrador. */
  public String[] getAdminEmails() {
    return admins.toArray(new String[0]);
  }

  /** Verifica se o e-mail informado possui privilégios de administrador. */
  public boolean isAdmin(String email) {
    if (email == null || email.isBlank()) return false;
    String cleanEmail = email.trim().toLowerCase();

    return admins.stream().anyMatch(admin -> admin.equalsIgnoreCase(cleanEmail));
  }
}
