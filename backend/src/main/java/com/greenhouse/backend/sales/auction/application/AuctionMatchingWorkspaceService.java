package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.api.partner.PartnerTextMatch;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.domain.AuctionLotStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionRow;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionLotMatcher;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Current;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.WorkspaceConnection;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.WorkspaceRow;
import com.greenhouse.backend.sales.document.api.AuctionDocumentAmountApi;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map.Entry;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuctionMatchingWorkspaceService {
  private static final int ROW_LIMIT = 2_000;
  private static final int GROUP_PAGE_SIZE = 10;
  private final AuctionShipmentLotRepository lots;
  private final AuctionDocumentAmountApi documents;
  private final BusinessPartnerQueryApi partners;
  private final CollectedAuctionResultRepository collected;

  public record MatchingLot(
      long lotId,
      String variety,
      String genus,
      String grade,
      int shipped,
      int sold,
      int waiting,
      int returned,
      AuctionLotStatus status,
      boolean selectable,
      LocalDate firstAuctionDate,
      LocalDate lastAuctionDate) {}

  public record MatchingShipmentGroup(
      long shipmentId,
      Long slipId,
      LocalDate shipmentDate,
      int processedCount,
      List<MatchingLot> lots) {}

  public enum MatchingResultState {
    UNLINKED,
    REVIEW_REQUIRED,
    FAILED,
    LINKED,
    CORRECTION_REQUIRED
  }

  public record MatchingResult(
      long resultId,
      long observationId,
      Long correctionId,
      String auctionNumber,
      String item,
      String grade,
      String memo,
      Long quantity,
      Long unitPrice,
      Long saleAmount,
      LocalDate printedShipmentDate,
      MatchingResultState state) {}

  public record MatchingAuctionGroup(
      LocalDate auctionDate, String round, int linkedCount, List<MatchingResult> results) {}

  public record MatchingConnection(long lotId, long collectedResultId, int quantity) {}

  public record MatchingContext(
      long referenceLotId,
      Long referenceSlipId,
      LocalDate referenceDate,
      String market,
      LocalDate shipmentFrom,
      LocalDate auctionTo,
      List<MatchingShipmentGroup> shipmentGroups,
      List<MatchingAuctionGroup> auctionGroups,
      List<MatchingConnection> connections,
      int maxSelections) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MatchingContext context(long referenceLotId) {
    var reference =
        lots.findWithDetailsById(referenceLotId)
            .orElseThrow(() -> new NotFoundException("기준 출하 LOT를 찾을 수 없습니다."));
    var shipment = reference.getShipment();
    var date = shipment.getShipmentDate();
    var from = date.minusMonths(1);
    var to = date.plusMonths(1);
    var market = partners.getInfo(shipment.getAuctionHouseId()).name();
    var shipments =
        lots.findWorkspaceLots(
            shipment.getAuctionHouseId(), from, to, PageRequest.ofSize(ROW_LIMIT + 1));
    var results = collected.workspaceRows(market, date, to, ROW_LIMIT + 1);
    if (shipments.size() > ROW_LIMIT || results.size() > ROW_LIMIT)
      throw new ConflictException(
          "AUCTION_MATCHING_WORKSPACE_LIMIT", "이 기준 전표의 대사 기간에 조회할 자료가 너무 많습니다.");
    var shipmentGroups = shipmentGroups(shipments);
    var connections =
        collected.workspaceConnections(results.stream().map(row -> row.current().id()).toList());
    var linked =
        connections.stream()
            .map(WorkspaceConnection::collectedResultId)
            .collect(Collectors.toSet());
    var auctionGroups = auctionGroups(results, linked);
    return new MatchingContext(
        referenceLotId,
        shipmentGroups.stream()
            .filter(group -> group.shipmentId() == shipment.getId())
            .findFirst()
            .map(MatchingShipmentGroup::slipId)
            .orElse(null),
        date,
        market,
        from,
        to,
        shipmentGroups,
        auctionGroups,
        connections.stream()
            .map(
                connection ->
                    new MatchingConnection(
                        connection.lotId(), connection.collectedResultId(), connection.quantity()))
            .toList(),
        CollectedAuctionReviewService.WORKSPACE_BATCH_LIMIT);
  }

  public record MatchingEntry(
      long marketId,
      String market,
      LocalDate date,
      Long lotId,
      Long slipId,
      Long resultId,
      String groupKey,
      int maxSelections) {}

  public record MatchingRelation(
      long lotId,
      Long slipId,
      long shipmentId,
      LocalDate shipmentDate,
      long resultId,
      String auctionRound,
      LocalDate auctionDate,
      int quantity) {}

  public enum BatchDirection {
    INITIAL,
    BEFORE,
    AFTER
  }

  private record GroupBatch(List<String> keys, boolean hasPrevious, boolean hasNext) {}

  public record MatchingShipmentBatch(
      List<MatchingShipmentGroup> shipmentGroups,
      List<MatchingRelation> connections,
      boolean hasPrevious,
      boolean hasNext) {}

  public record MatchingAuctionBatch(
      List<MatchingAuctionGroup> auctionGroups,
      List<MatchingRelation> connections,
      boolean hasPrevious,
      boolean hasNext) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MatchingEntry entry(Long lotId, Long resultId) {
    if ((lotId == null) == (resultId == null))
      throw new IllegalArgumentException("출하 LOT 또는 경매 결과 중 하나를 선택해주세요.");
    if (lotId != null) {
      var lot =
          lots.findWithDetailsById(lotId)
              .orElseThrow(() -> new NotFoundException("기준 출하 LOT를 찾을 수 없습니다."));
      var shipment = lot.getShipment();
      long partnerId = shipment.getAuctionHouseId();
      var slipId =
          documents.findDocumentIdsByShipmentIds(List.of(shipment.getId())).get(shipment.getId());
      return new MatchingEntry(
          partnerId,
          partners.getInfo(partnerId).name(),
          shipment.getShipmentDate(),
          lotId,
          slipId,
          null,
          String.format("%019d", shipment.getId()),
          CollectedAuctionReviewService.WORKSPACE_BATCH_LIMIT);
    }
    var result = collected.get(resultId).raw();
    if (result.market() == null || result.auctionDate() == null)
      throw new IllegalArgumentException("결과의 경매장과 경매일을 확인해주세요.");
    var ids = partners.findMatchingIds(PartnerTextMatch.NAME_EXACT, result.market());
    var houses =
        partners.getIdentities(ids).values().stream()
            .filter(partner -> partner.partnerType() == PartnerType.AUCTION_HOUSE)
            .toList();
    if (houses.size() != 1) throw new NotFoundException("결과에 해당하는 경매장을 찾을 수 없습니다.");
    return new MatchingEntry(
        houses.getFirst().id(),
        result.market(),
        result.auctionDate(),
        null,
        null,
        resultId,
        Objects.toString(round(result.auctionNumber()), ""),
        CollectedAuctionReviewService.WORKSPACE_BATCH_LIMIT);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MatchingShipmentBatch shipmentBatch(
      long marketId, String anchor, BatchDirection direction) {
    var batch = groups(marketId, anchor, direction, true);
    var ids = batch.keys().stream().map(key -> Long.parseLong(key.substring(11))).toList();
    List<AuctionShipmentLot> rows =
        ids.isEmpty()
            ? List.of()
            : lots.findWorkspaceLotsByShipments(ids, PageRequest.ofSize(ROW_LIMIT + 1));
    validateBatchSize(rows.size());
    return new MatchingShipmentBatch(
        shipmentGroups(rows),
        relations(rows.stream().map(AuctionShipmentLot::getId).toList(), true),
        batch.hasPrevious(),
        batch.hasNext());
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MatchingAuctionBatch auctionBatch(long marketId, String anchor, BatchDirection direction) {
    var batch = groups(marketId, anchor, direction, false);
    var rows =
        collected.workspaceRowsForGroups(
            partners.getInfo(marketId).name(), batch.keys(), ROW_LIMIT + 1);
    validateBatchSize(rows.size());
    var connections = relations(rows.stream().map(row -> row.current().id()).toList(), false);
    var linked = connections.stream().map(MatchingRelation::resultId).collect(Collectors.toSet());
    return new MatchingAuctionBatch(
        auctionGroups(rows, linked), connections, batch.hasPrevious(), batch.hasNext());
  }

  private GroupBatch groups(
      long marketId, String anchor, BatchDirection direction, boolean shipments) {
    var partner = partners.getInfo(marketId);
    if (partner.partnerType() != PartnerType.AUCTION_HOUSE)
      throw new IllegalArgumentException("경매장을 선택해주세요.");
    int limit = GROUP_PAGE_SIZE + 1;
    if (direction == BatchDirection.BEFORE) {
      var previous =
          collected.workspaceGroupKeys(
              marketId, partner.name(), anchor, shipments, true, false, limit);
      return new GroupBatch(
          previous.stream().limit(GROUP_PAGE_SIZE).toList().reversed(),
          previous.size() > GROUP_PAGE_SIZE,
          true);
    }
    var next =
        collected.workspaceGroupKeys(
            marketId,
            partner.name(),
            anchor,
            shipments,
            false,
            direction == BatchDirection.INITIAL,
            limit);
    if (direction == BatchDirection.AFTER)
      return new GroupBatch(
          next.stream().limit(GROUP_PAGE_SIZE).toList(), true, next.size() > GROUP_PAGE_SIZE);

    var previous =
        collected.workspaceGroupKeys(
            marketId, partner.name(), anchor, shipments, true, false, limit);
    int previousCount =
        Math.min(previous.size(), Math.max(GROUP_PAGE_SIZE / 2, GROUP_PAGE_SIZE - next.size()));
    int nextCount = Math.min(next.size(), GROUP_PAGE_SIZE - previousCount);
    var keys = new ArrayList<>(previous.subList(0, previousCount).reversed());
    keys.addAll(next.subList(0, nextCount));
    return new GroupBatch(keys, previous.size() > previousCount, next.size() > nextCount);
  }

  private static void validateBatchSize(int size) {
    if (size > ROW_LIMIT)
      throw new ConflictException("AUCTION_MATCHING_WORKSPACE_LIMIT", "해당 묶음에 조회할 자료가 너무 많습니다.");
  }

  private List<MatchingRelation> relations(List<Long> ids, boolean shipments) {
    var rows = collected.workspaceRelations(ids, shipments);
    var slipIds =
        documents.findDocumentIdsByShipmentIds(
            rows.stream().map(row -> row.shipmentId()).distinct().toList());
    return rows.stream()
        .map(
            row ->
                new MatchingRelation(
                    row.lotId(),
                    slipIds.get(row.shipmentId()),
                    row.shipmentId(),
                    row.shipmentDate(),
                    row.resultId(),
                    round(row.auctionNumber()),
                    row.auctionDate(),
                    row.quantity()))
        .toList();
  }

  private List<MatchingShipmentGroup> shipmentGroups(List<AuctionShipmentLot> shipments) {
    var byShipment =
        shipments.stream()
            .collect(
                Collectors.groupingBy(
                    lot -> lot.getShipment().getId(), LinkedHashMap::new, Collectors.toList()));
    var slipIds = documents.findDocumentIdsByShipmentIds(List.copyOf(byShipment.keySet()));
    return byShipment.entrySet().stream()
        .map(
            entry -> {
              var rows = entry.getValue();
              var slipId = slipIds.get(entry.getKey());
              return new MatchingShipmentGroup(
                  entry.getKey(),
                  slipId,
                  rows.getFirst().getShipment().getShipmentDate(),
                  (int) rows.stream().filter(lot -> lot.getWaitingQuantity() == 0).count(),
                  rows.stream().map(lot -> matchingLot(lot, slipId != null)).toList());
            })
        .toList();
  }

  private static List<MatchingAuctionGroup> auctionGroups(
      List<WorkspaceRow> results, Set<Long> linked) {
    var byAuction =
        results.stream()
            .collect(
                Collectors.groupingBy(
                    row ->
                        new AuctionGroupKey(
                            row.current().raw().auctionDate(),
                            round(row.current().raw().auctionNumber())),
                    LinkedHashMap::new,
                    Collectors.toList()));
    return byAuction.entrySet().stream()
        .sorted(
            Comparator.comparing(
                    (Entry<AuctionGroupKey, List<WorkspaceRow>> entry) -> entry.getKey().date())
                .thenComparing(entry -> Objects.toString(entry.getKey().round(), "")))
        .map(
            entry ->
                new MatchingAuctionGroup(
                    entry.getKey().date(),
                    entry.getKey().round(),
                    (int)
                        entry.getValue().stream()
                            .filter(row -> linked.contains(row.current().id()))
                            .count(),
                    entry.getValue().stream()
                        .map(AuctionMatchingWorkspaceService::matchingResult)
                        .toList()))
        .toList();
  }

  private static MatchingLot matchingLot(AuctionShipmentLot lot, boolean hasSlip) {
    var shipmentDate = lot.getShipment().getShipmentDate();
    return new MatchingLot(
        lot.getId(),
        lot.getVarietyName(),
        lot.getItemName(),
        lot.getShipmentGrade(),
        lot.getShippedQuantity(),
        lot.getSoldQuantity(),
        lot.getWaitingQuantity(),
        lot.getReturnedQuantity(),
        lot.getCurrentStatus(),
        hasSlip && lot.isCollectedMatchingAvailable() && lot.getWaitingQuantity() > 0,
        shipmentDate,
        shipmentDate.plusDays(AuctionLotMatcher.MAX_SHIPMENT_AGE_DAYS));
  }

  private static MatchingResult matchingResult(WorkspaceRow row) {
    var values = row.values();
    var current = row.current();
    var grade = values.quality() == null ? values.grade() : values.quality();
    return new MatchingResult(
        current.id(),
        current.observationId(),
        row.correctionId(),
        values.auctionNumber(),
        values.itemName(),
        grade,
        values.memo(),
        values.quantity(),
        values.unitPrice(),
        values.saleAmount(),
        values.shipmentDate(),
        state(current, values, row.correctionId()));
  }

  static MatchingResultState state(Current current, CollectedAuctionRow values, Long correctionId) {
    if (current.confirmedObservationId() != null)
      return current.status().equals("CORRECTION_REQUIRED")
          ? MatchingResultState.CORRECTION_REQUIRED
          : MatchingResultState.LINKED;
    if (current.identityChanged()
        || !values.hasBusinessIdentity()
        || values.itemName() == null
        || !values.hasUsableQuantityAndAmount()
        || correctionId == null && !current.status().equals("MATCH_PENDING")
        || CollectedAuctionNormalization.compare(values, values.memo()).conflictingGrade())
      return MatchingResultState.REVIEW_REQUIRED;
    return Objects.equals(values.saleAmount(), 0L)
        ? MatchingResultState.FAILED
        : MatchingResultState.UNLINKED;
  }

  private record AuctionGroupKey(LocalDate date, String round) {}

  private static String round(String number) {
    if (number == null) return null;
    int separator = number.lastIndexOf('-');
    return separator > 0 ? number.substring(0, separator) : null;
  }
}
