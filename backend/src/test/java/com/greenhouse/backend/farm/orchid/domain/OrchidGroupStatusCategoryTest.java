package com.greenhouse.backend.farm.orchid.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class OrchidGroupStatusCategoryTest {

  @ParameterizedTest
  @CsvSource({
    "정상, NORMAL",
    "판매 가능, NORMAL",
    "주의, WARNING",
    "이상, ABNORMAL",
    "병해충, ABNORMAL",
    "종료, INACTIVE",
    "폐기, INACTIVE",
    "판매 완료, INACTIVE",
    "생성 취소, INACTIVE"
  })
  void classifiesStoredStatus(String status, OrchidGroupStatusCategory expected) {
    assertThat(OrchidGroupStatusPolicy.category(status)).isEqualTo(expected);
  }
}
