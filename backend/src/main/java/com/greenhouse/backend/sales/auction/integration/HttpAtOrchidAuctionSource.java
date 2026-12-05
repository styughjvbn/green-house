package com.greenhouse.backend.sales.auction.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

@Component
public class HttpAtOrchidAuctionSource implements AtOrchidAuctionSource {

  private static final String BASE = "https://flower.at.or.kr";
  private static final String STATISTICS = "/haa00_new/selectMultiAuctionList.json";
  private static final String REALTIME = "/real/getRealData1.json";
  private static final String ORCHID = "3";
  private final HttpClient client;
  private final ObjectMapper mapper = new ObjectMapper();

  public HttpAtOrchidAuctionSource() {
    this(
        HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(4))
            .build());
  }

  HttpAtOrchidAuctionSource(HttpClient client) {
    this.client = client;
  }

  @Override
  public Map<LocalDate, Long> dailyQuantities(Market market, LocalDate from, LocalDate through) {
    String code = marketCode(market);
    var rows =
        fetch(
            STATISTICS,
            "/haa00_new/haa00_new.do",
            Map.of(
                "type",
                "day",
                "gubn[]",
                "1",
                "searchStrDate",
                from.toString(),
                "searchEndDate",
                through.toString(),
                "flower[]",
                ORCHID,
                "market[]",
                code));
    var quantities = new HashMap<LocalDate, Long>();
    try {
      for (var row : rows) {
        // Only detail rows carry a date and market. The subtotal repeats their quantity.
        if (!"0".equals(requiredText(row, "DANCD"))
            || !code.equals(requiredText(row, "CMPCD"))
            || !ORCHID.equals(requiredText(row, "FLOWERGUBN"))) continue;
        var date = LocalDate.parse(requiredText(row, "SALEDATE"));
        if (date.isBefore(from) || date.isAfter(through)) continue;
        long quantity = requiredNumber(row, "TOTQTY");
        if (quantity > 0) quantities.merge(date, quantity, Math::addExact);
      }
    } catch (DateTimeParseException | ArithmeticException exception) {
      throw new Unavailable("Invalid aT statistics row", exception);
    }
    return Map.copyOf(quantities);
  }

  @Override
  public boolean hasRealtimeSale(Market market, LocalDate date) {
    String code = marketCode(market);
    String day = date.format(DateTimeFormatter.BASIC_ISO_DATE);
    var rows =
        fetch(
            REALTIME,
            "/real/real2.do",
            Map.of(
                "cmpCd",
                code,
                "flowerCd",
                ORCHID,
                "searchSaleDate",
                day,
                "itemCd",
                "",
                "itemCd2",
                "",
                "sido",
                ""));
    for (var row : rows) {
      if (day.equals(requiredText(row, "SALEDATE"))
          && code.equals(requiredText(row, "CMPCD"))
          && ORCHID.equals(requiredText(row, "MEJANG"))
          && requiredNumber(row, "QTY") > 0
          && requiredNumber(row, "COST") > 0) return true;
    }
    return false;
  }

  private JsonNode fetch(String path, String page, Map<String, String> params) {
    // jqGrid loads the entire response and pages it locally.
    String form =
        params.entrySet().stream()
            .map(entry -> encode(entry.getKey()) + "=" + encode(entry.getValue()))
            .collect(Collectors.joining("&", "rows=15&page=1&sidx=&sord=asc&", ""));
    var request =
        HttpRequest.newBuilder(URI.create(BASE + path))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
            .header("Accept", "application/json, text/javascript, */*; q=0.01")
            .header("Accept-Language", "ko-KR,ko;q=0.9")
            .header("Origin", BASE)
            .header("Referer", BASE + page)
            .header("User-Agent", "Mozilla/5.0")
            .header("X-Requested-With", "XMLHttpRequest")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();
    try {
      var response =
          client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() != 200) {
        throw new Unavailable(path + " returned HTTP " + response.statusCode());
      }
      var payload = mapper.readTree(response.body());
      var rows = payload == null ? null : payload.get("list");
      if (rows == null || !rows.isArray())
        throw new Unavailable(path + " returned an invalid list");
      return rows;
    } catch (IOException exception) {
      throw new Unavailable(path + " lookup failed", exception);
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new Unavailable(path + " lookup interrupted", exception);
    }
  }

  private static String requiredText(JsonNode row, String field) {
    var value = row.path(field);
    if (!value.isTextual()) throw new Unavailable("Invalid aT field " + field);
    return value.textValue();
  }

  private static long requiredNumber(JsonNode row, String field) {
    var value = row.path(field);
    if (!value.isIntegralNumber() || !value.canConvertToLong()) {
      throw new Unavailable("Invalid aT field " + field);
    }
    return value.longValue();
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8);
  }

  private static String marketCode(Market market) {
    return switch (market) {
      case GOYANG -> "7368200686";
      case BUSAN -> "1508500020";
      case YANGJAE -> "0000000001";
      case EUMSEONG -> "3848200087";
    };
  }
}
