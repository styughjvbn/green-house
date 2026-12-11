package com.greenhouse.backend.work.operation.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.greenhouse.backend.work.api.operation.SystemWorkTypeCode;
import org.junit.jupiter.api.Test;

class SystemWorkTypeCodeTest {

  @Test
  void everyPublishedCodeNamesAWorkTypeDefinition() {
    for (SystemWorkTypeCode code : SystemWorkTypeCode.values()) {
      assertThat(WorkTypeDefinition.forCode(code.code()).name())
          .as("published work type code %s", code)
          .isEqualTo(code.code());
    }
  }
}
