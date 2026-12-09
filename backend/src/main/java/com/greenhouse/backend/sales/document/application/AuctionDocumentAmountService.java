package com.greenhouse.backend.sales.document.application;

import com.greenhouse.backend.common.exception.NotFoundException;
import com.greenhouse.backend.sales.api.document.SalesType;
import com.greenhouse.backend.sales.document.api.AuctionDocumentAmountApi;
import com.greenhouse.backend.sales.document.domain.SalesSlipItem;
import com.greenhouse.backend.sales.document.repository.SalesSlipRepository;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class AuctionDocumentAmountService implements AuctionDocumentAmountApi {
  private final SalesSlipRepository documents;
  private final SalesSlipAggregateLoader loader;

  @Override
  @Transactional(readOnly = true)
  public Map<Long, Long> findDocumentIdsByShipmentIds(List<Long> shipmentIds) {
    return documents.findAuctionDocumentsByShipmentIds(shipmentIds).stream()
        .collect(
            Collectors.toMap(
                SalesSlipRepository.AuctionDocumentIdRow::getShipmentId,
                SalesSlipRepository.AuctionDocumentIdRow::getDocumentId));
  }

  @Override
  public Optional<Target> lockForLot(Long lotId) {
    return documents
        .findAuctionDocumentIdByLotId(lotId)
        .map(
            id -> {
              var target = lockDocument(id);
              if (!target.lotIds().contains(lotId))
                throw new NotFoundException("경매 전표에 연결된 출하 품목을 찾을 수 없습니다.");
              return target;
            });
  }

  @Override
  public List<Target> lockForLots(List<Long> lotIds) {
    var targets =
        documents.findAuctionDocumentIdsByLotIds(lotIds).stream().map(this::lockDocument).toList();
    var linked =
        targets.stream().flatMap(target -> target.lotIds().stream()).collect(Collectors.toSet());
    if (!linked.containsAll(lotIds)) throw new NotFoundException("경매 전표에 연결된 출하 품목을 찾을 수 없습니다.");
    return targets;
  }

  private Target lockDocument(Long id) {
    var document = loader.getForUpdate(id);
    if (document.getSalesType() != SalesType.AUCTION)
      throw new NotFoundException("경매 전표에 연결된 출하 품목을 찾을 수 없습니다.");
    var lotIds =
        document.getItems().stream()
            .map(SalesSlipItem::getAuctionShipmentLotId)
            .filter(Objects::nonNull)
            .distinct()
            .toList();
    return new Target(id, lotIds);
  }

  @Override
  public void updateGrossAmount(Long documentId, long grossAmount) {
    documents.findById(documentId).orElseThrow().applyAuctionGrossProjection(grossAmount);
  }
}
