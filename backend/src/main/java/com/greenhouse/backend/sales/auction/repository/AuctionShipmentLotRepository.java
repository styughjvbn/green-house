package com.greenhouse.backend.sales.auction.repository;

import com.greenhouse.backend.sales.auction.domain.AuctionLotStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuctionShipmentLotRepository
    extends JpaRepository<AuctionShipmentLot, Long>, AuctionShipmentLotRepositoryCustom {

  @Query(
      """
      select lot.id as id, lot.currentStatus as currentStatus,
             lot.soldQuantity as soldQuantity, lot.waitingQuantity as waitingQuantity,
             lot.returnedQuantity as returnedQuantity
      from AuctionShipmentLot lot where lot.id in :ids
      """)
  List<LotSummaryRow> findSummariesByIdIn(@Param("ids") Collection<Long> ids);

  interface LotSummaryRow {
    Long getId();

    AuctionLotStatus getCurrentStatus();

    Integer getSoldQuantity();

    Integer getWaitingQuantity();

    Integer getReturnedQuantity();
  }

  @Query(
      """
      select lot.id as lotId, lot.shipment.id as shipmentId from AuctionShipmentLot lot
      where lot.shipment.id in :shipmentIds
      """)
  List<LotShipmentIdRow> findLotShipmentIds(@Param("shipmentIds") Collection<Long> shipmentIds);

  interface LotShipmentIdRow {
    Long getLotId();

    Long getShipmentId();
  }

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query(
      "select lot from AuctionShipmentLot lot where lot.shipment.id = :shipmentId order by lot.id")
  List<AuctionShipmentLot> findAllForUpdateByShipmentId(@Param("shipmentId") Long shipmentId);

  @Query(
      """
			select distinct lot.shipment.id from AuctionShipmentLot lot
			where lot.shipment.id in :shipmentIds
			  and (lot.currentStatus <> :waitingStatus
			       or lot.soldQuantity <> 0
			       or lot.returnedQuantity <> 0
			       or exists (
			         select attempt.id from AuctionAttempt attempt
			         where attempt.shipmentLot = lot
			           and (attempt.resultLines is empty
			                or exists (
			                  select line.id from AuctionResultLine line
			                  where line.auctionAttempt = attempt
			                    and (line.inferredFailureInitialQuantity is null
			                         or line.inferredFailureConfirmedAt is not null
			                         or line.quantity > 0))))
			       or lot.statusHistory is not empty)
			""")
  List<Long> findNonCancelableShipmentIds(
      @Param("shipmentIds") Collection<Long> shipmentIds,
      @Param("waitingStatus") AuctionLotStatus waitingStatus);

  @EntityGraph(attributePaths = {"shipment"})
  @Query(
      """
      select lot from AuctionShipmentLot lot join lot.shipment shipment
      where shipment.auctionHouseId in :partners
        and shipment.shipmentDate between :from and :to
        and lot.waitingQuantity > 0
      order by shipment.shipmentDate desc, lot.id
      """)
  List<AuctionShipmentLot> findCollectedCandidates(
      @Param("partners") Collection<Long> partners,
      @Param("from") LocalDate from,
      @Param("to") LocalDate to,
      Pageable page);

  @EntityGraph(attributePaths = {"shipment"})
  @Query(
      """
      select lot from AuctionShipmentLot lot join lot.shipment shipment
      where shipment.auctionHouseId = :partnerId and shipment.shipmentDate between :from and :to
      order by shipment.shipmentDate, shipment.id, lot.id
      """)
  List<AuctionShipmentLot> findWorkspaceLots(
      long partnerId, LocalDate from, LocalDate to, Pageable page);

  @EntityGraph(attributePaths = {"shipment"})
  @Query(
      """
      select lot from AuctionShipmentLot lot join lot.shipment shipment
      where shipment.id in :shipmentIds order by shipment.shipmentDate, shipment.id, lot.id
      """)
  List<AuctionShipmentLot> findWorkspaceLotsByShipments(List<Long> shipmentIds, Pageable page);

  @Query(
      """
      select lot.id from AuctionShipmentLot lot join lot.shipment shipment
      where shipment.auctionHouseId = :partnerId
        and shipment.shipmentDate >= :from and shipment.shipmentDate < :before
        and lot.currentStatus <> com.greenhouse.backend.sales.auction.domain.AuctionLotStatus.CANCELLED
      order by lot.id
      """)
  List<Long> findRoundLotIds(long partnerId, LocalDate from, LocalDate before, Pageable page);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select lot from AuctionShipmentLot lot where lot.id in :ids order by lot.id")
  List<AuctionShipmentLot> lockRoundLots(Collection<Long> ids);

  @Query(
      """
      select distinct lot from AuctionShipmentLot lot
        join fetch lot.shipment left join fetch lot.attempts
      where lot.id in :ids order by lot.id
      """)
  List<AuctionShipmentLot> findRoundLotsWithAttempts(Collection<Long> ids);

  @EntityGraph(attributePaths = {"shipment"})
  List<AuctionShipmentLot> findAllByOrderByIdDesc();

  @EntityGraph(attributePaths = {"shipment"})
  Optional<AuctionShipmentLot> findWithDetailsById(Long id);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  // Lock only the lot root; a shipment fetch graph would also introduce parent row locks.
  @Query("select lot from AuctionShipmentLot lot where lot.id = :id")
  Optional<AuctionShipmentLot> findForUpdateById(@Param("id") Long id);
}
