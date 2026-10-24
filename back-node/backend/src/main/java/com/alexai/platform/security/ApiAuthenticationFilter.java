package com.alexai.platform.security;

import com.alexai.platform.service.JwtService;
import com.alexai.platform.service.TenantProvisioningService;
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
import java.security.MessageDigest;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.util.List;

@Component
public class ApiAuthenticationFilter extends OncePerRequestFilter {

    public static final String USER_ATTRIBUTE = "authenticatedUser";
    public static final String TENANT_ATTRIBUTE = "authenticatedTenant";

    private final JwtService jwtService;
    private final UserAccessService users;
    private final TenantProvisioningService tenants;
    private final ObjectMapper objectMapper;

    public ApiAuthenticationFilter(JwtService jwtService, UserAccessService users,
                                   TenantProvisioningService tenants,
                                   ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.users = users;
        this.tenants = tenants;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!request.getRequestURI().startsWith("/api/") || "OPTIONS".equals(request.getMethod())) {
            return true;
        }

        String path = request.getRequestURI();
        String method = request.getMethod();
        if (("GET".equals(method) && (path.matches("/api/public/delivery-menu/[a-z0-9-]+")
                || path.matches("/api/public/delivery-menu/media/[0-9a-fA-F-]{36}")
                || path.matches("/api/public/delivery-menu/[a-z0-9-]+/delivery-options")))
                || ("POST".equals(method)
                && path.matches("/api/public/delivery-menu/[a-z0-9-]+/(?:orders|agent-chat)"))) {
            return true;
        }
        if ("GET".equals(method) && path.matches("/api/tenant/delivery/checklist/[^/]+")) {
            return true;
        }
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
        if (request.getRequestURI().startsWith("/api/tenant/")) {
            authenticateTenantRequest(request, response, chain);
            return;
        }

        AuthenticatedUser user = jwtService.authenticate(request.getHeader("Authorization"));
        if (user == null || (!user.admin() && !users.isAllowed(user.email())
                && !isBusinessSelfService(request))) {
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

    private boolean isBusinessSelfService(HttpServletRequest request) {
        String path = request.getRequestURI();
        String method = request.getMethod();
        return ("POST".equals(method) && List.of(
                "/api/business/register", "/api/business/back-conf").contains(path))
                || ("GET".equals(method) && "/api/business/my".equals(path));
    }

    private void authenticateTenantRequest(HttpServletRequest request, HttpServletResponse response,
                                           FilterChain chain) throws IOException, ServletException {
        String tenantId = request.getHeader("X-Tenant-ID");
        String token = request.getHeader("X-Tenant-Token");
        String timestampValue = request.getHeader("X-Timestamp");
        String nonce = request.getHeader("X-Nonce");
        String suppliedSignature = request.getHeader("X-Signature");

        if (blank(tenantId) || blank(token) || blank(timestampValue) || blank(nonce)
                || blank(suppliedSignature) || nonce.length() > 128
                || !nonce.matches("[A-Za-z0-9_-]+")) {
            unauthorized(response);
            return;
        }

        long timestamp;
        try {
            timestamp = Long.parseLong(timestampValue);
        } catch (NumberFormatException e) {
            unauthorized(response);
            return;
        }
        long now = System.currentTimeMillis() / 1000;
        if (timestamp < now - 300 || timestamp > now + 300) {
            unauthorized(response);
            return;
        }

        TenantProvisioningService.TenantAuthentication tenant = tenants.authenticateTenant(tenantId, token);
        if (tenant == null) {
            unauthorized(response);
            return;
        }

        if (request.getContentLengthLong() > 1_048_576L) {
            response.sendError(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, "Corpo da requisição excede 1 MiB.");
            return;
        }
        byte[] body = request.getInputStream().readNBytes(1_048_577);
        if (body.length > 1_048_576) {
            response.sendError(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, "Corpo da requisição excede 1 MiB.");
            return;
        }
        String bodyText = body.length == 0 ? "{}" : new String(body, StandardCharsets.UTF_8);
        String message = tenantId + ":" + timestampValue + ":" + nonce + ":" + bodyText;
        byte[] expected;
        byte[] supplied;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(tenant.hmacSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            expected = mac.doFinal(message.getBytes(StandardCharsets.UTF_8));
            supplied = java.util.HexFormat.of().parseHex(suppliedSignature);
        } catch (Exception e) {
            unauthorized(response);
            return;
        }
        if (supplied.length != expected.length || !MessageDigest.isEqual(expected, supplied)) {
            unauthorized(response);
            return;
        }
        if (!tenants.consumeNonce(tenantId, nonce)) {
            unauthorized(response);
            return;
        }

        HttpServletRequest wrapped = body.length == 0 ? request : new ReplayableRequest(request, body);
        wrapped.setAttribute(TENANT_ATTRIBUTE, tenant);
        chain.doFilter(wrapped, response);
    }

    private boolean blank(String value) {
        return value == null || value.isBlank();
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
