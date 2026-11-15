package com.alexai.platform.config;

import com.alexai.platform.service.OrderOutboxService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

/**
 * Configuration for outbox processing scheduled tasks.
 * - Process pending events every 30 seconds
 * - Retry failed entries every 60 seconds
 */
@Configuration
@EnableScheduling
public class OutboxSchedulerConfig {

    private static final Logger log = LoggerFactory.getLogger(OutboxSchedulerConfig.class);

    /**
     * Task scheduler for outbox processing.
     */
    @Bean
    public TaskScheduler outboxTaskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(2);
        scheduler.setThreadNamePrefix("outbox-scheduler-");
        scheduler.setDaemon(true);
        scheduler.initialize();
        return scheduler;
    }

    /**
     * Scheduled task to process pending outbox events every 30 seconds.
     */
    @Bean
    public Runnable processPendingEventsTask(OrderOutboxService orderOutboxService, TaskScheduler taskScheduler) {
        Runnable task = () -> {
            try {
                log.debug("Scheduled: Processing pending outbox events");
                orderOutboxService.processPendingEvents();
            } catch (Exception e) {
                log.error("Error processing pending outbox events", e);
            }
        };

        taskScheduler.scheduleWithFixedDelay(task, 30_000); // 30 seconds
        log.info("Scheduled outbox pending events processor every 30 seconds");
        return task;
    }

    /**
     * Scheduled task to retry failed outbox entries every 60 seconds.
     */
    @Bean
    public Runnable retryFailedEntriesTask(OrderOutboxService orderOutboxService, TaskScheduler taskScheduler) {
        Runnable task = () -> {
            try {
                log.debug("Scheduled: Retrying failed outbox entries");
                orderOutboxService.retryFailedEntries();
            } catch (Exception e) {
                log.error("Error retrying failed outbox entries", e);
            }
        };

        taskScheduler.scheduleWithFixedDelay(task, 60_000); // 60 seconds
        log.info("Scheduled outbox failed entries retry every 60 seconds");
        return task;
    }
}