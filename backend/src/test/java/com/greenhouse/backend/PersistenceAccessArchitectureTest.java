package com.greenhouse.backend;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import java.util.ArrayList;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Low-level persistence handles (EntityManager, JDBC) stay inside repositories, or inside
 * integration adapters for external databases. Application code uses repository methods.
 */
class PersistenceAccessArchitectureTest {

  private static final JavaClasses CLASSES = ModuleBoundaryInventoryTest.CLASSES;

  private static final Set<String> LOW_LEVEL_ACCESS =
      Set.of(
          "jakarta.persistence.EntityManager",
          "org.springframework.jdbc.core.JdbcOperations",
          "org.springframework.jdbc.core.JdbcTemplate",
          "org.springframework.jdbc.core.namedparam.NamedParameterJdbcOperations",
          "org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate",
          "org.springframework.jdbc.core.simple.JdbcClient");

  private static final Set<String> ALLOWED_ROLES = Set.of("repository", "integration");

  /** Infrastructure wiring that only hands the EntityManager to a query factory. */
  private static final Set<String> ALLOWED_CLASSES =
      Set.of("com.greenhouse.backend.common.config.QuerydslConfig");

  @Test
  void lowLevelPersistenceAccessStaysInRepositoriesAndIntegrations() {
    var violations = new ArrayList<String>();
    for (JavaClass origin : CLASSES) {
      String name = origin.getName();
      if (ALLOWED_CLASSES.contains(name)) continue;
      if (ALLOWED_ROLES.contains(ArchitecturePackages.role(name))) continue;
      origin.getDirectDependenciesFromSelf().stream()
          .map(dependency -> dependency.getTargetClass().getName())
          .filter(LOW_LEVEL_ACCESS::contains)
          .distinct()
          .forEach(target -> violations.add(name + " -> " + target));
    }
    assertThat(violations).as("Low-level persistence access outside repositories").isEmpty();
  }
}
