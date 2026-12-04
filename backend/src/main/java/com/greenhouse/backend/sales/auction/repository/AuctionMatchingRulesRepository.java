package com.greenhouse.backend.sales.auction.repository;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AuctionMatchingRulesRepository {
  private final JdbcClient jdbc;
  private final ObjectMapper mapper = new ObjectMapper();

  public AuctionMatchingRulesRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public AuctionMatchingRules current() {
    var json =
        jdbc.sql("SELECT rules::text FROM auction_matching_rules ORDER BY version DESC LIMIT 1")
            .query(String.class)
            .single();
    try {
      return mapper.readValue(json, AuctionMatchingRules.class);
    } catch (JsonProcessingException error) {
      throw new IllegalStateException("경매 매칭 규칙을 읽을 수 없습니다.", error);
    }
  }

  public boolean append(AuctionMatchingRules rules) {
    try {
      return jdbc.sql(
                  """
              INSERT INTO auction_matching_rules (version, rules)
              SELECT :version, CAST(:rules AS jsonb)
              WHERE (SELECT max(version) FROM auction_matching_rules) = :previousVersion
              ON CONFLICT (version) DO NOTHING
              """)
              .param("version", rules.version())
              .param("previousVersion", rules.version() - 1)
              .param("rules", mapper.writeValueAsString(rules))
              .update()
          == 1;
    } catch (JsonProcessingException error) {
      throw new IllegalStateException("경매 매칭 규칙을 기록할 수 없습니다.", error);
    }
  }
}
