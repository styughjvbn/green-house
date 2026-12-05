package com.greenhouse.backend.sales.document.api;

import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Common query projection only; Auction result lines remain the amount source. */
public interface AuctionDocumentAmountApi {
  Map<Long, Long> findDocumentIdsByShipmentIds(List<Long> shipmentIds);

  Optional<Target> lockForLot(Long lotId);

  List<Target> lockForLots(List<Long> lotIds);

  void updateGrossAmount(Long documentId, long grossAmount);

  record Target(Long documentId, List<Long> lotIds) {
    public Target {
      lotIds = List.copyOf(lotIds);
    }
  }
}
