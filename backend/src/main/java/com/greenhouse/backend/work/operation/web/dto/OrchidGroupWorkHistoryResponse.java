package com.greenhouse.backend.work.operation.web.dto;

import com.greenhouse.backend.work.api.operation.WorkSourceScopeType;
import com.greenhouse.backend.work.effect.domain.WorkEffectOrchidGroup;
import com.greenhouse.backend.work.effect.domain.WorkEffectOrchidGroupRelationType;
import com.greenhouse.backend.work.target.domain.WorkOperationTarget;
import java.time.LocalDate;
import java.util.Map;

public record OrchidGroupWorkHistoryResponse(
    String sourceKind,
    Long workOperationId,
    Long workTypeId,
    String workTypeCode,
    String workType,
    String title,
    LocalDate workDate,
    String status,
    boolean propagated,
    WorkSourceScopeType sourceScopeType,
    Long sourceScopeId,
    Map<String, Object> locationSnapshot,
    Map<String, Object> currentLocation,
    String worker,
    String memo,
    boolean correctable) {

  public static OrchidGroupWorkHistoryResponse from(
      WorkOperationTarget target, Map<String, Object> currentLocation) {
    var operation = target.getWorkOperation();
    return new OrchidGroupWorkHistoryResponse(
        "WORK_OPERATION",
        operation.getId(),
        operation.getWorkType().getId(),
        operation.getWorkType().getCode(),
        operation.getWorkType().getName(),
        operation.getTitle(),
        operation.getPlannedStartDate(),
        operation.getStatus().name(),
        operation.getSourceScopeType() != WorkSourceScopeType.ORCHID_GROUP,
        operation.getSourceScopeType(),
        operation.getSourceScopeId(),
        target.getLocationSnapshot(),
        currentLocation,
        operation.getWorker(),
        operation.getMemo(),
        false);
  }

  public static OrchidGroupWorkHistoryResponse fromEffect(
      WorkEffectOrchidGroup effectOrchidGroup, Map<String, Object> currentLocation) {
    var operation = effectOrchidGroup.getWorkAppliedEffect().getWorkOperation();
    return new OrchidGroupWorkHistoryResponse(
        "WORK_OPERATION_EFFECT",
        operation.getId(),
        operation.getWorkType().getId(),
        operation.getWorkType().getCode(),
        operation.getWorkType().getName(),
        operation.getTitle(),
        operation.getPlannedStartDate(),
        operation.getStatus().name(),
        true,
        operation.getSourceScopeType(),
        operation.getSourceScopeId(),
        null,
        currentLocation,
        operation.getWorker(),
        operation.getMemo(),
        effectOrchidGroup.getRelationType() == WorkEffectOrchidGroupRelationType.RESULT
            && operation.isStructureResultCorrectable());
  }
}
