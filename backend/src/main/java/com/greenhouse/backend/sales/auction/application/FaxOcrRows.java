package com.greenhouse.backend.sales.auction.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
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
      for (var table : page.path("tables")) {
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
              && !contains(review, "shipmentDate")) {
            review.add("shipmentDate");
          }
          rows.add(row);
        }
      }
    }
    return rows;
  }

  private static boolean contains(JsonNode values, String field) {
    for (var value : values) if (value.asText().equals(field)) return true;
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
