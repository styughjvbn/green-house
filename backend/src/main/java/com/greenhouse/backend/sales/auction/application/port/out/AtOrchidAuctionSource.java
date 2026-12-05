package com.greenhouse.backend.sales.auction.application.port.out;

import java.time.LocalDate;
import java.util.Map;

public interface AtOrchidAuctionSource {

  Map<LocalDate, Long> dailyQuantities(Market market, LocalDate from, LocalDate through);

  boolean hasRealtimeSale(Market market, LocalDate date);

  enum Market {
    GOYANG,
    BUSAN,
    YANGJAE,
    EUMSEONG
  }

  class Unavailable extends RuntimeException {
    public Unavailable(String message) {
      super(message);
    }

    public Unavailable(String message, Throwable cause) {
      super(message, cause);
    }
  }
}
