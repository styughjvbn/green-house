package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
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
    var byShipment =
        shipments.stream()
            .collect(
                Collectors.groupingBy(
                    lot -> lot.getShipment().getId(), LinkedHashMap::new, Collectors.toList()));
    var slipIds = documents.findDocumentIdsByShipmentIds(List.copyOf(byShipment.keySet()));
    var shipmentGroups =
        byShipment.entrySet().stream()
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
    var connections =
        collected.workspaceConnections(results.stream().map(row -> row.current().id()).toList());
    var linked =
        connections.stream()
            .map(WorkspaceConnection::collectedResultId)
            .collect(Collectors.toSet());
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
    var auctionGroups =
        byAuction.entrySet().stream()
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
    return new MatchingContext(
        referenceLotId,
        slipIds.get(shipment.getId()),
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
