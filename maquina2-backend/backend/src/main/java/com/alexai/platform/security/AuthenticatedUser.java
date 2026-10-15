package com.alexai.platform.security;

public record AuthenticatedUser(String email, boolean admin) {
}
