package com.alexai.platform.persistence;

import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.boot.jdbc.DataSourceBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;
import java.util.Properties;

/**
 * Liga JPA/Flyway SOMENTE quando POSTGRES_URL está definido (back-node conectando ao data-node).
 * Sem POSTGRES_URL: backend sobe em modo legado JSON (sem DataSource).
 */
@Configuration
public class DatabaseConfig {

    @Bean
    @ConditionalOnProperty(name = "POSTGRES_URL", matchIfMissing = false)
    public DataSource dataSource(
            @Value("${POSTGRES_URL}") String url,
            @Value("${POSTGRES_USER:app_user}") String user,
            @Value("${POSTGRES_PASSWORD:}") String password) {
        DataSource ds = DataSourceBuilder.create()
                .type(HikariDataSource.class)
                .url(url).username(user).password(password)
                .build();
        Flyway.configure().dataSource(ds).baselineOnMigrate(true)
                .locations("classpath:db/migration").load().migrate();
        return ds;
    }

    @Configuration
    @ConditionalOnProperty(name = "POSTGRES_URL", matchIfMissing = false)
    @EntityScan("com.alexai.platform.persistence")
    @EnableJpaRepositories("com.alexai.platform.persistence")
    public static class JpaConfig {
        @Bean
        public LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
            LocalContainerEntityManagerFactoryBean emf = new LocalContainerEntityManagerFactoryBean();
            emf.setDataSource(dataSource);
            emf.setPackagesToScan("com.alexai.platform.persistence");
            emf.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            Properties props = new Properties();
            props.put("hibernate.hbm2ddl.auto", "validate");
            props.put("hibernate.default_schema", "public");
            emf.setJpaProperties(props);
            return emf;
        }

        @Bean
        public PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            return new JpaTransactionManager(emf);
        }
    }
}
