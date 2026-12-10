package com.greenhouse.backend.sales.auction.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "sales.auction.round-failure.enabled", havingValue = "true")
@ConditionalOnExpression("!${app.demo.enabled:false}")
@EnableConfigurationProperties(AuctionRoundFailureInferenceConfiguration.Settings.class)
class AuctionRoundFailureInferenceConfiguration {

  @Bean(defaultCandidate = false)
  ThreadPoolTaskScheduler auctionRoundFailureScheduler() {
    var scheduler = new ThreadPoolTaskScheduler();
    scheduler.setThreadNamePrefix("auction-round-failure-");
    return scheduler;
  }

  @Bean
  AuctionRoundFailureInferenceJob auctionRoundFailureInferenceJob(
      AuctionRoundFailureInferenceService inference, Settings settings) {
    return new AuctionRoundFailureInferenceJob(inference, settings.maxRounds());
  }

  /** One round limit for every auction house. */
  @ConfigurationProperties("sales.auction.round-failure")
  record Settings(@DefaultValue("6") int maxRounds) {
    Settings {
      if (maxRounds < 1) throw new IllegalArgumentException("Configure a positive max-rounds");
    }
  }
}
