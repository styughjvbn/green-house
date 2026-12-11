package com.greenhouse.backend.work.operation.repository;

import static com.greenhouse.backend.work.operation.domain.QWorkOperation.workOperation;
import static com.greenhouse.backend.work.operation.domain.QWorkType.workType;

import com.greenhouse.backend.common.api.QueryLimits;
import com.greenhouse.backend.work.api.operation.WorkOperationStatus;
import com.greenhouse.backend.work.api.operation.WorkSourceScopeType;
import com.greenhouse.backend.work.correction.domain.QWorkOperationCorrection;
import com.greenhouse.backend.work.operation.domain.WorkOperation;
import com.greenhouse.backend.work.operation.domain.WorkOperationSearchView;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.jpa.JPAExpressions;
import com.querydsl.jpa.impl.JPAQueryFactory;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.support.PageableExecutionUtils;

@RequiredArgsConstructor
public class WorkOperationRepositoryImpl implements WorkOperationRepositoryCustom {

  private final JPAQueryFactory queryFactory;

  @Override
  public List<WorkOperation> searchAll(
      LocalDate fromDate,
      LocalDate toDate,
      WorkOperationStatus status,
      WorkOperationSearchView view,
      LocalDateTime todayStartedAt) {

    return searchAll(fromDate, toDate, status, view, todayStartedAt, null);
  }

  @Override
  public List<WorkOperation> searchAll(
      LocalDate fromDate,
      LocalDate toDate,
      WorkOperationStatus status,
      WorkOperationSearchView view,
      LocalDateTime todayStartedAt,
      Boolean hasCorrections) {
    return queryFactory
        .selectFrom(workOperation)
        .join(workOperation.workType, workType)
        .fetchJoin()
        .where(
            searchConditions(fromDate, toDate, status, view, todayStartedAt, null, null, null)
                .and(correctionCondition(hasCorrections)))
        .orderBy(workOperation.plannedStartDate.asc(), workOperation.id.asc())
        .limit(QueryLimits.CALENDAR_ROWS + 1L)
        .fetch();
  }

  @Override
  public Optional<WorkOperation> findWithWorkTypeById(Long id) {
    return Optional.ofNullable(
        queryFactory
            .selectFrom(workOperation)
            .join(workOperation.workType, workType)
            .fetchJoin()
            .where(workOperation.id.eq(id))
            .fetchOne());
  }

  @Override
  public List<WorkOperation> findWithWorkTypeByIdIn(Collection<Long> ids) {
    if (ids.isEmpty()) {
      return List.of();
    }
    return queryFactory
        .selectFrom(workOperation)
        .join(workOperation.workType, workType)
        .fetchJoin()
        .where(workOperation.id.in(ids))
        .fetch();
  }

  @Override
  public Optional<WorkOperation> findByRequestKey(String requestKey) {
    return Optional.ofNullable(
        queryFactory
            .selectFrom(workOperation)
            .join(workOperation.workType, workType)
            .fetchJoin()
            .where(workOperation.requestKey.eq(requestKey))
            .fetchOne());
  }

  @Override
  public Page<WorkOperation> search(
      LocalDate fromDate,
      LocalDate toDate,
      WorkOperationStatus status,
      WorkOperationSearchView view,
      LocalDateTime todayStartedAt,
      WorkSourceScopeType sourceScopeType,
      Long sourceScopeId,
      String keyword,
      Pageable pageable) {

    return search(
        fromDate,
        toDate,
        status,
        view,
        todayStartedAt,
        sourceScopeType,
        sourceScopeId,
        keyword,
        null,
        pageable);
  }

  @Override
  public Page<WorkOperation> search(
      LocalDate fromDate,
      LocalDate toDate,
      WorkOperationStatus status,
      WorkOperationSearchView view,
      LocalDateTime todayStartedAt,
      WorkSourceScopeType sourceScopeType,
      Long sourceScopeId,
      String keyword,
      Boolean hasCorrections,
      Pageable pageable) {
    BooleanBuilder conditions =
        searchConditions(
            fromDate,
            toDate,
            status,
            view,
            todayStartedAt,
            sourceScopeType,
            sourceScopeId,
            keyword);
    conditions.and(correctionCondition(hasCorrections));
    var content =
        queryFactory
            .selectFrom(workOperation)
            .join(workOperation.workType, workType)
            .fetchJoin()
            .where(conditions)
            .orderBy(workOperation.plannedStartDate.desc(), workOperation.id.desc())
            .offset(pageable.getOffset())
            .limit(pageable.getPageSize())
            .fetch();
    // Skips the count query when the page itself shows the total (first or last page).
    return PageableExecutionUtils.getPage(
        content,
        pageable,
        () -> {
          var count = queryFactory.select(workOperation.count()).from(workOperation);
          // work_type_id is NOT NULL with an FK, so the join only matters for keyword matching.
          if (keyword != null && !keyword.isBlank()) {
            count.join(workOperation.workType, workType);
          }
          Long total = count.where(conditions).fetchOne();
          return total == null ? 0 : total;
        });
  }

