package com.alexai.platform.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.List;
import java.util.Optional;

@Service
public class GoogleIdentityService {

    private final GoogleIdTokenVerifier verifier;

    public GoogleIdentityService(@Value("${alex.google-client-id}") String clientId) {
        if (clientId == null || clientId.isBlank()) {
            throw new IllegalStateException("GOOGLE_CLIENT_ID é obrigatório para autenticação.");
        }
        this.verifier = new GoogleIdTokenVerifier.Builder(
                new NetHttpTransport(), GsonFactory.getDefaultInstance())
                .setAudience(List.of(clientId))
                .build();
    }

    public Optional<GoogleIdentity> verify(String credential)
            throws GeneralSecurityException, IOException {
        if (credential == null || credential.isBlank()) return Optional.empty();
        GoogleIdToken token = verifier.verify(credential);
        if (token == null) return Optional.empty();

        GoogleIdToken.Payload payload = token.getPayload();
        String email = payload.getEmail();
        if (!Boolean.TRUE.equals(payload.getEmailVerified()) || email == null || email.isBlank()) {
            return Optional.empty();
        }

        return Optional.of(new GoogleIdentity(
                email.trim().toLowerCase(),
                stringClaim(payload, "name"),
                stringClaim(payload, "picture")));
    }

    private String stringClaim(GoogleIdToken.Payload payload, String key) {
        Object value = payload.get(key);
        return value == null ? "" : value.toString();
    }

    public record GoogleIdentity(String email, String name, String picture) {
    }
}
