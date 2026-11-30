package com.greenhouse.backend.sales.auction.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import org.junit.jupiter.api.Test;

class FaxOcrRowsTest {
  @Test
  void projectsV3InTableOrderAndKeepsOriginalCells() throws Exception {
    var input =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":3,"receivedAt":"2026-10-26T01:00:00Z","shipmentDate":"2026-10-25",
         "issues":["market_unconfirmed"],"pages":[
          {"page":1,"market":{"state":"value","raw":"음성"},"tables":[
           {"table":1,"columns":[{"label":"순번","field":"sequenceNumber"},
             {"label":"품명","field":"itemName"},{"label":"품질","field":"quality"},
             {"label":"등급","field":"grade"},{"label":"금액","field":"saleAmount"},
             {"label":"메모","field":"memo"},{"label":"출하일","field":"shipmentDate"}],
            "rows":[
              {"row":1,"cells":[{"state":"value","raw":"1"},{"state":"value","raw":"퍼플/02"},
                {"state":"value","raw":"2송이"},{"state":"blank","raw":null},
                {"state":"value","raw":"0원"},{"state":"value","raw":"CA15"},
                {"state":"value","raw":"2026.10.24"}]},
              {"row":2,"cells":[{"state":"value","raw":"2"},{"state":"value","raw":"퍼플/02"},
                {"state":"value","raw":"2송이"},{"state":"blank","raw":null},
                {"state":"unreadable","raw":"?원"},{"state":"blank","raw":null},
                {"state":"unreadable","raw":"?일"}]}]},
           {"table":2,"columns":[{"field":"sequenceNumber"},{"field":"itemName"},{"field":"memo"}],
            "rows":[{"row":1,"cells":[{"state":"value","raw":"3"},
              {"state":"value","raw":"퍼플/02"},{"state":"blank","raw":null}]}]}]}]}
        """);
    var rows = FaxOcrRows.project(input);
    assertThat(rows).hasSize(3);
    var first = rows.get(0);
    var second = rows.get(1);
    assertThat(first.path("itemName").asText()).isEqualTo("퍼플/02");
    assertThat(first.path("quality").asText()).isEqualTo("2송이");
    assertThat(first.path("grade").isNull()).isTrue();
    assertThat(first.path("saleAmount").longValue()).isZero();
    assertThat(first.path("shipmentDate").asText()).isEqualTo("2026-10-24");
    assertThat(first.path("receivedAt").asText()).isEqualTo("2026-10-26T01:00:00Z");
    assertThat(first.path("checks").get(0).asText()).isEqualTo("market_unconfirmed");
    assertThat(second.path("saleAmount").isNull()).isTrue();
    assertThat(second.path("cells").get(4).path("raw").asText()).isEqualTo("?원");
    assertThat(second.path("shipmentDate").isNull()).isTrue();
    assertThat(second.path("inheritedMemo").asText()).isEqualTo("CA15");
    assertThat(second.path("memoSource").path("row").asInt()).isEqualTo(1);
    assertThat(rows.getLast().path("inheritedMemo").isMissingNode()).isTrue();
    assertThat(rows.getLast().path("row").asInt()).isEqualTo(3);
    assertThat(rows.getLast().path("rowInTable").asInt()).isEqualTo(1);
  }

  @Test
  void carriesEumseongMemoUsingSourceOrderWhenPrintedSequenceIsMissing() throws Exception {
    String payload =
        """
        {"schemaVersion":3,"market":"%s","pages":[{"page":1,"tables":[
          {"table":1,"columns":[{"field":"sequenceNumber"},{"field":"itemName"},{"field":"memo"}],
           "rows":[
             {"row":1,"cells":[{"state":"blank"},{"state":"value","raw":"미니퍼플"},
               {"state":"value","raw":"CA15"}]},
             {"row":2,"cells":[{"state":"value","raw":"2"},{"state":"value","raw":"미니퍼플"},
               {"state":"blank"}]},
             {"row":3,"cells":[{"state":"value","raw":"4"},{"state":"value","raw":"미니퍼플"},
               {"state":"blank"}]}]}]}]}
        """;
    var mapper = new ObjectMapper();
    var eumseong = FaxOcrRows.project(mapper.readTree(payload.formatted("음성")));
    assertThat(eumseong.get(1).path("inheritedMemo").asText()).isEqualTo("CA15");
    assertThat(eumseong.get(1).path("memoSource").path("row").asInt()).isEqualTo(1);
    assertThat(eumseong.get(2).has("inheritedMemo")).isFalse();

    var yangjae = FaxOcrRows.project(mapper.readTree(payload.formatted("유통(양재)")));
    assertThat(yangjae.getFirst().path("memo").asText()).isEqualTo("CA15");
    assertThat(yangjae.get(1).has("inheritedMemo")).isFalse();
  }

  @Test
  void keepsUncertainHeaderShipmentForReviewUnlessRowHasItsOwnDate() throws Exception {
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":3,"pages":[{"page":1,
          "shipmentDate":{"state":"unreadable","raw":"?일"},
          "tables":[{"table":1,"columns":[{"field":"shipmentDate"}],"rows":[
            {"row":1,"cells":[{"state":"value","raw":"2026.10.24"}]},
            {"row":2,"cells":[{"state":"blank"}]}]}]}]}
        """);
    var rows = FaxOcrRows.project(payload);
    assertThat(rows.getFirst().path("shipmentDate").asText()).isEqualTo("2026-10-24");
    assertThat(rows.getFirst().path("reviewFields").isEmpty()).isTrue();
    assertThat(rows.getLast().path("shipmentDate").isNull()).isTrue();
    assertThat(rows.getLast().path("reviewFields").get(0).asText()).isEqualTo("shipmentDate");
  }

  @Test
  void restoresOnlyTheSupportedMissingHorizontalStrokes() {
    assertThat(CollectedAuctionNormalization.missingHorizontalStrokes("카들레아", "카틀레야")).isTrue();
    assertThat(CollectedAuctionNormalization.missingHorizontalStrokes("딘정힉", "단정학")).isTrue();
    assertThat(CollectedAuctionNormalization.missingHorizontalStrokes("딘정희", "단정학")).isFalse();
    assertThat(CollectedAuctionNormalization.missingHorizontalStrokes("카틀레야", "카틀레아")).isFalse();
  }
}
