/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.service;

import com.alexai.platform.client.OllamaClient;
import org.springframework.stereotype.Service;

@Service
public class LlmRouterService {

  private final OllamaClient ollama;

  public LlmRouterService(OllamaClient ollama) {
    this.ollama = ollama;
  }

  public String generate(TaskType taskType, String prompt) {
    if (taskType == null) {
      throw new IllegalArgumentException("O tipo de tarefa do modelo é obrigatório.");
    }
    if (prompt == null || prompt.isBlank()) {
      throw new IllegalArgumentException("O prompt do modelo é obrigatório.");
    }
    return ollama.generate(prompt);
  }

  public String generateForComplexTask(String prompt) {
    return generate(TaskType.COMPLEX_TASK, prompt);
  }

  public enum TaskType {
    RAG_CONTEXT,
    COMPLEX_TASK
  }
}
