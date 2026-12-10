package com.greenhouse.backend.farm.status.web.dto;

import com.greenhouse.backend.farm.orchid.domain.OrchidGroupStatusCategory;
import java.math.BigDecimal;

public record FarmStatusMapOrchidGroupResponse(
    Long orchidGroupId,
    Long houseId,
    Long physicalBedId,
    Long bedZoneId,
    BigDecimal startPosition,
    BigDecimal endPosition,
    Long varietyId,
    String varietyColor,
    String varietyName,
    Integer quantity,
    String status,
    OrchidGroupStatusCategory statusCategory,
    Integer ageYear,
    String potSize,
    Integer sortOrder) {}
