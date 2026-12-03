package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.auction.application.port.out.FaxAuctionResultSource;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
@Slf4j
public class CollectedAuctionImportJob {

  private static final int BATCH = 100;
  private final FaxAuctionResultSource source;
  private final CollectedAuctionImportService importer;
  private String cursor = "";

  @Scheduled(fixedDelayString = "${sales.auction.fax.import-delay-ms:30000}")
  public synchronized void collect() {
    if (!source.configured()) return;
    try {
      var documents = source.documentsAfter(cursor, BATCH);
      for (var document : documents) {
        importer.store(document);
        cursor = document.id();
      }
      if (documents.size() < BATCH) cursor = "";
    } catch (FaxAuctionResultSource.Unavailable e) {
      log.warn("팩스 OCR 조회에 실패했습니다. 다음 주기에 다시 시도합니다.");
    }
  }
}
