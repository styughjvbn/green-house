package com.greenhouse.backend.work.api.operation;

/** Stable codes of built-in work types that other modules reference by value. */
public enum SystemWorkTypeCode {
  MOVEMENT,
  REPOT,
  DIVIDE,
  MERGE,
  RECONCILIATION;

  public String code() {
    return name();
  }
}
