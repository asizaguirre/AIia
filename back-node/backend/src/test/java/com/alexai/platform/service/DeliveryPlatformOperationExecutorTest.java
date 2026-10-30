package com.alexai.platform.service;

import org.junit.jupiter.api.Test;
import org.springframework.web.client.ResourceAccessException;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class DeliveryPlatformOperationExecutorTest {
    private final DeliveryPlatformOperationExecutor executor = new DeliveryPlatformOperationExecutor();

    @Test
    void retriesTransientTransportFailuresAndReturnsSuccessfulResult() {
        AtomicInteger calls = new AtomicInteger();

        String result = executor.execute("PLATFORM_A", "health_check", () -> {
            if (calls.incrementAndGet() < 3) {
                throw new ResourceAccessException("temporary transport failure");
            }
            return "online";
        });

        assertEquals("online", result);
        assertEquals(3, calls.get());
    }

    @Test
    void doesNotRetryAuthenticationFailures() {
        AtomicInteger calls = new AtomicInteger();

        assertThrows(DeliveryPlatformApiException.class, () -> executor.execute(
                "PLATFORM_B",
                "health_check",
                () -> {
                    calls.incrementAndGet();
                    throw new DeliveryPlatformApiException(401, "unauthorized");
                }));

        assertEquals(1, calls.get());
    }
}
