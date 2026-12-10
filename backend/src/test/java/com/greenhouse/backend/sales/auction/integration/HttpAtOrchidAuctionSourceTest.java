package com.greenhouse.backend.sales.auction.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Market;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Unavailable;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class HttpAtOrchidAuctionSourceTest {

  private static final LocalDate AUCTION = LocalDate.of(2026, 12, 2);
  private final HttpClient client = mock(HttpClient.class);
  private final HttpAtOrchidAuctionSource source = new HttpAtOrchidAuctionSource(client);

  @Test
  void groupsOnlyOrchidDetailRowsForTheRequestedMarketAndDateRange() throws Exception {
    respond(
        200,
        """
        {"list":[
          {"DANCD":"1","CMPCD":null,"SALEDATE":null,"TOTQTY":120},
          {"DANCD":"0","CMPCD":"7368200686","SALEDATE":"2026-12-02","FLOWERGUBN":"3","TOTQTY":20},
          {"DANCD":"0","CMPCD":"7368200686","SALEDATE":"2026-12-02","FLOWERGUBN":"3","TOTQTY":10},
          {"DANCD":"0","CMPCD":"7368200686","SALEDATE":"2026-12-01","FLOWERGUBN":"3","TOTQTY":8},
          {"DANCD":"0","CMPCD":"7368200686","SALEDATE":"2026-12-03","FLOWERGUBN":"3","TOTQTY":99},
          {"DANCD":"0","CMPCD":"7368200686","SALEDATE":"2026-12-02","FLOWERGUBN":"2","TOTQTY":99},
          {"DANCD":"0","CMPCD":"3848200087","SALEDATE":"2026-12-02","FLOWERGUBN":"3","TOTQTY":99}
        ]}
        """);

    assertThat(source.dailyQuantities(Market.GOYANG, AUCTION.minusDays(6), AUCTION))
        .containsEntry(AUCTION, 30L)
        .containsEntry(AUCTION.minusDays(1), 8L)
        .hasSize(2);
    var request = ArgumentCaptor.forClass(HttpRequest.class);
    verify(client).send(request.capture(), any());
    assertThat(request.getValue().method()).isEqualTo("POST");
    assertThat(request.getValue().uri().getPath())
        .isEqualTo("/haa00_new/selectMultiAuctionList.json");
  }

  @Test
  void detectsOnlyPositiveRealtimeSalesForTheRequestedDate() throws Exception {
    respond(
        200,
        """
        {"list":[
          {"SALEDATE":"20261203","CMPCD":"0000000001","MEJANG":"3","QTY":30,"COST":500},
          {"SALEDATE":"20261202","CMPCD":"0000000001","MEJANG":"3","QTY":30,"COST":0}
        ]}
        """);
    assertThat(source.hasRealtimeSale(Market.YANGJAE, AUCTION)).isFalse();

    respond(
        200,
        """
        {"list":[{"SALEDATE":"20261202","CMPCD":"0000000001","MEJANG":"3","QTY":30,"COST":500}]}
        """);
    assertThat(source.hasRealtimeSale(Market.YANGJAE, AUCTION)).isTrue();
  }

  @Test
  void distinguishesEmptyResultsFromTransportOrPayloadFailures() throws Exception {
    respond(200, "{\"list\":[]}");
    assertThat(source.dailyQuantities(Market.GOYANG, AUCTION, AUCTION)).isEmpty();

    respond(503, "{\"list\":[]}");
    assertThatThrownBy(() -> source.dailyQuantities(Market.GOYANG, AUCTION, AUCTION))
        .isInstanceOf(Unavailable.class)
        .hasMessageContaining("503");

    respond(200, "{\"list\":[{}]}");
    assertThatThrownBy(() -> source.dailyQuantities(Market.GOYANG, AUCTION, AUCTION))
        .isInstanceOf(Unavailable.class)
        .hasMessageContaining("DANCD");
  }

  @SuppressWarnings("unchecked")
  private void respond(int status, String body) throws Exception {
    HttpResponse<String> response = mock(HttpResponse.class);
    when(response.statusCode()).thenReturn(status);
    when(response.body()).thenReturn(body);
    when(client.send(any(), any(HttpResponse.BodyHandler.class))).thenReturn(response);
  }
}
