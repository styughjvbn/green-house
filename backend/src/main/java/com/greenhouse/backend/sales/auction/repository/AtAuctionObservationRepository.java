package com.greenhouse.backend.sales.auction.repository;

import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class AtAuctionObservationRepository {

  private final NamedParameterJdbcTemplate jdbc;

  public void upsert(
      long partnerId, Source source, Instant checkedAt, List<AtAuctionObservation> observations) {
    var timestamp = checkedAt.atOffset(ZoneOffset.UTC);
    var params =
        observations.stream()
            .map(
                observation ->
                    new MapSqlParameterSource()
                        .addValue("partner", partnerId)
                        .addValue("date", observation.auctionDate())
                        .addValue("source", source.name())
                        .addValue("checked", timestamp)
                        .addValue("confirmed", observation.confirmed() ? timestamp : null)
                        .addValue("quantity", observation.tradeQuantity()))
            .toArray(SqlParameterSource[]::new);
    jdbc.batchUpdate(
        """
        INSERT INTO auction_at_orchid_observations AS previous
          (partner_id, auction_date, source, last_checked_at, last_confirmed_at, trade_quantity)
        VALUES (:partner, :date, :source, :checked, :confirmed, :quantity)
        ON CONFLICT (partner_id, auction_date, source) DO UPDATE SET
          last_checked_at = GREATEST(previous.last_checked_at, excluded.last_checked_at),
          last_confirmed_at = GREATEST(previous.last_confirmed_at, excluded.last_confirmed_at),
          trade_quantity = CASE
            WHEN excluded.trade_quantity IS NOT NULL AND
              (previous.last_confirmed_at IS NULL OR excluded.last_confirmed_at >= previous.last_confirmed_at)
            THEN excluded.trade_quantity
            ELSE previous.trade_quantity
          END
        """,
        params);
  }
}
