package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import com.greenhouse.backend.sales.auction.repository.AtAuctionObservationRepository;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AtAuctionObservationService {

  private final AtAuctionObservationRepository repository;

  @Transactional
  public void store(
      long partnerId, Source source, Instant checkedAt, List<AtAuctionObservation> observations) {
    repository.upsert(partnerId, source, checkedAt, observations);
  }
}
