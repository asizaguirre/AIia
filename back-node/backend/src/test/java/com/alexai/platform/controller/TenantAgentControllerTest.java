/*
 * AlEx Grid - Spring Boot Backend
 * Copyright (c) 2024 AlEx AI Platform
 */
package com.alexai.platform.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.alexai.platform.service.TenantAgentConversationService;
import com.alexai.platform.service.TenantProvisioningService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

class TenantAgentControllerTest {

  @Test
  void providesTenantCatalogAndBranchToAgentConversation() {
    JdbcTemplate jdbc = mock(JdbcTemplate.class);
    TenantAgentConversationService conversations = mock(TenantAgentConversationService.class);
    TenantAgentController controller = new TenantAgentController(jdbc, conversations);
    var tenant =
        new TenantProvisioningService.TenantAuthentication(
            "tenant-demo", "demo@example.test", "secret");

    when(jdbc.queryForMap(anyString(), eq("tenant-demo"), eq("agent-1")))
        .thenReturn(
            Map.of("agent_id", "agent-1", "agent_name", "Atendente", "role", "Atende clientes"));
    when(jdbc.query(anyString(), any(RowMapper.class), eq("tenant-demo")))
        .thenReturn(
            List.of(
                "- Pizzaria Centro (DEMO) | Pizza Margherita (DEMO) | R$ 36,90 | disponível | Pizzas | Item demo"));
    when(conversations.reply(
            eq("agent-1"),
            eq("Atendente"),
            eq("Atende clientes"),
            eq("Quais pizzas temos?"),
            eq("demo@example.test"),
            eq("tenant-demo"),
            anyString(),
            eq(List.of()),
            eq("")))
        .thenReturn(new TenantAgentConversationService.AgentReply("Temos Margherita.", 0));

    var response = controller.chat("agent-1", tenant, Map.of("message", "Quais pizzas temos?"));

    assertEquals(200, response.getStatusCode().value());
    verify(conversations)
        .reply(
            eq("agent-1"),
            eq("Atendente"),
            eq("Atende clientes"),
            eq("Quais pizzas temos?"),
            eq("demo@example.test"),
            eq("tenant-demo"),
            argThat(
                context ->
                    context.contains("Pizza Margherita (DEMO)")
                        && context.contains("R$ 36,90")
                        && context.contains("Pizzaria Centro (DEMO)")),
            eq(List.of()),
            eq(""));
  }
}
