package com.greenhouse.backend.sales.auction.repository;

import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation;
import com.greenhouse.backend.sales.auction.domain.AtAuctionObservation.Source;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class AtAuctionObservationRepository {

  private final NamedParameterJdbcTemplate jdbc;
  private final JdbcClient query;

  public record AuctionDay(long partnerId, LocalDate auctionDate) {}

  public List<AuctionDay> confirmedDays(LocalDate from, LocalDate through) {
    return query
        .sql(
            """
            SELECT DISTINCT partner_id, auction_date FROM auction_at_orchid_observations
             WHERE auction_date BETWEEN :from AND :through AND last_confirmed_at IS NOT NULL
             ORDER BY partner_id, auction_date
            """)
        .param("from", from)
        .param("through", through)
        .query(
            (rs, row) ->
                new AuctionDay(
                    rs.getLong("partner_id"), rs.getObject("auction_date", LocalDate.class)))
        .list();
  }

  public List<LocalDate> confirmedDates(long partnerId, LocalDate from, LocalDate through) {
    return query
        .sql(
            """
            SELECT DISTINCT auction_date FROM auction_at_orchid_observations
             WHERE partner_id = :partner AND auction_date BETWEEN :from AND :through
               AND last_confirmed_at IS NOT NULL
             ORDER BY auction_date
            """)
        .param("partner", partnerId)
        .param("from", from)
        .param("through", through)
        .query(LocalDate.class)
        .list();
  }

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
