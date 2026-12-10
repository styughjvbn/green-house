package com.greenhouse.backend.sales.auction.application;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "sales.auction.round-failure.enabled", havingValue = "true")
@ConditionalOnExpression("!${app.demo.enabled:false}")
class AuctionRoundFailureInferenceConfiguration {

  @Bean(defaultCandidate = false)
  ThreadPoolTaskScheduler auctionRoundFailureScheduler() {
    var scheduler = new ThreadPoolTaskScheduler();
    scheduler.setThreadNamePrefix("auction-round-failure-");
    return scheduler;
  }

  @Bean
  AuctionRoundFailureInferenceJob auctionRoundFailureInferenceJob(
      AuctionRoundFailureInferenceService inference, AuctionMatchingRulesService rules) {
    return new AuctionRoundFailureInferenceJob(inference, rules);
  }
}
