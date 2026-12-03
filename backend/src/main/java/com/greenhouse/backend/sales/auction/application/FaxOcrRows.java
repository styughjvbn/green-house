package com.greenhouse.backend.sales.auction.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

final class FaxOcrRows {
  private static final Pattern DATE =
      Pattern.compile("(\\d{4})\\s*[-/.년]\\s*(\\d{1,2})\\s*[-/.월]\\s*(\\d{1,2})(?:\\s*[.일])?");
  private static final Pattern NUMBER = Pattern.compile("(?:\\d+|\\d{1,3}(?:,\\d{3})+)");
  private static final List<String> NUMERIC =
      List.of("sequenceNumber", "quantity", "unitPrice", "saleAmount");
  private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

  private FaxOcrRows() {}

  static List<JsonNode> project(JsonNode payload) {
    if (payload.path("schemaVersion").asInt() == 2) {
      var rows = new ArrayList<JsonNode>();
      payload.path("rows").forEach(rows::add);
      return rows;
    }
    if (payload.path("schemaVersion").asInt() != 3) return List.of();

    var rows = new ArrayList<JsonNode>();
    for (var page : payload.path("pages")) {
      int position = 0;
      String pageMarket = value(page.path("market"));
      boolean inheritMemos =
          "음성"
              .equals(
                  CollectedAuctionNormalization.market(
                      pageMarket == null ? text(payload.path("market")) : pageMarket));
      for (var table : page.path("tables")) {
        var projected = new ArrayList<ObjectNode>();
        for (var source : table.path("rows")) {
          var row = JSON.objectNode();
          row.put("page", page.path("page").asInt());
          row.put("row", ++position);
          row.put("table", table.path("table").asInt());
          row.put("rowInTable", source.path("row").asInt());
          row.set("columns", table.path("columns"));
          row.set("cells", source.path("cells"));
          row.set("receivedAt", payload.path("receivedAt"));
          var documentFields = row.putObject("documentReadings");
          for (var field :
              List.of("auctionDate", "market", "shipmentDate", "shipmentDateEvidence")) {
            documentFields.set(field, page.path(field));
          }
          var review = row.putArray("reviewFields");
          var checks = row.putArray("checks");
          source.path("checks").forEach(checks::add);
          for (var issue : payload.path("issues")) {
            if (List.of("auction_date_unconfirmed", "market_unconfirmed")
                .contains(issue.asText())) {
              checks.add(issue);
            }
          }
          var headerShipment = page.path("shipmentDate");
          var pageShipment = date(value(headerShipment));
          String commonShipment =
              pageShipment == null ? text(payload.path("shipmentDate")) : pageShipment.toString();
          boolean uncertainPageShipment =
              !page.path("shipmentDateEvidence").isEmpty()
                  || (pageShipment == null
                      && !headerShipment.isMissingNode()
                      && !"blank".equals(headerShipment.path("state").asText()));
          row.put("shipmentDate", uncertainPageShipment ? null : commonShipment);
          for (int index = 0; index < table.path("columns").size(); index++) {
            String field = table.path("columns").path(index).path("field").asText();
            if (field.isEmpty() || field.equals("other")) continue;
            var cell = source.path("cells").path(index);
            String raw = text(cell.path("raw"));
            if ("unreadable".equals(cell.path("state").asText())) review.add(field);
            if (NUMERIC.contains(field)) {
              row.put(field, number(value(cell)));
            } else if (field.equals("shipmentDate")) {
              if (!"blank".equals(cell.path("state").asText())) {
                LocalDate shipment = date(value(cell));
                row.put(field, shipment == null ? null : shipment.toString());
              }
            } else {
              row.put(field, raw);
            }
          }
          if (uncertainPageShipment
              && row.path("shipmentDate").isNull()
              && !flagged(row, "shipmentDate")) {
            review.add("shipmentDate");
          }
          projected.add(row);
        }
        addContext(projected, inheritMemos);
        rows.addAll(projected);
      }
    }
    return rows;
  }

