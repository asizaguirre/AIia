package com.alexai.platform.security;

import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.UserAccessService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;

@Component
public class ApiAuthenticationFilter extends OncePerRequestFilter {

    public static final String USER_ATTRIBUTE = "authenticatedUser";

    private final JwtService jwtService;
    private final UserAccessService users;
    private final ObjectMapper objectMapper;

    public ApiAuthenticationFilter(JwtService jwtService, UserAccessService users,
                                   ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.users = users;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!request.getRequestURI().startsWith("/api/") || "OPTIONS".equals(request.getMethod())) {
            return true;
        }

        String path = request.getRequestURI();
        String method = request.getMethod();
        if (("GET".equals(method) && List.of("/api/health", "/api/auth/config").contains(path))
                || ("POST".equals(method)
                    && List.of("/api/access/verify", "/api/admin/login", "/api/admin/dev-login").contains(path))) {
            return true;
        }

        if ("GET".equals(method)) {
            if (path.startsWith("/api/pages/public/") || path.matches("/api/pages/media/[^/]+")) {
                return true;
            }
            if (path.startsWith("/api/pages/")) {
                String slug = path.substring("/api/pages/".length());
                return !slug.isBlank() && !slug.contains("/")
                        && !List.of("data", "media", "public").contains(slug);
            }
        }

        return "POST".equals(method) && path.matches("/api/pages/[^/]+/chat");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        AuthenticatedUser user = jwtService.authenticate(request.getHeader("Authorization"));
        if (user == null || (!user.admin() && !users.isAllowed(user.email()))) {
            unauthorized(response);
            return;
        }

        if (requiresAdmin(request.getRequestURI()) && !user.admin()) {
            forbidden(response);
            return;
        }
        if (!identityParametersMatch(request, user)) {
            forbidden(response);
            return;
        }

        HttpServletRequest requestToContinue = request;
        if (bodyIdentityIsRequired(request)) {
            byte[] body = request.getInputStream().readAllBytes();
            JsonNode json;
            try {
                json = objectMapper.readTree(body);
            } catch (IOException exception) {
                response.sendError(HttpServletResponse.SC_BAD_REQUEST, "Corpo JSON inválido.");
                return;
            }
            JsonNode emailNode = json == null ? null : json.get("email");
            if (emailNode == null || !emailNode.isTextual()
                    || !user.email().equalsIgnoreCase(emailNode.asText().trim())) {
                forbidden(response);
                return;
            }
            requestToContinue = new ReplayableRequest(request, body);
        }

        requestToContinue.setAttribute(USER_ATTRIBUTE, user);
        chain.doFilter(requestToContinue, response);
    }

    private boolean identityParametersMatch(HttpServletRequest request, AuthenticatedUser user) {
        for (String parameter : List.of("email", "adminEmail")) {
            String value = request.getParameter(parameter);
            if (value != null && !user.email().equalsIgnoreCase(value.trim())) return false;
        }
        return true;
    }

    private boolean bodyIdentityIsRequired(HttpServletRequest request) {
        String path = request.getRequestURI();
        String method = request.getMethod();
        return path.equals("/api/chat")
                || (path.equals("/api/agents/custom") && "POST".equals(method))
                || (path.matches("/api/agents/custom/[^/]+")
                    && ("PUT".equals(method) || "DELETE".equals(method)))
                || path.equals("/api/admin/verify")
                || path.equals("/api/admin/shutdown")
                || path.equals("/api/agent/pages/chat");
    }

    private boolean requiresAdmin(String path) {
        return path.startsWith("/api/admin/")
                || path.equals("/api/clientes")
                || path.equals("/api/db")
                || path.equals("/api/pipeline/run")
                || path.equals("/api/action/deploy-ingest")
                || path.equals("/api/agent/pages/rebuild");
    }

    private void unauthorized(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"message\":\"Sessão inválida ou expirada.\"}");
    }

    private void forbidden(HttpServletResponse response) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"message\":\"A identidade autenticada não tem permissão para esta operação.\"}");
    }

    private static final class ReplayableRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        private ReplayableRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public boolean isFinished() {
                    return input.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener readListener) {
                    throw new UnsupportedOperationException("Non-blocking reads are not supported.");
                }

                @Override
                public int read() {
                    return input.read();
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }
    }
}
