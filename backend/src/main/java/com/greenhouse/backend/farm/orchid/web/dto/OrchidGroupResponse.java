package com.greenhouse.backend.farm.orchid.web.dto;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.farm.orchid.domain.OrchidGroup;
import com.greenhouse.backend.farm.orchid.domain.OrchidGroupStatusCategory;
import com.greenhouse.backend.farm.orchid.domain.OrchidGroupStatusPolicy;
import com.greenhouse.backend.farm.orchid.domain.PotSizeCode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

public record OrchidGroupResponse(
    Long id,
    Long bedZoneId,
    Long varietyId,
    String varietyColor,
    String genus,
    String varietyName,
    Integer quantity,
    String potSize,
    PotSizeCode potSizeCode,
    Integer ageYear,
    String status,
    OrchidGroupStatusCategory statusCategory,
    String placementType,
    Integer trayCount,
    Boolean splitPlacementAllowed,
    BigDecimal startPosition,
    BigDecimal endPosition,
    Integer sortOrder,
    String memo,
    Long houseId,
    Integer houseNumber,
    Integer physicalBedNumber,
    String bedZoneName) {

  public static OrchidGroupResponse from(OrchidGroup orchidGroup, LocalDate businessDate) {
    var bedZone = orchidGroup.getBedZone();
    var physicalBed = bedZone.getPhysicalBed();
    var house = physicalBed.getHouse();
    var variety = orchidGroup.getVariety();
    return new OrchidGroupResponse(
        orchidGroup.getId(),
        bedZone.getId(),
        variety != null ? variety.getId() : null,
        variety != null ? variety.getColor() : null,
        variety != null ? variety.getGenus() : orchidGroup.getGenus(),
        variety != null ? variety.getName() : orchidGroup.getVarietyName(),
        orchidGroup.getQuantity(),
        orchidGroup.getPotSize(),
        orchidGroup.getPotSizeCode(),
        calculateAgeYear(orchidGroup, businessDate),
        orchidGroup.getStatus(),
        OrchidGroupStatusPolicy.category(orchidGroup.getStatus()),
        orchidGroup.getPlacementType(),
        orchidGroup.getTrayCount(),
        orchidGroup.getSplitPlacementAllowed(),
        orchidGroup.getStartPosition(),
        orchidGroup.getEndPosition(),
        orchidGroup.getSortOrder(),
        orchidGroup.getMemo(),
        house.getId(),
        house.getNumber(),
        physicalBed.getNumber(),
        bedZone.getName());
  }

  private static Integer calculateAgeYear(OrchidGroup orchidGroup, LocalDate businessDate) {
    Integer baseAgeYear = orchidGroup.getAgeYear();
    if (baseAgeYear == null) {
      return null;
    }

    return calculateAgeYear(
        baseAgeYear,
        orchidGroup.getInboundRecord() == null
            ? null
            : orchidGroup.getInboundRecord().getInboundDate(),
        orchidGroup.getCreatedAt(),
        businessDate);
  }

  public static Integer calculateAgeYear(
      Integer baseAgeYear, LocalDate inboundDate, LocalDateTime createdAt, LocalDate businessDate) {
    LocalDate referenceDate =
        inboundDate != null
            ? inboundDate
            : createdAt == null ? null : TimeConfig.toFarmTime(createdAt).toLocalDate();
    return calculateAgeYear(baseAgeYear, referenceDate, businessDate);
  }

  public static Integer calculateAgeYear(
      Integer baseAgeYear, LocalDate referenceDate, LocalDate businessDate) {
    if (baseAgeYear == null) return null;
    if (referenceDate == null) {
      return baseAgeYear;
    }

    long elapsedYears = ChronoUnit.YEARS.between(referenceDate, businessDate);
    return baseAgeYear + Math.max(0, Math.toIntExact(elapsedYears));
  }
}
