package com.alexai.platform.security;

import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.UserAccessService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ApiAuthenticationFilterTest {

    private JwtService jwt;
    private UserAccessService users;
    private ApiAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        jwt = mock(JwtService.class);
        users = mock(UserAccessService.class);
        filter = new ApiAuthenticationFilter(jwt, users, new ObjectMapper());
    }

    @Test
    void rejectsRequestsWithoutValidJwt() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/agents/custom");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> {
            throw new AssertionError("Unauthenticated request reached the handler.");
        });

        assertEquals(401, response.getStatus());
    }

    @Test
    void rejectsEmailSpoofingInRequestBody() throws Exception {
        when(jwt.authenticate("Bearer valid"))
                .thenReturn(new AuthenticatedUser("user@example.com", false));
        when(users.isAllowed("user@example.com")).thenReturn(true);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/chat");
        request.addHeader("Authorization", "Bearer valid");
        request.setContentType("application/json");
        request.setContent("{\"email\":\"other@example.com\",\"message\":\"hello\"}"
                .getBytes(StandardCharsets.UTF_8));
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (req, res) -> {
            throw new AssertionError("Spoofed identity reached the handler.");
        });

        assertEquals(403, response.getStatus());
    }

    @Test
    void acceptsOnlyMatchingIdentityAndReplaysTheJsonBody() throws Exception {
        when(jwt.authenticate("Bearer valid"))
                .thenReturn(new AuthenticatedUser("user@example.com", false));
        when(users.isAllowed("user@example.com")).thenReturn(true);
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/chat");
        request.addHeader("Authorization", "Bearer valid");
        request.setContentType("application/json");
        request.setContent("{\"email\":\"user@example.com\",\"message\":\"hello\"}"
                .getBytes(StandardCharsets.UTF_8));
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicReference<String> body = new AtomicReference<>();

        filter.doFilter(request, response, (req, res) -> {
            HttpServletRequest authenticated = (HttpServletRequest) req;
            assertEquals(new AuthenticatedUser("user@example.com", false),
                    authenticated.getAttribute(ApiAuthenticationFilter.USER_ATTRIBUTE));
            body.set(new String(authenticated.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
        });

        assertEquals(200, response.getStatus());
        assertTrue(body.get().contains("\"message\":\"hello\""));
        verify(users).isAllowed("user@example.com");
    }
}
