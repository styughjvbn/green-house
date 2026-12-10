package com.greenhouse.backend.sales.auction.repository;

import com.greenhouse.backend.sales.auction.domain.AuctionLotSearchCriteria;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface AuctionShipmentLotRepositoryCustom {

  Page<AuctionShipmentLot> search(AuctionLotSearchCriteria criteria, Pageable pageable);

  record ShipmentWindow(LocalDate from, LocalDate before) {}

  List<AuctionShipmentLot> findMatchingLots(
      long partnerId, List<ShipmentWindow> windows, int limit);

  AuctionTrackingSummaryProjection summarize();
}
