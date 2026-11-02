/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;

@SpringBootApplication
@EnableMethodSecurity(prePostEnabled = true)
@EnableScheduling
public class AlExPlatformApplication {

  public static void main(String[] args) {

    SpringApplication.run(AlExPlatformApplication.class, args);
  }
}
