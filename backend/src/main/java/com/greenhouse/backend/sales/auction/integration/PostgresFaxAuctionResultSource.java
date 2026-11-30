package com.greenhouse.backend.sales.auction.integration;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.greenhouse.backend.sales.auction.application.port.out.FaxAuctionResultSource;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Properties;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.stereotype.Repository;

@Repository
public class PostgresFaxAuctionResultSource implements FaxAuctionResultSource {

  private final NamedParameterJdbcTemplate jdbc;
  private final ObjectMapper mapper = new ObjectMapper();

  public PostgresFaxAuctionResultSource(
      @Value("${sales.auction.fax.jdbc-url:}") String url,
      @Value("${sales.auction.fax.username:}") String username,
      @Value("${sales.auction.fax.password:}") String password,
      @Value("${app.demo.enabled:false}") boolean demo) {
    if (url.isBlank() || demo) {
      jdbc = null;
      return;
    }
    var properties = new Properties();
    properties.setProperty("connectTimeout", "3");
    var source = new DriverManagerDataSource(url, username, password);
    source.setConnectionProperties(properties);
    var template = new JdbcTemplate(source);
    template.setQueryTimeout(5);
    jdbc = new NamedParameterJdbcTemplate(template);
  }

  @Override
  public boolean configured() {
    return jdbc != null;
  }

  @Override
  public List<Document> documentsAfter(String cursor, int limit) {
    if (jdbc == null) return List.of();
    try {
      return jdbc.query(
          """
          SELECT document_id, original_path, version, finished_at, result
            FROM fax_ingest.fax_ocr_latest
           WHERE document_id > :cursor AND result ->> 'schemaVersion' IN ('2', '3')
           ORDER BY document_id LIMIT :limit
          """,
          new MapSqlParameterSource("cursor", cursor).addValue("limit", limit),
          (rs, index) -> {
            try {
              return new Document(
                  rs.getString("document_id"),
                  rs.getString("original_path"),
                  rs.getInt("version"),
                  rs.getObject("finished_at", OffsetDateTime.class).toInstant(),
                  mapper.readTree(rs.getString("result")));
            } catch (JsonProcessingException exception) {
              throw new SQLException("Invalid fax document", exception);
            }
          });
    } catch (DataAccessException exception) {
      throw new Unavailable(exception);
    }
  }
}
