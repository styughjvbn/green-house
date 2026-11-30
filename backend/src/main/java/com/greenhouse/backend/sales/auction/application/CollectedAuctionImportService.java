package com.greenhouse.backend.sales.auction.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.greenhouse.backend.sales.auction.application.port.out.FaxAuctionResultSource.Document;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionRow;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.Source;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.StreamSupport;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CollectedAuctionImportService {

  private final CollectedAuctionResultRepository repository;

  @Transactional
  public void store(Document document) {
    JsonNode payload = document.payload();
    var rows = FaxOcrRows.project(payload);
    boolean structured = payload.path("schemaVersion").asInt() == 3;
    String marketOriginal = text(payload, "market");
    String market = CollectedAuctionNormalization.market(marketOriginal);
    LocalDate auctionDate = date(payload, "auctionDate");
    LocalDate shipmentDate = date(payload, "shipmentDate");
    for (var sourceRow : rows) {
      int page = sourceRow.path("page").asInt();
      int position = sourceRow.path("row").asInt();
      if (page < 1 || position < 1) continue;

      if (!sourceRow.isObject()) continue;
      var checks = new ArrayList<>(strings(sourceRow, "checks"));
      if (sourceRow.path("memoNeedsReview").asBoolean()) checks.add("memo_unconfirmed");
      if (sourceRow.path("itemNameCorrection").isObject())
        checks.add("item_name_correction_unconfirmed");
      String auctionNumber = cleaned(text(sourceRow, "auctionNumber"));
      var row =
          new CollectedAuctionRow(
              auctionDate,
              structured || date(sourceRow, "shipmentDate") != null
                  ? date(sourceRow, "shipmentDate")
                  : shipmentDate,
              market,
              marketOriginal,
              auctionNumber,
              text(sourceRow, "itemName"),
              text(sourceRow, "grade"),
              text(sourceRow, "quality"),
              text(sourceRow, "memo"),
              number(sourceRow, "quantity"),
              number(sourceRow, "unitPrice"),
              number(sourceRow, "saleAmount"),
              strings(sourceRow, "reviewFields"),
              List.copyOf(checks));
      String key =
          row.hasBusinessIdentity()
              ? "auction:"
                  + auctionDate
                  + ":"
                  + market.length()
                  + ":"
                  + market
                  + ":"
                  + auctionNumber
              : "source:" + document.id() + ":" + page + ":" + position;
      repository.importRow(
          key,
          new Source(
              document.id(),
              document.path(),
              document.version(),
              page,
              position,
              document.finishedAt()),
          row,
          sourceRow);
    }
  }

  private static String cleaned(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static String text(JsonNode node, String key) {
    var value = node.path(key);
    return value.isTextual() ? value.asText() : null;
  }

  private static Long number(JsonNode node, String key) {
    var value = node.path(key);
    return value.isIntegralNumber() && value.canConvertToLong() ? value.longValue() : null;
  }

  private static List<String> strings(JsonNode node, String key) {
    return StreamSupport.stream(node.path(key).spliterator(), false)
        .filter(JsonNode::isTextual)
        .map(JsonNode::asText)
        .toList();
  }

  private static LocalDate date(JsonNode node, String key) {
    String value = text(node, key);
    if (value == null) return null;
    try {
      return LocalDate.parse(value);
    } catch (DateTimeParseException ignored) {
      return null;
    }
  }
}
