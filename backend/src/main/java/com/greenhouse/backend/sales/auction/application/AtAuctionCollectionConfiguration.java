package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.api.partner.BusinessPartnerQueryApi;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource;
import com.greenhouse.backend.sales.auction.application.port.out.AtOrchidAuctionSource.Market;
import java.time.Clock;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "sales.auction.at.enabled", havingValue = "true")
@ConditionalOnExpression("!${app.demo.enabled:false}")
@EnableConfigurationProperties(AtAuctionCollectionConfiguration.Settings.class)
class AtAuctionCollectionConfiguration {

  @Bean(defaultCandidate = false)
  ThreadPoolTaskScheduler atAuctionScheduler() {
    var scheduler = new ThreadPoolTaskScheduler();
    scheduler.setThreadNamePrefix("at-auction-");
    return scheduler;
  }

  @Bean
  AtAuctionCollectionJob atAuctionCollectionJob(
      AtOrchidAuctionSource source,
      BusinessPartnerQueryApi partners,
      AtAuctionObservationService observations,
      Clock clock,
      Settings settings) {
    return new AtAuctionCollectionJob(source, partners, observations, clock, settings.partnerIds());
  }

  @ConfigurationProperties("sales.auction.at")
  record Settings(Map<Market, Long> partnerIds) {
    Settings {
      var configured = new EnumMap<Market, Long>(Market.class);
      if (partnerIds != null) {
        partnerIds.forEach(
            (market, id) -> {
              if (id < 0) throw new IllegalArgumentException("Invalid aT partner ID for " + market);
              if (id > 0) configured.put(market, id);
            });
      }
      if (configured.isEmpty() || new HashSet<>(configured.values()).size() != configured.size()) {
        throw new IllegalArgumentException(
            "Configure distinct partner IDs for aT auction collection");
      }
      partnerIds = Map.copyOf(configured);
    }
  }
}
