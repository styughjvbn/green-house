package com.greenhouse.backend.sales.auction.application.port.out;

public interface FaxOriginalImageSource {

  Page read(String documentId, String originalPath, int page);

  record Page(int pageCount, int width, int height, byte[] png) {}
}
