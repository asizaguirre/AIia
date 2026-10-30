package com.alexai.platform.service;

public class DeliveryPlatformApiException extends RuntimeException {
    private final int statusCode;

    public DeliveryPlatformApiException(int statusCode, String message) {
        super(message);
        this.statusCode = statusCode;
    }

    public int statusCode() {
        return statusCode;
    }

    public boolean retryable() {
        return statusCode == 0 || statusCode == 429 || statusCode >= 500;
    }

    public boolean authenticationFailure() {
        return statusCode == 401 || statusCode == 403;
    }
}
