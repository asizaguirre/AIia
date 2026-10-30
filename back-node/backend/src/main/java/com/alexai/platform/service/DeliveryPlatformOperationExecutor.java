package com.alexai.platform.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.HttpClientErrorException.TooManyRequests;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.Supplier;

@Service
public class DeliveryPlatformOperationExecutor {
    private static final Logger log = LoggerFactory.getLogger(DeliveryPlatformOperationExecutor.class);
    private static final int MAX_ATTEMPTS = 3;
    private static final int FAILURE_THRESHOLD = 5;
    private static final Duration OPEN_DURATION = Duration.ofSeconds(30);
    private final ConcurrentMap<String, Circuit> circuits = new ConcurrentHashMap<>();

    public <T> T execute(String platform, String operation, Supplier<T> action) {
        Circuit circuit = circuits.computeIfAbsent(platform, ignored -> new Circuit());
        if (circuit.isOpen()) {
            log.info("delivery_operation platform={} operation={} outcome=circuit_open", platform, operation);
            throw new CircuitOpenException();
        }

        for (int attempt = 1; ; attempt++) {
            Instant started = Instant.now();
            try {
                T result = action.get();
                circuit.recordSuccess();
                log.info("delivery_operation platform={} operation={} outcome=success attempt={} duration_ms={}",
                        platform, operation, attempt, Duration.between(started, Instant.now()).toMillis());
                return result;
            } catch (RuntimeException exception) {
                boolean retryable = isRetryable(exception);
                boolean retry = retryable && attempt < MAX_ATTEMPTS;
                log.warn("delivery_operation platform={} operation={} outcome=failure attempt={} retry={} error_type={}",
                        platform, operation, attempt, retry, exception.getClass().getSimpleName());
                if (!retry) {
                    if (retryable) circuit.recordFailure(FAILURE_THRESHOLD, OPEN_DURATION);
                    throw exception;
                }
                try {
                    Thread.sleep(100L << (attempt - 1));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    circuit.recordFailure(FAILURE_THRESHOLD, OPEN_DURATION);
                    throw new IllegalStateException("A operação foi interrompida.", interrupted);
                }
            }
        }
    }

    private boolean isRetryable(RuntimeException exception) {
        if (exception instanceof HttpServerErrorException
                || exception instanceof TooManyRequests
                || exception instanceof ResourceAccessException
                || exception.getCause() instanceof IOException) {
            return true;
        }
        if (exception instanceof DeliveryPlatformApiException apiException) {
            return apiException.retryable();
        }
        return false;
    }

    private static final class Circuit {
        private int consecutiveFailures;
        private Instant openedUntil;

        synchronized boolean isOpen() {
            if (openedUntil == null) return false;
            if (Instant.now().isBefore(openedUntil)) return true;
            openedUntil = null;
            consecutiveFailures = 0;
            return false;
        }

        synchronized void recordSuccess() {
            consecutiveFailures = 0;
            openedUntil = null;
        }

        synchronized void recordFailure(int threshold, Duration duration) {
            consecutiveFailures++;
            if (consecutiveFailures >= threshold) openedUntil = Instant.now().plus(duration);
        }
    }

    public static final class CircuitOpenException extends RuntimeException {
        public CircuitOpenException() {
            super("A integração está temporariamente pausada após falhas consecutivas.");
        }
    }
}
