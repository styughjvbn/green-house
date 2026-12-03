package com.greenhouse.backend.sales.auction.application.port.out;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.List;

public interface FaxAuctionResultSource {
  List<Document> documentsAfter(String cursor, int limit);

  boolean configured();

  record Document(String id, String path, int version, Instant finishedAt, JsonNode payload) {}

  class Unavailable extends RuntimeException {
    public Unavailable(Throwable cause) {
      super(cause);
    }
  }
}