  private static void addContext(List<ObjectNode> rows, boolean inheritMemos) {
    var nameEvidence = new HashMap<String, List<ObjectNode>>();
    for (var row : rows) {
      String name = name(row);
      if (!name.isEmpty())
        nameEvidence.computeIfAbsent(name, ignored -> new ArrayList<>()).add(row);
    }
    String previousName = "";
    ObjectNode previous = null;
    ObjectNode memoSource = null;
    for (int index = 0; index < rows.size(); index++) {
      var row = rows.get(index);
      Long sequence = sequence(row);
      String name = name(row);
      String reading = CollectedAuctionNormalization.nameKey(text(row.path("itemName")));
      if (sequence != null
          && !reading.isEmpty()
          && nameEvidence.getOrDefault(reading, List.of()).size() <= 1) {
        var candidates = new HashMap<String, ObjectNode>();
        for (int step : new int[] {-1, 1}) {
          int other = index + step;
          if (other < 0 || other >= rows.size()) continue;
          var neighbor = rows.get(other);
          var variant = name(neighbor);
          if (Objects.equals(sequence(neighbor), sequence + step)
              && CollectedAuctionNormalization.missingHorizontalStrokes(reading, variant)) {
            candidates.put(variant, neighbor);
          }
        }
        if (candidates.size() == 1) {
          var candidate = candidates.entrySet().iterator().next();
          row.put("itemNameCandidate", text(candidate.getValue().path("itemName")));
          var evidence = nameEvidence.get(candidate.getKey());
          row.put("itemNameCandidateRepeated", evidence.size() > 1);
          var sources = row.putArray("itemNameCandidateSources");
          evidence.forEach(source -> sources.add(location(source)));
        }
      }
      if (inheritMemos) {
        if (name.isEmpty()
            || !name.equals(previousName)
            || !followsInTable(previous, row)
            || flagged(row, "memo")) memoSource = null;
        if (!flagged(row, "memo") && text(row.path("memo")) != null) memoSource = row;
        if (memoSource != null && memoSource != row && "blank".equals(memoState(row))) {
          row.put("inheritedMemo", text(memoSource.path("memo")));
          row.set("memoSource", location(memoSource));
        }
      }
      previousName = name;
      previous = row;
    }
  }

  private static boolean followsInTable(JsonNode previous, JsonNode row) {
    if (previous == null
        || previous.path("rowInTable").asInt() + 1 != row.path("rowInTable").asInt()) return false;
    Long before = sequence(previous);
    Long after = sequence(row);
    return before == null || after == null || after == before + 1;
  }

  private static ObjectNode location(JsonNode row) {
    return JSON.objectNode()
        .setAll(
            Map.of(
                "page",
                row.path("page"),
                "table",
                row.path("table"),
                "row",
                row.path("rowInTable")));
  }

  private static String memoState(JsonNode row) {
    for (int index = 0; index < row.path("columns").size(); index++) {
      if (row.path("columns").path(index).path("field").asText().equals("memo")) {
        return row.path("cells").path(index).path("state").asText();
      }
    }
    return "";
  }

  private static String name(JsonNode row) {
    return flagged(row, "itemName")
        ? ""
        : CollectedAuctionNormalization.nameKey(text(row.path("itemName")));
  }

  private static Long sequence(JsonNode row) {
    return flagged(row, "sequenceNumber") || !row.path("sequenceNumber").isIntegralNumber()
        ? null
        : row.path("sequenceNumber").longValue();
  }

  private static boolean flagged(JsonNode row, String field) {
    for (var flag : row.path("reviewFields")) if (flag.asText().equals(field)) return true;
    return false;
  }

  private static String value(JsonNode cell) {
    return "value".equals(cell.path("state").asText()) ? text(cell.path("raw")) : null;
  }

  private static String text(JsonNode node) {
    return node.isTextual() && !node.asText().isBlank() ? node.asText() : null;
  }

  private static String normalized(String raw) {
    return Normalizer.normalize(raw, Normalizer.Form.NFKC).trim();
  }

  private static Long number(String raw) {
    if (raw == null) return null;
    String value = normalized(raw).replaceFirst("\\s*원$", "");
    if (!NUMBER.matcher(value).matches()) return null;
    try {
      return Long.valueOf(value.replace(",", ""));
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  private static LocalDate date(String raw) {
    if (raw == null) return null;
    var parts = DATE.matcher(normalized(raw));
    if (!parts.matches()) return null;
    try {
      return LocalDate.parse(
          "%s-%02d-%02d"
              .formatted(
                  parts.group(1),
                  Integer.parseInt(parts.group(2)),
                  Integer.parseInt(parts.group(3))));
    } catch (DateTimeParseException ignored) {
      return null;
    }
  }
}
