package com.greenhouse.backend.sales.auction.domain;

import java.time.LocalDate;

public record AtAuctionObservation(LocalDate auctionDate, boolean confirmed, Long tradeQuantity) {
  public enum Source {
    STATISTICS,
    REALTIME
  }
}
