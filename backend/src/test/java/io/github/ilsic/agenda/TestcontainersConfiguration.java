package io.github.ilsic.agenda;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Real infrastructure for integration tests and for {@link TestAgendaApplication}. */
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfiguration {

  @Bean
  @ServiceConnection
  PostgreSQLContainer postgres() {
    return new PostgreSQLContainer("postgres:18-alpine");
  }

  /**
   * Testcontainers copies the start script into the container and runs it at once: now and then the
   * file is still busy and Kafka never starts (exit code 126). Another attempt is all it takes.
   */
  @Bean
  @ServiceConnection
  KafkaContainer kafka() {
    return new KafkaContainer("apache/kafka:4.4.0").withStartupAttempts(3);
  }
}
