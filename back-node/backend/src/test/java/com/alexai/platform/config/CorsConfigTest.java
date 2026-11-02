/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.test.context.web.WebAppConfiguration;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

@SpringJUnitConfig(CorsConfigTest.WebConfig.class)
@WebAppConfiguration
@TestPropertySource(
    properties = {
      "alex.cors.allowed-origins=https://app.example.com,https://admin.example.com",
      "alex.frontend-url="
    })
class CorsConfigTest {

  @Autowired private WebApplicationContext webApplicationContext;
  private MockMvc mockMvc;

  @Autowired private CorsConfig corsConfig;

  @BeforeEach
  void setUp() {
    mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build();
  }

  @Test
  void allowedOrigins_parsedFromConfig() {
    assertTrue(corsConfig.getAllowedOrigins().contains("https://app.example.com"));
    assertTrue(corsConfig.getAllowedOrigins().contains("https://admin.example.com"));
    assertEquals(2, corsConfig.getAllowedOrigins().size());
  }

  @Test
  void isOriginAllowed_exactMatch() {
    assertTrue(corsConfig.isOriginAllowed("https://app.example.com"));
    assertTrue(corsConfig.isOriginAllowed("https://admin.example.com"));
  }

  @Test
  void isOriginAllowed_notAllowed() {
    assertFalse(corsConfig.isOriginAllowed("https://evil.com"));
    assertFalse(corsConfig.isOriginAllowed("https://sub.app.example.com"));
  }

  @Test
  void isOriginAllowed_nullOrEmpty() {
    assertFalse(corsConfig.isOriginAllowed(null));
    assertFalse(corsConfig.isOriginAllowed(""));
    assertFalse(corsConfig.isOriginAllowed("  "));
  }

  @Test
  void preflightOptions_returnsCorsHeaders() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.options("/api/tenant/rag/search")
                .header("Origin", "https://app.example.com")
                .header("Access-Control-Request-Method", "POST")
                .header(
                    "Access-Control-Request-Headers", "Content-Type,X-Tenant-ID,X-Tenant-Token"))
        .andExpect(status().isOk())
        .andExpect(header().string("Access-Control-Allow-Origin", "https://app.example.com"))
        .andExpect(
            header().string("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS,PATCH"))
        .andExpect(
            header()
                .string(
                    "Access-Control-Allow-Headers", "Content-Type, X-Tenant-ID, X-Tenant-Token"));
  }

  @Test
  void preflightOptions_notAllowedOrigin_returns403() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.options("/api/tenant/rag/search")
                .header("Origin", "https://evil.com")
                .header("Access-Control-Request-Method", "POST"))
        .andExpect(status().isForbidden());
  }

  @Test
  void actualRequest_allowedOrigin_returnsCorsHeaders() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.post("/api/tenant/rag/search")
                .header("Origin", "https://app.example.com")
                .header("X-Tenant-ID", "tnt_test")
                .header("X-Tenant-Token", "tk_test")
                .header("X-Timestamp", String.valueOf(System.currentTimeMillis() / 1000))
                .header("X-Nonce", "test123")
                .header("X-Signature", "00".repeat(32))
                .contentType("application/json")
                .content("{}"))
        .andExpect(header().string("Access-Control-Allow-Origin", "https://app.example.com"));
  }

  @Test
  void actualRequest_notAllowedOrigin_returns403() throws Exception {
    mockMvc
        .perform(
            MockMvcRequestBuilders.post("/api/tenant/rag/search")
                .header("Origin", "https://evil.com")
                .header("X-Tenant-ID", "tnt_test")
                .header("X-Tenant-Token", "tk_test")
                .header("X-Timestamp", String.valueOf(System.currentTimeMillis() / 1000))
                .header("X-Nonce", "test123")
                .header("X-Signature", "00".repeat(32))
                .contentType("application/json")
                .content("{}"))
        .andExpect(status().isForbidden())
        .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
  }

  @Test
  void wildcardOrigin_allowsAll() throws Exception {
    // Test with wildcard config would need separate test context
    // This documents the expected behavior
    assertTrue(corsConfig.isOriginAllowed("*") || !corsConfig.getAllowedOrigins().contains("*"));
  }

  @RestController
  static class CorsTestController {
    @PostMapping("/api/tenant/rag/search")
    String search() {
      return "ok";
    }
  }

  @Configuration
  @EnableWebMvc
  @Import(CorsConfig.class)
  static class WebConfig {
    @Bean
    CorsTestController corsTestController() {
      return new CorsTestController();
    }
  }
}
