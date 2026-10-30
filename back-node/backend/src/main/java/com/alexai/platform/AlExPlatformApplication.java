package com.alexai.platform;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class AlExPlatformApplication {

    public static void main(String[] args) {

        SpringApplication.run(
            AlExPlatformApplication.class,
            args
        );

    }

}
