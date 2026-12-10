package com.greenhouse.backend.farm.status.application;

import com.greenhouse.backend.common.config.TimeConfig;
import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.farm.orchid.domain.OrchidGroup;
import com.greenhouse.backend.farm.orchid.domain.OrchidGroupStatusPolicy;
import com.greenhouse.backend.farm.orchid.repository.OrchidGroupRepository;
import com.greenhouse.backend.farm.orchid.web.dto.OrchidGroupResponse;
import com.greenhouse.backend.farm.orchid.web.dto.OrchidManagementBedOrderResponse;
import com.greenhouse.backend.farm.orchid.web.dto.OrchidManagementSummaryResponse;
import com.greenhouse.backend.farm.orchid.web.dto.OrchidManagementViewportResponse;
import com.greenhouse.backend.farm.status.domain.FarmStatusTargetType;
import com.greenhouse.backend.farm.status.domain.FarmZoomLevel;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusMapOrchidGroupResponse;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusMapPhysicalBedResponse;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusMapResponse;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusOrchidGroupItemResponse;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusOrchidGroupListResponse;
import com.greenhouse.backend.farm.status.web.dto.FarmStatusZoomResponse;
import com.greenhouse.backend.farm.status.web.dto.HouseStatusSummaryResponse;
import com.greenhouse.backend.farm.structure.repository.BedZoneRepository;
import com.greenhouse.backend.farm.structure.repository.HouseRepository;
import com.greenhouse.backend.farm.structure.repository.PhysicalBedRepository;
import com.greenhouse.backend.farm.structure.web.dto.BedZoneResponse;
import com.greenhouse.backend.farm.structure.web.dto.PhysicalBedResponse;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class FarmStatusService {

  private final Clock clock;

  private final HouseRepository houseRepository;

  private final PhysicalBedRepository physicalBedRepository;

  private final BedZoneRepository bedZoneRepository;

  private final OrchidGroupRepository orchidGroupRepository;

  public FarmStatusMapResponse getMap() {
    var businessDate = TimeConfig.farmToday(clock);
    var mapOrchidGroups = orchidGroupRepository.findMapRows();
    var groupsByHouseId =
        mapOrchidGroups.stream().collect(Collectors.groupingBy(group -> group.getHouseId()));
    var bedsByHouseId =
        physicalBedRepository.findAllInFarmOrder().stream()
            .collect(Collectors.groupingBy(bed -> bed.getHouse().getId()));
    var houses =
        houseRepository.findAll().stream()
            .sorted((a, b) -> a.getNumber().compareTo(b.getNumber()))
            .map(
                house -> {
                  var houseGroups = groupsByHouseId.getOrDefault(house.getId(), List.of());
                  return new HouseStatusSummaryResponse(
                      house.getId(),
                      house.getNumber(),
                      house.getName(),
                      houseGroups.size(),
                      houseGroups.stream()
                          .filter(group -> OrchidGroupStatusPolicy.isWarning(group.getStatus()))
                          .count(),
                      0,
                      null,
                      bedsByHouseId.getOrDefault(house.getId(), List.of()).stream()
                          .map(FarmStatusMapPhysicalBedResponse::from)
                          .toList());
                })
            .toList();
    return new FarmStatusMapResponse(
        houses, mapOrchidGroups.stream().map(row -> mapGroup(row, businessDate)).toList());
  }

  public OrchidManagementViewportResponse getOrchidManagementViewport(
      Long startBedId, int bedCount) {
    var businessDate = TimeConfig.farmToday(clock);
    if (bedCount < 2 || bedCount > 4) {
      throw new IllegalArgumentException("bedCount must be between 2 and 4.");
    }

    var allBedRows = physicalBedRepository.findAllOrderRows();
    if (allBedRows.isEmpty()) {
      return new OrchidManagementViewportResponse(
          null, bedCount, List.of(), false, false, new OrchidManagementSummaryResponse(0, 0, 0, 0));
    }

    int requestedIndex = 0;
    if (startBedId != null) {
      for (int index = 0; index < allBedRows.size(); index++) {
        if (allBedRows.get(index).id().equals(startBedId)) {
          requestedIndex = index;
          break;
        }
      }
    }
    int startIndex = Math.min(requestedIndex, allBedRows.size() - 1);
    var visibleBedRows =
        allBedRows.subList(startIndex, Math.min(startIndex + bedCount, allBedRows.size()));
    var visibleBedIds = visibleBedRows.stream().map(row -> row.id()).toList();
    var visibleBeds = physicalBedRepository.findAllWithZonesByIdIn(visibleBedIds);
    var groupsByZoneId = loadGroupsByZoneId(visibleBedIds);

    long orchidGroupCount = 0;
    long totalQuantity = 0;
    long abnormalCount = 0;
    long bedZoneCount = 0;
    for (var bed : visibleBeds) {
      bedZoneCount += bed.getBedZones().size();
      for (var zone : bed.getBedZones()) {
        for (var orchidGroup : groupsByZoneId.getOrDefault(zone.getId(), List.of())) {
          if (orchidGroup.getQuantity() == null || orchidGroup.getQuantity() <= 0) {
            continue;
          }
          orchidGroupCount++;
          totalQuantity += orchidGroup.getQuantity();
          if (OrchidGroupStatusPolicy.isWarning(orchidGroup.getStatus())) {
            abnormalCount++;
          }
        }
      }
    }

    return new OrchidManagementViewportResponse(
        visibleBedRows.getFirst().id(),
        bedCount,
        visibleBeds.stream()
            .map(bed -> PhysicalBedResponse.from(bed, groupsByZoneId, businessDate))
            .toList(),
        startIndex > 0,
        startIndex + bedCount < allBedRows.size(),
        new OrchidManagementSummaryResponse(
            orchidGroupCount, totalQuantity, abnormalCount, bedZoneCount));
  }

  public List<OrchidManagementBedOrderResponse> getOrchidManagementBedOrder() {
    return physicalBedRepository.findAllOrderRows().stream()
        .map(
            row ->
                new OrchidManagementBedOrderResponse(
                    row.id(), row.houseId(), row.houseNumber(), row.number()))
        .toList();
  }

  public FarmStatusOrchidGroupListResponse getOrchidGroups(
      FarmStatusTargetType targetType, Long targetId) {
    String targetName = resolveTargetName(targetType, targetId);
    var items =
        searchOrchidGroupsByTarget(targetType, targetId).stream()
            .map(FarmStatusOrchidGroupItemResponse::from)
            .toList();
    return new FarmStatusOrchidGroupListResponse(targetType, targetId, targetName, items);
  }

  public FarmStatusZoomResponse getZoom(FarmZoomLevel level, Long houseId, Long physicalBedId) {
    var businessDate = TimeConfig.farmToday(clock);
    return switch (level) {
      case HOUSE, PHYSICAL_BED -> {
        if (houseId == null) {
          throw new IllegalArgumentException("houseId is required.");
        }
        var house =
            houseRepository
                .findById(houseId)
                .orElseThrow(() -> new NotFoundException("동을 찾을 수 없습니다."));
        var beds = physicalBedRepository.findByHouseIdOrderByDisplayOrderAsc(houseId);
        var bedIds = beds.stream().map(bed -> bed.getId()).toList();
        var groupsByZoneId = loadGroupsByZoneId(bedIds);
        var responses =
            beds.stream()
                .map(bed -> PhysicalBedResponse.from(bed, groupsByZoneId, businessDate))
                .toList();
        yield new FarmStatusZoomResponse(
            level, house.getId(), house.getNumber(), responses, List.of());
      }
      case BED_ZONE -> {
        if (physicalBedId == null) {
          throw new IllegalArgumentException("physicalBedId is required.");
        }
        var physicalBed =
            physicalBedRepository
                .findWithHouseAndBedZonesById(physicalBedId)
                .orElseThrow(() -> new NotFoundException("물리 다이를 찾을 수 없습니다."));
        var groupsByZoneId = loadGroupsByZoneId(List.of(physicalBedId));
        var zones =
            physicalBed.getBedZones().stream()
                .map(
                    zone ->
                        BedZoneResponse.from(
                            zone,
                            groupsByZoneId.getOrDefault(zone.getId(), List.of()),
                            businessDate))
                .toList();
        yield new FarmStatusZoomResponse(
            level,
            physicalBed.getHouse().getId(),
            physicalBed.getHouse().getNumber(),
            List.of(),
            zones);
      }
    };
  }

  private Map<Long, List<OrchidGroup>> loadGroupsByZoneId(List<Long> physicalBedIds) {
    if (physicalBedIds.isEmpty()) {
      return Map.of();
    }
    return orchidGroupRepository.findByPhysicalBedIdInOrderByLocation(physicalBedIds).stream()
        .collect(
            Collectors.groupingBy(
                group -> group.getBedZone().getId(), LinkedHashMap::new, Collectors.toList()));
  }

  private String resolveTargetName(FarmStatusTargetType targetType, Long targetId) {
    return switch (targetType) {
      case HOUSE ->
          houseRepository
              .findById(targetId)
              .map(house -> house.getNumber() + "동")
              .orElseThrow(() -> new NotFoundException("동을 찾을 수 없습니다."));
      case PHYSICAL_BED ->
          physicalBedRepository
              .findById(targetId)
              .map(
                  physicalBed ->
                      physicalBed.getHouse().getNumber() + "동 " + physicalBed.getNumber() + "다이")
              .orElseThrow(() -> new NotFoundException("다이를 찾을 수 없습니다."));
      case BED_ZONE ->
          bedZoneRepository
              .findById(targetId)
              .map(
                  bedZone ->
                      bedZone.getPhysicalBed().getHouse().getNumber()
                          + "동 "
                          + bedZone.getPhysicalBed().getNumber()
                          + "다이 "
                          + bedZone.getName())
              .orElseThrow(() -> new NotFoundException("논리 구역을 찾을 수 없습니다."));
    };
  }

  private List<OrchidGroup> searchOrchidGroupsByTarget(
      FarmStatusTargetType targetType, Long targetId) {
    return switch (targetType) {
      case HOUSE -> orchidGroupRepository.search(targetId, "", null, null, null);
      case PHYSICAL_BED -> orchidGroupRepository.search(null, "", targetId, null, null);
      case BED_ZONE -> orchidGroupRepository.search(null, "", null, targetId, null);
    };
  }

  private FarmStatusMapOrchidGroupResponse mapGroup(
      OrchidGroupRepository.MapRow row, LocalDate businessDate) {
    var referenceDate =
        row.getInboundRecordId() != null
            ? row.getInboundDate()
            : row.getCreatedAt() == null
                ? null
                : TimeConfig.toFarmTime(row.getCreatedAt()).toLocalDate();
    return new FarmStatusMapOrchidGroupResponse(
        row.getOrchidGroupId(),
        row.getHouseId(),
        row.getPhysicalBedId(),
        row.getBedZoneId(),
        row.getStartPosition(),
        row.getEndPosition(),
        row.getVarietyId(),
        row.getVarietyColor(),
        row.getVarietyName(),
        row.getQuantity(),
        row.getStatus(),
        OrchidGroupStatusPolicy.category(row.getStatus()),
        OrchidGroupResponse.calculateAgeYear(row.getAgeYear(), referenceDate, businessDate),
        row.getPotSize(),
        row.getSortOrder());
  }
}
