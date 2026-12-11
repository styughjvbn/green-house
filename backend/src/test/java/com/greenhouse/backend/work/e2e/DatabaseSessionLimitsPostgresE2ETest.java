package com.greenhouse.backend.work.e2e;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.greenhouse.backend.farm.variety.repository.VarietyRepository;
import java.time.Duration;
import javax.sql.DataSource;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

/** Pool connections carry the PostgreSQL session limits configured in application.yml. */
@Tag("work-e2e")
@TestPropertySource(properties = "DB_LOCK_TIMEOUT=1s")
class DatabaseSessionLimitsPostgresE2ETest extends WorkE2ETestBase {

  @Autowired private JdbcTemplate jdbc;
  @Autowired private DataSource dataSource;
  @Autowired private VarietyRepository varieties;

  @Test
  void poolConnectionsApplyConfiguredSessionLimits() {
    assertThat(jdbc.queryForObject("SELECT current_setting('lock_timeout')", String.class))
        .isEqualTo("1s");
    assertThat(jdbc.queryForObject("SELECT current_setting('statement_timeout')", String.class))
        .isEqualTo("2min");
    assertThat(
            jdbc.queryForObject(
                "SELECT current_setting('idle_in_transaction_session_timeout')", String.class))
        .isEqualTo("5min");
  }

  @Test
  void blockedLockFailsFastAsAConcurrencyConflict() throws Exception {
    try (var holder = dataSource.getConnection()) {
      holder.setAutoCommit(false);
      try (var statement = holder.createStatement()) {
        statement.execute("LOCK TABLE varieties IN ACCESS EXCLUSIVE MODE");
      }
      long started = System.nanoTime();
      try {
        assertThatThrownBy(() -> varieties.count())
            .isInstanceOf(PessimisticLockingFailureException.class);
        assertThat(Duration.ofNanos(System.nanoTime() - started))
            .isLessThan(Duration.ofSeconds(10));
      } finally {
        holder.rollback();
      }
    }
  }
}
