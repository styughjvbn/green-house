package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.auction.application.port.out.FaxAuctionResultSource;
import com.greenhouse.backend.sales.auction.application.port.out.FaxOriginalImageSource;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class CollectedAuctionReadService {

  private final FaxAuctionResultSource source;
  private final CollectedAuctionResultRepository results;
  private final FaxOriginalImageSource originals;

  public void requireReviewEnabled() {
    if (!source.configured()) throw new NotFoundException("팩스 경매 결과 연동이 설정되지 않았습니다.");
  }

  public FaxAuctionResultGroupPage groups(
      LocalDate from,
      LocalDate to,
      String market,
      String number,
      boolean review,
      int page,
      int size) {
    if (!source.configured()) return new FaxAuctionResultGroupPage(false, List.of(), false, 0);
    long offset = (long) page * size;
    var result = results.groups(from, to, market, number, review, offset, size);
    return new FaxAuctionResultGroupPage(
        true,
        result.items().stream()
            .map(
                group ->
                    new FaxAuctionResultGroup(
                        group.auctionDate(),
                        group.market(),
                        group.resultCount(),
                        group.pendingCount(),
                        group.reviewCount(),
                        group.confirmedCount(),
                        group.totalSaleAmount()))
            .toList(),
        offset + size < result.totalElements(),
        result.totalElements());
  }

  public FaxResultPage<FaxAuctionResultRow> rows(
      LocalDate date, String market, String number, ReviewStatus status, int page, int size) {
    if (!source.configured()) return new FaxResultPage<>(false, List.of(), false);
    var items =
        results.rows(
            date,
            market,
            number,
            status == null ? null : status.name(),
            (long) page * size,
            size + 1);
    return new FaxResultPage<>(
        true,
        items.stream()
            .limit(size)
            .map(
                item -> {
                  var row = item.raw();
                  return new FaxAuctionResultRow(
                      item.documentId(),
                      item.path(),
                      item.version(),
                      item.page(),
                      item.row(),
                      row.auctionNumber(),
                      row.marketOriginal(),
                      row.itemName(),
                      row.grade(),
                      row.memo(),
                      null,
                      null,
                      row.quantity(),
                      row.unitPrice(),
                      row.saleAmount(),
                      ReviewStatus.valueOf(item.status()),
                      row.reviewFields(),
                      row.checks(),
                      item.id(),
                      row.shipmentDate(),
                      row.quality());
                })
            .toList(),
        items.size() > size);
  }

  public FaxOriginalPage originalPage(long resultId, Integer requestedPage) {
    requireReviewEnabled();
    var result = results.get(resultId);
    int page = requestedPage == null ? result.page() : requestedPage;
    var image = originals.read(result.documentId(), result.path(), page);
    return new FaxOriginalPage(
        page,
        image.pageCount(),
        image.width(),
        image.height(),
        Base64.getEncoder().encodeToString(image.png()));
  }

  public record FaxOriginalPage(
      int page, int pageCount, int width, int height, String contentBase64) {}

  public enum ReviewStatus {
    MATCH_PENDING,
    REVIEW_REQUIRED,
    CONFIRMED,
    CORRECTION_REQUIRED
  }

  public record FaxResultPage<T>(boolean sourceConfigured, List<T> items, boolean hasNext) {}

  public record FaxAuctionResultGroupPage(
      boolean sourceConfigured,
      List<FaxAuctionResultGroup> items,
      boolean hasNext,
      long totalElements) {}

  public record FaxAuctionResultGroup(
      LocalDate auctionDate,
      String market,
      long resultCount,
      long pendingCount,
      long reviewCount,
      long confirmedCount,
      @Schema(nullable = true, description = "묶음의 최신 수집 결과에서 판독된 판매금액 합계") Long totalSaleAmount) {}

  public record FaxAuctionResultRow(
      String documentId,
      String originalPath,
      int version,
      int pageNumber,
      int rowNumber,
      String auctionNumber,
      String marketOriginal,
      String itemName,
      String grade,
      String memo,
      String effectiveItemName,
      String effectiveMemo,
      Long quantity,
      Long unitPrice,
      Long saleAmount,
      ReviewStatus status,
      List<String> reviewFields,
      List<String> checks,
      Long resultId,
      LocalDate shipmentDate,
      String quality) {}
}
