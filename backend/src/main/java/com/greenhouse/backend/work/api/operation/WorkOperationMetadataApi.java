package com.greenhouse.backend.work.api.operation;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Work-owned read contracts; storage and query implementation remain internal. */
public interface WorkOperationMetadataApi {

  Map<Long, WorkOperationMetadata> findOriginalsByCorrectionMutationIds(
      Collection<Long> mutationIds);

  List<WorkOperationMetadata> findByIds(Collection<Long> workOperationIds);

  /** Work type codes whose execution changes orchid group structure and needs a farm strategy. */
  Set<String> structureExecutionWorkTypeCodes();

  public record WorkOperationMetadata(
      Long id, String workTypeCode, String workType, String title) {}
}