  private BooleanBuilder searchConditions(
      LocalDate fromDate,
      LocalDate toDate,
      WorkOperationStatus status,
      WorkOperationSearchView view,
      LocalDateTime todayStartedAt,
      WorkSourceScopeType sourceScopeType,
      Long sourceScopeId,
      String keyword) {
    return new BooleanBuilder()
        .and(statusEq(status))
        .and(viewCondition(view, todayStartedAt))
        .and(sourceScopeTypeEq(sourceScopeType))
        .and(sourceScopeIdEq(sourceScopeId))
        .and(keywordContains(keyword))
        .and(periodEndsOnOrAfter(fromDate))
        .and(periodStartsOnOrBefore(toDate));
  }

  private BooleanExpression correctionCondition(Boolean hasCorrections) {
    if (hasCorrections == null) return null;
    var correction = QWorkOperationCorrection.workOperationCorrection;
    var exists =
        JPAExpressions.selectOne()
            .from(correction)
            .where(correction.originalWorkOperation.eq(workOperation))
            .exists();
    return hasCorrections ? exists : exists.not();
  }

  private BooleanExpression viewCondition(
      WorkOperationSearchView view, LocalDateTime todayStartedAt) {
    if (view == null) {
      return null;
    }

    return switch (view) {
      case ALL -> null;
      case MANAGEMENT ->
          workOperation
              .status
              .in(
                  WorkOperationStatus.PLANNED,
                  WorkOperationStatus.IN_PROGRESS,
                  WorkOperationStatus.PAUSED)
              .or(workOperation.updatedAt.goe(todayStartedAt))
              .or(
                  JPAExpressions.selectOne()
                      .from(QWorkOperationCorrection.workOperationCorrection)
                      .where(
                          QWorkOperationCorrection.workOperationCorrection.originalWorkOperation.eq(
                              workOperation),
                          QWorkOperationCorrection.workOperationCorrection.createdAt.goe(
                              todayStartedAt))
                      .exists());
    };
  }

  private BooleanExpression statusEq(WorkOperationStatus status) {
    if (status == null) {
      return null;
    }
    return status == WorkOperationStatus.CANCELED
        ? workOperation.status.in(WorkOperationStatus.CANCELED, WorkOperationStatus.VOIDED)
        : workOperation.status.eq(status);
  }

  private BooleanExpression sourceScopeTypeEq(WorkSourceScopeType sourceScopeType) {
    return sourceScopeType == null ? null : workOperation.sourceScopeType.eq(sourceScopeType);
  }

  private BooleanExpression sourceScopeIdEq(Long sourceScopeId) {
    return sourceScopeId == null ? null : workOperation.sourceScopeId.eq(sourceScopeId);
  }

  private BooleanExpression keywordContains(String keyword) {
    if (keyword == null || keyword.isBlank()) {
      return null;
    }
    String normalized = keyword.trim();
    return workOperation
        .title
        .containsIgnoreCase(normalized)
        .or(workType.name.containsIgnoreCase(normalized))
        .or(workType.code.containsIgnoreCase(normalized))
        .or(workOperation.worker.containsIgnoreCase(normalized))
        .or(workOperation.memo.containsIgnoreCase(normalized));
  }

  private BooleanExpression periodEndsOnOrAfter(LocalDate fromDate) {
    if (fromDate == null) {
      return null;
    }
    return workOperation
        .plannedEndDate
        .goe(fromDate)
        .or(
            workOperation
                .plannedEndDate
                .isNull()
                .and(workOperation.plannedStartDate.goe(fromDate)));
  }

  private BooleanExpression periodStartsOnOrBefore(LocalDate toDate) {
    return toDate == null ? null : workOperation.plannedStartDate.loe(toDate);
  }
}
