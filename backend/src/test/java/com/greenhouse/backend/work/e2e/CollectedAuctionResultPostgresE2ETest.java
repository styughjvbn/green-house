package com.greenhouse.backend.work.e2e;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.farm.variety.domain.Variety;
import com.greenhouse.backend.farm.variety.repository.VarietyRepository;
import com.greenhouse.backend.sales.api.document.SalesType;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService.MarketSettings;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService.MemoRule;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingRulesService.UpdateRules;
import com.greenhouse.backend.sales.auction.application.AuctionMatchingWorkspaceService;
import com.greenhouse.backend.sales.auction.application.AuctionRoundFailureInferenceService;
import com.greenhouse.backend.sales.auction.application.AuctionRoundFailureInferenceService.Round;
import com.greenhouse.backend.sales.auction.application.AuctionShipmentLifecycleService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionAutoMatchService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionImportService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.CollectedAuctionAllocation;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.ConfirmCollectedAuctionResult;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.ConfirmMatchingWorkspace;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.CorrectCollectedAuctionResult;
import com.greenhouse.backend.sales.auction.application.CollectedAuctionReviewService.MatchingResultSelection;
import com.greenhouse.backend.sales.auction.application.MatchingSelectionReason;
import com.greenhouse.backend.sales.auction.application.port.out.FaxAuctionResultSource.Document;
import com.greenhouse.backend.sales.auction.domain.AuctionLotStatus;
import com.greenhouse.backend.sales.auction.domain.AuctionShipment;
import com.greenhouse.backend.sales.auction.domain.AuctionShipmentLot;
import com.greenhouse.backend.sales.auction.domain.matching.AutomaticReviewReason;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepository;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentLotRepositoryCustom.ShipmentWindow;
import com.greenhouse.backend.sales.auction.repository.AuctionShipmentRepository;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository;
import com.greenhouse.backend.sales.document.application.SalesQueryService;
import com.greenhouse.backend.sales.document.domain.SalesSlip;
import com.greenhouse.backend.sales.document.domain.SalesSlipItem;
import com.greenhouse.backend.sales.document.repository.SalesSlipRepository;
import com.greenhouse.backend.sales.partner.domain.BusinessPartner;
import com.greenhouse.backend.sales.partner.repository.BusinessPartnerRepository;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

@Tag("work-e2e")
class CollectedAuctionResultPostgresE2ETest extends WorkE2ETestBase {
  private static final LocalDate AUCTION = LocalDate.of(2026, 6, 21);
  private static final LocalDate SHIPMENT = AUCTION.minusDays(1);
  @Autowired CollectedAuctionImportService imports;
  @Autowired CollectedAuctionAutoMatchService autoMatch;
  @Autowired AuctionMatchingRulesService matchingRules;
  @Autowired CollectedAuctionReviewService review;
  @Autowired AuctionMatchingWorkspaceService workspace;
  @Autowired AuctionRoundFailureInferenceService roundFailures;
  @Autowired CollectedAuctionResultRepository results;
  @Autowired AuctionShipmentRepository shipments;
  @Autowired AuctionShipmentLotRepository lots;
  @Autowired SalesSlipRepository slips;
  @Autowired SalesQueryService sales;
  @Autowired BusinessPartnerRepository partners;
  @Autowired JdbcTemplate jdbc;
  @Autowired VarietyRepository varieties;
  @Autowired PostgresE2eReset reset;
  @Autowired AuctionShipmentLifecycleService lifecycle;

  @BeforeEach
  void clearFixture() {
    reset.reset();
  }

  @Test
  void infersOnlyUnknownQuantitiesWithoutChangingLotStatus() throws Exception {
    long eumseong = auctionHouse("음성");
    long soldLot = shipment(eumseong, 10).lot();
    long noSale = shipment(eumseong, 7, "2송이", "핑크러브").lot();
    long otherHouse = shipment(auctionHouse("유통(양재)"), 10).lot();
    confirmRoundSale(importRoundSale(AUCTION, "241-10", 6), soldLot, 6);
    var round = new Round(eumseong, AUCTION, SHIPMENT);

    assertThat(roundFailures.infer(round)).isEqualTo(2);
    assertThat(roundFailures.infer(round)).isZero();
    assertThat(roundLines(soldLot)).containsExactly(4, 6);
    assertThat(roundLines(noSale)).containsExactly(7);
    assertThat(roundLines(otherHouse)).isEmpty();
    var unsold = lots.findById(noSale).orElseThrow();
    assertThat(unsold.getCurrentStatus()).isEqualTo(AuctionLotStatus.WAITING);
    assertThat(unsold.getWaitingQuantity()).isEqualTo(7);
    assertThat(lots.findById(soldLot).orElseThrow().getCurrentStatus())
        .isEqualTo(AuctionLotStatus.PARTIALLY_SOLD);

    confirmRoundSale(importRoundSale(AUCTION, "241-11", 4), soldLot, 4);
    assertThat(roundLines(soldLot)).containsExactly(0, 6, 4);
    assertThat(roundFailures.infer(round)).isZero();
  }

  @Test
  void confirmsAnExistingFailureAndReconcilesLaterInferencesWhenASaleArrivesLate()
      throws Exception {
    long partner = auctionHouse("음성");
    long lot = shipment(partner, 10).lot();
    var second = AUCTION.plusDays(3);
    var third = AUCTION.plusDays(6);
    var fourth = AUCTION.plusDays(9);
    seedInferredFailures(lot, 10, AUCTION, second, third, fourth);

    var attempts = get("/api/auction-lots/" + lot).data().path("attempts");
    var firstResult = attempts.get(0).path("resultLines").get(0);
    long thirdLine = attempts.get(2).path("resultLines").get(0).path("id").asLong();
    assertThat(firstResult.path("failureConfirmationAllowed").asBoolean()).isTrue();
    var confirmPath =
        "/api/auction-lots/"
            + lot
            + "/results/"
            + firstResult.path("id").asLong()
            + "/confirm-failure";
    assertThat(post(confirmPath, "{\"quantity\":9}").status()).isEqualTo(409);
    var confirmed = post(confirmPath, "{\"quantity\":10}");
    assertThat(confirmed.status()).isEqualTo(200);
    var confirmedLine = confirmed.data().path("attempts").get(0).path("resultLines").get(0);
    assertThat(confirmedLine.path("failureConfirmationAllowed").asBoolean()).isFalse();
    assertThat(confirmedLine.path("inferredFailureConfirmedAt").asText()).isNotBlank();
    var retried = post(confirmPath, "{\"quantity\":10}");
    assertThat(retried.status()).isEqualTo(200);
    assertThat(retried.data().path("attempts").get(0).path("resultLines").get(0))
        .isEqualTo(confirmedLine);

    long lateSale = importRoundSale(second, "241-20", 10);
    confirmRoundSale(lateSale, lot, 10);

    assertThat(roundLines(lot)).containsExactly(10, 0, 10, 0, 0);
    var available = get("/api/auction-lots/" + lot).data().path("attempts");
    assertThat(available.size()).isEqualTo(2);
    assertThat(available.get(0).path("attemptStatus").asText()).isEqualTo("FAILED");
    assertThat(available.get(0).path("resultLines").get(0)).isEqualTo(confirmedLine);
    assertThat(available.get(1).path("auctionDate").asText()).isEqualTo(second.toString());
    assertThat(available.get(1).path("attemptNo").asInt()).isEqualTo(2);
    assertThat(available.get(1).path("attemptStatus").asText()).isEqualTo("SOLD");
    assertThat(
            jdbc.queryForList(
                """
                SELECT line.inferred_failure_initial_quantity
                  FROM auction_result_lines line JOIN auction_attempts attempt ON attempt.id = line.auction_attempt_id
                 WHERE attempt.shipment_lot_id = ? AND line.inferred_failure_initial_quantity IS NOT NULL
                 ORDER BY attempt.auction_date
                """,
                Integer.class,
                lot))
        .containsExactly(10, 10, 10, 10);
    assertThat(lots.findById(lot).orElseThrow().getWaitingQuantity()).isZero();
    assertThat(
            post(
                    "/api/auction-lots/" + lot + "/results/" + thirdLine + "/confirm-failure",
                    "{\"quantity\":10}")
                .status())
        .isEqualTo(409);
  }

  @Test
  void dismissesARoundTheLotWasNotOfferedAndRenumbersLaterRounds() throws Exception {
    long partner = auctionHouse("음성");
    long lot = shipment(partner, 10).lot();
    var second = AUCTION.plusDays(3);
    var third = AUCTION.plusDays(6);
    seedInferredFailures(lot, 10, AUCTION, second, third);
    var line =
        get("/api/auction-lots/" + lot).data().path("attempts").get(1).path("resultLines").get(0);
    assertThat(line.path("failureDismissalAllowed").asBoolean()).isTrue();
    var base = "/api/auction-lots/" + lot + "/results/" + line.path("id").asLong();

    assertThat(post(base + "/dismiss-failure", "{\"quantity\":9}").status()).isEqualTo(409);
    var dismissed = post(base + "/dismiss-failure", "{\"quantity\":10}");
    assertThat(dismissed.status()).isEqualTo(200);
    assertThat(post(base + "/dismiss-failure", "{\"quantity\":10}").status()).isEqualTo(200);
    assertThat(post(base + "/confirm-failure", "{\"quantity\":10}").status()).isEqualTo(409);

    var attempts = dismissed.data().path("attempts");
    assertThat(attempts.size()).isEqualTo(2);
    assertThat(attempts.get(0).path("auctionDate").asText()).isEqualTo(AUCTION.toString());
    assertThat(attempts.get(0).path("attemptNo").asInt()).isEqualTo(1);
    assertThat(attempts.get(1).path("auctionDate").asText()).isEqualTo(third.toString());
    assertThat(attempts.get(1).path("attemptNo").asInt()).isEqualTo(2);
    assertThat(dismissed.data().path("currentStatus").asText()).isEqualTo("WAITING");
    assertThat(
            jdbc.queryForMap(
                """
                SELECT quantity, inferred_failure_initial_quantity AS initial,
                       inferred_failure_dismissed_at IS NOT NULL AS dismissed
                FROM auction_result_lines WHERE id = ?
                """,
                line.path("id").asLong()))
        .containsEntry("quantity", 0)
        .containsEntry("initial", 10)
        .containsEntry("dismissed", true);

    // A later sale reconciles the other inferences but never revives the dismissed round.
    confirmRoundSale(importRoundSale(AUCTION, "241-50", 4), lot, 4);
    assertThat(roundLines(lot)).containsExactly(6, 4, 0, 6);
  }

  @Test
  void cancellingEveryInferenceReopensSlipCancellationAndQuantityAdjustment() throws Exception {
    long partner = auctionHouse("음성");
    var shipment = shipment(partner, 10);
    long lot = shipment.lot();
    seedInferredFailures(lot, 10, AUCTION, AUCTION.plusDays(3));
    long shipmentId =
        jdbc.queryForObject(
            "SELECT shipment_id FROM auction_shipment_lots WHERE id = ?", Long.class, lot);
    assertThat(lifecycle.findNonCancelableShipmentIds(List.of(shipmentId))).isNotEmpty();
    assertThat(get("/api/auction-lots/" + lot).data().path("quantityAdjustmentAllowed").asBoolean())
        .isFalse();

    var detail = get("/api/auction-lots/" + lot).data();
    for (var attempt : detail.path("attempts")) {
      var line = attempt.path("resultLines").get(0);
      var path =
          "/api/auction-lots/" + lot + "/results/" + line.path("id").asLong() + "/dismiss-failure";
      assertThat(post(path, "{\"quantity\":10}").status()).isEqualTo(200);
    }

    assertThat(lifecycle.findNonCancelableShipmentIds(List.of(shipmentId))).isEmpty();
    assertThat(get("/api/auction-lots/" + lot).data().path("quantityAdjustmentAllowed").asBoolean())
        .isTrue();
  }

  @Test
  void confirmingAnInferredFailureMovesAnUnsoldLotToReauction() throws Exception {
    long partner = auctionHouse("음성");
    long lot = shipment(partner, 10).lot();
    seedInferredFailures(lot, 10, AUCTION);
    var line =
        get("/api/auction-lots/" + lot).data().path("attempts").get(0).path("resultLines").get(0);
    var confirmed =
        post(
            "/api/auction-lots/"
                + lot
                + "/results/"
                + line.path("id").asLong()
                + "/confirm-failure",
            "{\"quantity\":10}");

    assertThat(confirmed.status()).isEqualTo(200);
    assertThat(confirmed.data().path("currentStatus").asText()).isEqualTo("REAUCTION_WAITING");
    assertThat(
            jdbc.queryForObject(
                "SELECT reason FROM auction_lot_status_history WHERE shipment_lot_id = ?",
                String.class,
                lot))
        .isEqualTo("유찰 추정 확인");
  }

  @Test
  void keepsOnlyTheUnsoldBalanceInLaterInferredFailures() throws Exception {
    long partner = auctionHouse("음성");
    long lot = shipment(partner, 10).lot();
    seedInferredFailures(lot, 10, AUCTION, AUCTION.plusDays(3), AUCTION.plusDays(6));
    confirmRoundSale(importRoundSale(AUCTION.plusDays(3), "241-25", 6), lot, 6);

    assertThat(roundLines(lot)).containsExactly(10, 4, 6, 4);
    assertThat(lots.findById(lot).orElseThrow().getWaitingQuantity()).isEqualTo(4);
    var laterLine =
        get("/api/auction-lots/" + lot).data().path("attempts").get(2).path("resultLines").get(0);
    assertThat(laterLine.path("failureConfirmationAllowed").asBoolean()).isTrue();
    var path =
        "/api/auction-lots/"
            + lot
            + "/results/"
            + laterLine.path("id").asLong()
            + "/confirm-failure";
    assertThat(post(path, "{\"quantity\":10}").status()).isEqualTo(409);
    assertThat(post(path, "{\"quantity\":4}").status()).isEqualTo(200);
  }

  @Test
  void rejectsALateSaleThatContradictsAConfirmedLaterFailure() throws Exception {
    long partner = auctionHouse("음성");
    long lot = shipment(partner, 10).lot();
    var later = AUCTION.plusDays(3);
    seedInferredFailures(lot, 10, later);
    var line =
        get("/api/auction-lots/" + lot).data().path("attempts").get(0).path("resultLines").get(0);
    var path =
        "/api/auction-lots/" + lot + "/results/" + line.path("id").asLong() + "/confirm-failure";
    assertThat(post(path, "{\"quantity\":10}").status()).isEqualTo(200);

    long sale = importRoundSale(AUCTION, "241-40", 10);
    assertThatThrownBy(() -> confirmRoundSale(sale, lot, 10)).isInstanceOf(ConflictException.class);
    assertThat(roundLines(lot)).containsExactly(10);
    assertThat(lots.findById(lot).orElseThrow().getWaitingQuantity()).isEqualTo(10);
  }

  private long auctionHouse(String name) {
    return partners
        .saveAndFlush(new BusinessPartner(name, PartnerType.AUCTION_HOUSE, null, null, null, null))
        .getId();
  }

  private void seedInferredFailures(long lotId, int quantity, LocalDate... dates) {
    for (int i = 0; i < dates.length; i++) {
      jdbc.update(
          """
          WITH legacy_attempt AS (
            INSERT INTO auction_attempts (
              shipment_lot_id, attempt_no, auction_date, attempt_status, collected,
              created_at, updated_at
            ) VALUES (?, ?, ?, 'FAILED', true, localtimestamp, localtimestamp)
            RETURNING id, auction_date
          )
          INSERT INTO auction_result_lines (
            auction_attempt_id, auction_date, quantity, inferred_failure_initial_quantity,
            unit_price, amount, inspection_status, note, created_at, updated_at
          )
          SELECT id, auction_date, ?, ?, 0, 0, 'NORMAL', '결과지 미표기 유찰',
                 localtimestamp, localtimestamp FROM legacy_attempt
          """,
          lotId,
          i + 1,
          Date.valueOf(dates[i]),
          quantity,
          quantity);
    }
  }

  private long importRoundSale(LocalDate date, String number, int quantity) throws Exception {
    var payload =
        new ObjectMapper()
            .readTree(
                """
                {"schemaVersion":2,"auctionDate":"%s","market":"음성","rows":[
                   {"page":1,"row":1,"auctionNumber":"%s","itemName":"미니퍼플","grade":"2송이",
                    "quantity":%d,"unitPrice":1000,"saleAmount":%d}]}
                """
                    .formatted(date, number, quantity, quantity * 1000));
    imports.store(
        new Document(
            number, number + "/fax.tif", 1, Instant.parse("2026-06-30T01:00:00Z"), payload));
    return results.rows(date, "음성", number, null, 0, 1).getFirst().id();
  }

  private void confirmRoundSale(long resultId, long lotId, int quantity) {
    var source = results.get(resultId);
    review.confirm(
        resultId,
        new ConfirmCollectedAuctionResult(
            source.observationId(), null, List.of(new CollectedAuctionAllocation(lotId, quantity))),
        "operator");
  }

  private List<Integer> roundLines(long lotId) {
    return jdbc.queryForList(
        """
        SELECT line.quantity FROM auction_result_lines line
        JOIN auction_attempts attempt ON attempt.id = line.auction_attempt_id
        WHERE attempt.shipment_lot_id = ?
        ORDER BY attempt.auction_date, line.inferred_failure_initial_quantity IS NULL, line.id
        """,
        Integer.class,
        lotId);
  }

  @Test
  void previewsAndConfirmsWithTheLatestMatchingRulesWithoutResubmittingTheFax() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var expected = shipment(partner.getId(), 15);
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"241-20","itemName":"시험 별칭",
           "grade":"2송이","quantity":15,"unitPrice":3000,"saleAmount":45000}]}
        """);
    imports.store(
        new Document("rules", "rules/fax.tif", 1, Instant.parse("2026-06-21T01:00:00Z"), payload));
    var old = matchingRules.current();
    assertThat(autoMatch.preview().proposedCount()).isZero();
    var aliases = new HashMap<>(old.varietyAliases());
    aliases.put("시험 별칭", "미니퍼플");
    var command =
        new UpdateRules(
            old.version(),
            aliases,
            old.genusAliases(),
            old.memoAliases().stream()
                .map(
                    rule ->
                        new MemoRule(rule.market(), rule.genus(), rule.source(), rule.varieties()))
                .toList(),
            old.markets().stream()
                .map(
                    rule ->
                        new MarketSettings(
                            rule.market(),
                            rule.inheritMemo(),
                            rule.readMemoVariety(),
                            rule.gradeOrder(),
                            rule.ignoredPrintedGrades()))
                .toList(),
            old.printedNamesAllowMemo(),
            old.maxRounds());
    var updated = matchingRules.update(command);
    assertThatThrownBy(() -> matchingRules.update(command)).isInstanceOf(ConflictException.class);
    assertThatThrownBy(() -> autoMatch.autoMatch("tester", old.version()))
        .isInstanceOf(ConflictException.class);
    var preview = autoMatch.preview();
    assertThat(preview.proposedCount()).isEqualTo(1);
    assertThat(preview.rulesVersion()).isEqualTo(updated.version());
    long resultId = results.rows(AUCTION, "음성", "241-20", null, 0, 1).getFirst().id();
    assertThat(review.detail(resultId).suggested())
        .containsExactly(new CollectedAuctionAllocation(expected.lot(), 15));
    assertThat(autoMatch.autoMatch("tester", preview.rulesVersion()).confirmedCount()).isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT confirmation ->> 'matchingRulesVersion' FROM auction_collected_results WHERE id = ?",
                Long.class,
                resultId))
        .isEqualTo(updated.version());
  }

  @Test
  void readsLotsOnlyInsideTheRequestedShipmentWindows() {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var first = shipment(partner.getId(), 15);
    var middle =
        new AuctionShipment(SHIPMENT.plusDays(5), partner.getId(), PartnerType.AUCTION_HOUSE);
    middle.addLot(new AuctionShipmentLot("카틀레야", "미니퍼플", "2", null, 15));
    shipments.saveAndFlush(middle);
    var later =
        new AuctionShipment(SHIPMENT.plusDays(10), partner.getId(), PartnerType.AUCTION_HOUSE);
    var lateLot = new AuctionShipmentLot("카틀레야", "미니퍼플", "2", null, 15);
    later.addLot(lateLot);
    shipments.saveAndFlush(later);
    assertThat(
            lots.findMatchingLots(
                partner.getId(),
                List.of(
                    new ShipmentWindow(SHIPMENT, SHIPMENT.plusDays(5)),
                    new ShipmentWindow(SHIPMENT.plusDays(10), SHIPMENT.plusDays(11))),
                10))
        .extracting(AuctionShipmentLot::getId)
        .containsExactly(first.lot(), lateLot.getId());
  }

  @Test
  void restrictsCandidatesToRegisteredGenusEvenWhenAnotherGenusHasTheMemoVariety()
      throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    varieties.saveAndFlush(new Variety("FAX-GENUS", "테스트속", "CA15", null, "3치", true, null, null));
    var shipment = new AuctionShipment(SHIPMENT, partner.getId(), PartnerType.AUCTION_HOUSE);
    var sameGenus = new AuctionShipmentLot("테스트속", "CA15", "2", null, 15);
    var otherGenus = new AuctionShipmentLot("카틀레야", "CA15", "2", null, 15);
    shipment.addLot(sameGenus);
    shipment.addLot(otherGenus);
    shipments.saveAndFlush(shipment);
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"genus","itemName":"기타란","variety":"테스트 속",
           "grade":"2송이","memo":"CA15","quantity":15,"unitPrice":5000,"saleAmount":75000}]}
        """);
    imports.store(new Document("genus", "genus/fax.tif", 1, Instant.EPOCH, payload));

    var id = results.rows(AUCTION, "음성", "genus", null, 0, 1).getFirst().id();
    var detail = review.detail(id);
    assertThat(detail.candidates())
        .extracting(candidate -> candidate.lotId())
        .containsExactly(sameGenus.getId());
    assertThat(detail.suggested())
        .containsExactly(new CollectedAuctionAllocation(sameGenus.getId(), 15));
  }

  @Test
  void normalizesLetterGradeForMatchingAndKeepsTheOriginalLotGrade() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var expected = shipment(partner.getId(), 15, "상-");
    shipment(partner.getId(), 15, "중");
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"242-20","itemName":"미니퍼플",
           "grade":"상","quantity":15,"unitPrice":5000,"saleAmount":75000}]}
        """);
    imports.store(new Document("letter-grade", "letter-grade/fax.tif", 1, Instant.EPOCH, payload));

    long id = results.rows(AUCTION, "음성", "242-20", null, 0, 1).getFirst().id();
    var detail = review.detail(id);
    assertThat(detail.source().grade()).isEqualTo("상");
    assertThat(detail.candidates())
        .singleElement()
        .satisfies(
            candidate -> {
              assertThat(candidate.grade()).isEqualTo("상-");
              assertThat(candidate.normalizedGrade()).isEqualTo("상");
              assertThat(candidate.gradeMatches()).isTrue();
            });
    assertThat(detail.suggested())
        .containsExactly(new CollectedAuctionAllocation(expected.lot(), 15));
  }

  @Test
  void automaticallyConfirmsSafeRowsOnceAndLeavesUnclearRowsPending() throws Exception {
    var yangjae =
        partners.saveAndFlush(
            new BusinessPartner("유통(양재)", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var eumseong =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var chosen = shipment(yangjae.getId(), 32);
    var firstTie = shipment(eumseong.getId(), 15);
    var secondTie = shipment(eumseong.getId(), 15);
    imports.store(source(1, 150000));
    var uncertain =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"tie","itemName":"미니퍼플",
           "grade":"2송이","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":2,"auctionNumber":"unreadable","itemName":"미니퍼플",
           "grade":"2송이","quantity":15,"unitPrice":5000,"saleAmount":null}]}
        """);
    imports.store(new Document("uncertain", "uncertain/fax.tif", 1, Instant.EPOCH, uncertain));

    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var first =
          pool.submit(
              () -> {
                start.await();
                return autoMatch.autoMatch("reviewer", null);
              });
      var second =
          pool.submit(
              () -> {
                start.await();
                return autoMatch.autoMatch("reviewer", null);
              });
      start.countDown();
      assertThat(
              first.get(15, TimeUnit.SECONDS).confirmedCount()
                  + second.get(15, TimeUnit.SECONDS).confirmedCount())
          .isEqualTo(2);
    }

    assertThat(review.detail(id("233-10")).allocations())
        .containsExactly(new CollectedAuctionAllocation(chosen.lot(), 30));
    assertThat(review.detail(id("233-11")).allocations())
        .containsExactly(new CollectedAuctionAllocation(chosen.lot(), 2));
    assertThat(lots.findById(chosen.lot()).orElseThrow().getWaitingQuantity()).isEqualTo(2);
    assertThat(sales.getSalesSlip(chosen.slip()).totalAmount()).isEqualTo(150000);
    assertThat(lots.findById(firstTie.lot()).orElseThrow().getSoldQuantity()).isZero();
    assertThat(lots.findById(secondTie.lot()).orElseThrow().getSoldQuantity()).isZero();
    assertThat(
            jdbc.queryForObject(
                "SELECT confirmation ->> 'automatic' FROM auction_collected_results WHERE id = ?",
                String.class,
                id("233-10")))
        .isEqualTo("true");
    var retry = autoMatch.autoMatch("reviewer", null);
    assertThat(retry.confirmedCount()).isZero();
    assertThat(retry.remainingCount()).isEqualTo(2);
    assertThat(retry.searchLimitReached()).isFalse();
  }

  @Test
  void automaticMatchingPrioritizesSameDaySalesWhenCapacityChanges() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var chosen = shipment(partner.getId(), 15);
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"failed","itemName":"미니퍼플",
           "grade":"2송이","quantity":15,"unitPrice":0,"saleAmount":0},
          {"page":1,"row":2,"auctionNumber":"sold","itemName":"미니퍼플",
           "grade":"2송이","quantity":15,"unitPrice":5000,"saleAmount":75000}]}
        """);
    imports.store(new Document("same-day", "same-day/fax.tif", 1, Instant.EPOCH, payload));

    var outcome = autoMatch.autoMatch("reviewer", null);

    assertThat(outcome.confirmedCount()).isEqualTo(1);
    assertThat(outcome.remainingCount()).isEqualTo(1);
    assertThat(results.rows(AUCTION, "음성", "failed", null, 0, 1).getFirst().status())
        .isEqualTo("MATCH_PENDING");
    assertThat(results.rows(AUCTION, "음성", "sold", null, 0, 1).getFirst().status())
        .isEqualTo("CONFIRMED");
    assertThat(sales.getSalesSlip(chosen.slip()).totalAmount()).isEqualTo(75000);
  }

  @ParameterizedTest
  @ValueSource(ints = {0, 5000})
  void requiresManualConfirmationEvenWhenOnlyOneSplitFits(int unitPrice) throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var left = shipment(partner.getId(), 12);
    var right = shipment(partner.getId(), 18);
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"split","itemName":"미니퍼플",
           "grade":"2송이","quantity":30,"unitPrice":%d,"saleAmount":%d}]}
        """
                    .formatted(unitPrice, unitPrice * 30));
    imports.store(new Document("split", "split/fax.tif", 1, Instant.EPOCH, payload));
    var id = results.rows(AUCTION, "음성", "split", null, 0, 1).getFirst().id();
    var expected =
        List.of(
            new CollectedAuctionAllocation(left.lot(), 12),
            new CollectedAuctionAllocation(right.lot(), 18));
    var detail = review.detail(id);
    assertThat(detail.suggested()).isEqualTo(expected);
    assertThat(detail.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.MULTIPLE_LOTS);
    var preview = autoMatch.preview();
    assertThat(preview.proposedCount()).isZero();
    assertThat(preview.reviewCount()).isEqualTo(1);
    assertThat(results.rows(AUCTION, "음성", "split", "REVIEW_REQUIRED", 0, 1)).isEmpty();
    var execution = autoMatch.autoMatch("reviewer", preview.rulesVersion());
    assertThat(execution.confirmedCount()).isZero();
    assertThat(execution.reviewCount()).isEqualTo(1);
    assertThat(results.rows(AUCTION, "음성", "split", "REVIEW_REQUIRED", 0, 1)).hasSize(1);
    assertThat(results.groups(null, null, "음성", null, true, 0, 10).items())
        .singleElement()
        .satisfies(
            group -> {
              assertThat(group.reviewCount()).isEqualTo(1);
              assertThat(group.pendingCount()).isZero();
            });
    assertThat(review.detail(id).allocations()).isEmpty();
    detail = review.detail(id);
    review.confirm(
        id,
        new ConfirmCollectedAuctionResult(detail.observationId(), detail.correctionId(), expected),
        "reviewer");
    assertThat(review.detail(id).allocations()).isEqualTo(expected);
    assertThat(sales.getSalesSlip(left.slip()).totalAmount()).isEqualTo(12 * unitPrice);
    assertThat(sales.getSalesSlip(right.slip()).totalAmount()).isEqualTo(18 * unitPrice);
    assertThat(lots.findById(left.lot()).orElseThrow().getWaitingQuantity())
        .isEqualTo(unitPrice == 0 ? 12 : 0);
    assertThat(autoMatch.autoMatch("reviewer", null).confirmedCount()).isZero();
  }

  @Test
  void reconcilesMultipleSalesInDateOrderAndRollsBackAnOverAllocation() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var target = shipment(partner.getId(), 30);
    shipment(partner.getId(), 45);
    imports.store(
        new Document(
            "workspace-one",
            "workspace-one/fax.tif",
            1,
            Instant.EPOCH,
            objectMapper.readTree(
                """
          {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
            {"page":1,"row":1,"auctionNumber":"206-10","itemName":"기타란","quantity":12,"unitPrice":1000,"saleAmount":12000},
            {"page":1,"row":2,"auctionNumber":"206-20","itemName":"기타란","quantity":1,"unitPrice":2000,"saleAmount":2000},
            {"page":1,"row":3,"auctionNumber":"206-30","itemName":"기타란","quantity":1,"unitPrice":0,"saleAmount":0}]}
          """)));
    imports.store(
        new Document(
            "workspace-two",
            "workspace-two/fax.tif",
            1,
            Instant.EPOCH,
            objectMapper.readTree(
                """
          {"schemaVersion":2,"auctionDate":"2026-06-22","market":"음성","rows":[
            {"page":1,"row":1,"auctionNumber":"208-10","itemName":"기타란","quantity":18,"unitPrice":1500,"saleAmount":27000}]}
          """)));

    var before = workspace.context(target.lot());
    assertThat(before.referenceSlipId()).isEqualTo(target.slip());
    assertThat(before.referenceDate()).isEqualTo(SHIPMENT);
    assertThat(before.shipmentFrom()).isEqualTo(SHIPMENT.minusMonths(1));
    assertThat(before.auctionTo()).isEqualTo(SHIPMENT.plusMonths(1));
    assertThat(before.shipmentGroups()).hasSize(2);
    assertThat(before.auctionGroups())
        .extracting(AuctionMatchingWorkspaceService.MatchingAuctionGroup::round)
        .containsExactly("206", "208");
    var dayOne = before.auctionGroups().getFirst().results();
    assertThat(dayOne.getLast().state())
        .isEqualTo(AuctionMatchingWorkspaceService.MatchingResultState.FAILED);
    var first =
        new MatchingResultSelection(
            dayOne.getFirst().resultId(), dayOne.getFirst().observationId(), null);
    var extra =
        new MatchingResultSelection(dayOne.get(1).resultId(), dayOne.get(1).observationId(), null);
    var dayTwo = before.auctionGroups().getLast().results().getFirst();
    var second = new MatchingResultSelection(dayTwo.resultId(), dayTwo.observationId(), null);

    var overAllocated =
        review.checkWorkspace(
            target.lot(), List.of(second.resultId(), extra.resultId(), first.resultId()));
    assertThat(overAllocated.confirmable()).isFalse();
    assertThat(overAllocated.quantity()).isEqualTo(31);
    assertThat(overAllocated.availableQuantity()).isEqualTo(30);
    assertThat(overAllocated.issues())
        .extracting(CollectedAuctionReviewService.MatchingSelectionIssue::reason)
        .containsExactly(MatchingSelectionReason.QUANTITY_EXCEEDED);
    assertThat(review.checkWorkspace(target.lot(), List.of(dayOne.getLast().resultId())).issues())
        .extracting(CollectedAuctionReviewService.MatchingSelectionIssue::reason)
        .containsExactly(MatchingSelectionReason.RESULT_FAILED);
    assertThat(
            review
                .checkWorkspace(target.lot(), List.of(second.resultId(), first.resultId()))
                .confirmable())
        .isTrue();

    assertThatThrownBy(
            () ->
                review.confirmWorkspace(
                    target.lot(),
                    new ConfirmMatchingWorkspace(target.lot(), List.of(second, extra, first)),
                    "reviewer"))
        .isInstanceOf(ConflictException.class);
    assertThat(workspace.context(target.lot()).connections()).isEmpty();
    assertThat(lots.findById(target.lot()).orElseThrow().getWaitingQuantity()).isEqualTo(30);
    assertThat(sales.getSalesSlip(target.slip()).totalAmount()).isZero();

    var request = new ConfirmMatchingWorkspace(target.lot(), List.of(second, first));
    assertThat(review.confirmWorkspace(target.lot(), request, "reviewer").confirmedCount())
        .isEqualTo(2);
    assertThat(review.confirmWorkspace(target.lot(), request, "reviewer").confirmedCount())
        .isEqualTo(2);
    var after = workspace.context(target.lot());
    assertThat(after.connections())
        .extracting(AuctionMatchingWorkspaceService.MatchingConnection::collectedResultId)
        .containsExactly(first.resultId(), second.resultId());
    assertThat(after.shipmentGroups().getFirst().lots().getFirst().waiting()).isZero();
    assertThat(sales.getSalesSlip(target.slip()).totalAmount()).isEqualTo(39_000);
  }

  @Test
  void matchingBatchesReturnBothEndpointsAndConfirmWithoutAnEntryLot() throws Exception {
    long market = auctionHouse("음성");
    var target = shipment(market, 10);
    var auctionDate = AUCTION.plusDays(15);
    long resultId = importRoundSale(auctionDate, "241-80", 10);
    var observationId = results.get(resultId).observationId();
    assertThat(workspace.entry(null, resultId).date()).isEqualTo(auctionDate);
    assertThat(workspace.entry(target.lot(), null).marketId()).isEqualTo(market);

    var request =
        new ConfirmMatchingWorkspace(
            target.lot(), List.of(new MatchingResultSelection(resultId, observationId, null)));
    assertThat(review.confirmWorkspace(request, "reviewer").confirmedCount()).isEqualTo(1);
    var mode = AuctionMatchingWorkspaceService.BatchDirection.INITIAL;
    var shipmentPage = workspace.shipmentBatch(market, SHIPMENT + "/", mode);
    var auctionPage = workspace.auctionBatch(market, auctionDate + "/241", mode);
    var relation =
        new AuctionMatchingWorkspaceService.MatchingRelation(
            target.lot(),
            target.slip(),
            shipmentPage.shipmentGroups().getFirst().shipmentId(),
            SHIPMENT,
            resultId,
            "241",
            auctionDate,
            10);
    assertThat(shipmentPage.connections()).containsExactly(relation);
    assertThat(auctionPage.connections()).containsExactly(relation);
    assertThat(shipmentPage.hasNext()).isFalse();
    assertThat(auctionPage.hasPrevious()).isFalse();
  }

  @Test
  void matchingBatchesPageTenGroupsOnTheSameAuctionDateWithoutOverlap() throws Exception {
    long market = auctionHouse("음성");
    for (int round = 101; round <= 113; round++) {
      importRoundSale(AUCTION, round + "-10", 1);
    }
    var first =
        workspace.auctionBatch(
            market, AUCTION + "/", AuctionMatchingWorkspaceService.BatchDirection.INITIAL);
    assertThat(first.auctionGroups()).hasSize(10);
    assertThat(first.auctionGroups().getLast().round()).isEqualTo("110");
    assertThat(first.hasNext()).isTrue();

    var next =
        workspace.auctionBatch(
            market, AUCTION + "/110", AuctionMatchingWorkspaceService.BatchDirection.AFTER);
    assertThat(next.auctionGroups())
        .extracting(AuctionMatchingWorkspaceService.MatchingAuctionGroup::round)
        .containsExactly("111", "112", "113");
    assertThat(next.hasNext()).isFalse();
    var previous =
        workspace.auctionBatch(
            market, AUCTION + "/111", AuctionMatchingWorkspaceService.BatchDirection.BEFORE);
    assertThat(previous.auctionGroups()).isEqualTo(first.auctionGroups());
    assertThat(previous.hasPrevious()).isFalse();
  }

  @Test
  void automaticallyConfirmsInheritedMemosWithoutOtherReviewReasons() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    shipment(partner.getId(), 15);
    var shipment = new AuctionShipment(SHIPMENT, partner.getId(), PartnerType.AUCTION_HOUSE);
    var ca15 = new AuctionShipmentLot("카틀레야", "CA15", "2송이", null, 45);
    shipment.addLot(ca15);
    shipments.saveAndFlush(shipment);
    var safeLot = shipment(partner.getId(), 30, "상-", "레니마커스").lot();
    varieties.saveAndFlush(
        new Variety("FAX-PRINTED", "카틀레야", "원문품종", null, "3치", true, null, null));
    var payload =
        objectMapper.readTree(
            """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"241-60","itemName":"미니퍼플",
           "grade":"2송이","memo":"CA15","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":2,"auctionNumber":"241-70","itemName":"미니퍼플",
           "grade":"2송이","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":3,"auctionNumber":"244-10","itemName":"퍼플",
           "grade":"특상","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":4,"auctionNumber":"244-20","itemName":"기타란",
           "grade":"상","memo":"레니마커스","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":5,"auctionNumber":"244-30","itemName":"기타란",
           "grade":"상","quantity":15,"unitPrice":5000,"saleAmount":75000},
          {"page":1,"row":6,"auctionNumber":"246-10","itemName":"원문 품종",
           "grade":"2송이","memo":"CA15","quantity":15,"unitPrice":5000,"saleAmount":75000}]}
        """);
    imports.store(
        new Document("review-policy", "review-policy/fax.tif", 1, Instant.EPOCH, payload));

    long safeInheritedId = results.rows(AUCTION, "음성", "244-30", null, 0, 1).getFirst().id();
    long conflictingInheritedId = results.rows(AUCTION, "음성", "241-70", null, 0, 1).getFirst().id();
    var preview = autoMatch.preview();
    assertThat(
            results.recordMatchReview(
                results.get(safeInheritedId),
                null,
                preview.rulesVersion(),
                List.of(AutomaticReviewReason.INHERITED_MEMO)))
        .isTrue();
    assertThat(
            results.recordMatchReview(
                results.get(conflictingInheritedId),
                null,
                preview.rulesVersion(),
                List.of(
                    AutomaticReviewReason.INHERITED_MEMO,
                    AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY)))
        .isTrue();
    assertThat(results.rows(AUCTION, "음성", "244-30", "MATCH_PENDING", 0, 1)).hasSize(1);
    assertThat(review.detail(safeInheritedId).automaticReviewReasons()).isEmpty();
    assertThat(results.rows(AUCTION, "음성", "241-70", "REVIEW_REQUIRED", 0, 1)).hasSize(1);
    assertThat(results.get(conflictingInheritedId).automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY);

    assertThat(preview.proposedCount()).isEqualTo(2);
    assertThat(preview.reviewCount()).isEqualTo(4);
    assertThat(autoMatch.autoMatch("reviewer", preview.rulesVersion()).confirmedCount())
        .isEqualTo(2);
    assertThat(review.detail(safeInheritedId).allocations())
        .containsExactly(new CollectedAuctionAllocation(safeLot, 15));
    assertThat(
            jdbc.queryForObject(
                "SELECT confirmation #>> '{appliedMemoSource,row}' FROM auction_collected_results WHERE id = ?",
                String.class,
                safeInheritedId))
        .isEqualTo("4");
    var rows = results.rows(AUCTION, "음성", null, "REVIEW_REQUIRED", 0, 10);
    assertThat(rows)
        .extracting(row -> row.raw().auctionNumber())
        .containsExactly("241-60", "241-70", "244-10", "246-10");
    var conflict = review.detail(rows.getFirst().id());
    assertThat(conflict.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY);
    assertThat(conflict.suggested())
        .containsExactly(new CollectedAuctionAllocation(ca15.getId(), 15));
    assertThat(conflict.confirmable()).isTrue();
    var inherited = review.detail(rows.get(1).id());
    assertThat(inherited.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY);
    assertThat(inherited.appliedMemoSource().row()).isEqualTo(1);
    var weak = review.detail(rows.get(2).id());
    assertThat(weak.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.WEAK_VARIETY_AND_GRADE);
    assertThat(weak.allocations()).isEmpty();
    assertThat(review.detail(rows.getLast().id()).automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.MEMO_CONFLICTS_WITH_PRINTED_VARIETY);

    var corrected =
        review.correct(
            weak.id(),
            new CorrectCollectedAuctionResult(
                weak.observationId(), "원본 대조 완료", null, "미니퍼플", "2송이", null, null, 15, 5000, 75000),
            "reviewer");
    assertThat(corrected.automaticReviewReasons()).isEmpty();
    assertThat(results.rows(AUCTION, "음성", "244-10", "REVIEW_REQUIRED", 0, 1)).isEmpty();
    assertThat(autoMatch.autoMatch("reviewer", null).confirmedCount()).isEqualTo(1);
  }

  @Test
  void flagsEarlierReviewsAndAllowsSafeSalesToBeBackfilledThroughTheWorkspace() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var lot = shipment(partner.getId(), 30);
    var payload =
        objectMapper.readTree(
            """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"244-10","itemName":"퍼플",
           "grade":"특상","quantity":15,"unitPrice":5000,"saleAmount":75000}]}
        """);
    imports.store(new Document("earlier", "earlier/fax.tif", 1, Instant.EPOCH, payload));
    var later = (ObjectNode) payload.deepCopy();
    later.put("auctionDate", "2026-06-22");
    var laterRow = (ObjectNode) later.path("rows").get(0);
    laterRow.put("itemName", "미니퍼플");
    laterRow.put("grade", "2송이");
    imports.store(new Document("later", "later/fax.tif", 1, Instant.EPOCH, later));
    var laterId = results.rows(AUCTION.plusDays(1), "음성", null, null, 0, 1).getFirst().id();
    var earlierId = results.rows(AUCTION, "음성", null, null, 0, 1).getFirst().id();

    var run = autoMatch.autoMatch("reviewer", null);
    assertThat(run.confirmedCount()).isZero();
    assertThat(run.reviewCount()).isEqualTo(2);
    var detail = review.detail(laterId);
    assertThat(detail.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.EARLIER_RESULT_REQUIRES_REVIEW);
    review.confirm(
        laterId,
        new ConfirmCollectedAuctionResult(
            detail.observationId(), detail.correctionId(), detail.suggested()),
        "reviewer");
    assertThat(autoMatch.autoMatch("reviewer", null).reviewCount()).isEqualTo(1);
    var historical = review.detail(earlierId);
    assertThat(historical.automaticReviewReasons())
        .containsExactly(AutomaticReviewReason.HISTORICAL_ALLOCATION);
    assertThat(historical.historicalLotId()).isEqualTo(lot.lot());
    assertThat(historical.confirmable()).isTrue();
    assertThat(historical.candidates())
        .singleElement()
        .satisfies(candidate -> assertThat(candidate.availableQuantity()).isEqualTo(15));

    long laterAttempt =
        jdbc.queryForObject(
            "SELECT id FROM auction_attempts WHERE shipment_lot_id = ?", Long.class, lot.lot());
    var matchEarlier =
        new ConfirmMatchingWorkspace(
            lot.lot(),
            List.of(
                new MatchingResultSelection(
                    earlierId, historical.observationId(), historical.correctionId())));
    assertThat(review.confirmWorkspace(lot.lot(), matchEarlier, "reviewer").confirmedCount())
        .isEqualTo(1);
    assertThat(review.confirmWorkspace(lot.lot(), matchEarlier, "reviewer").confirmedCount())
        .isEqualTo(1);
    assertThat(review.detail(earlierId).allocations())
        .containsExactly(new CollectedAuctionAllocation(lot.lot(), 15));
    assertThat(review.detail(laterId).allocations())
        .containsExactly(new CollectedAuctionAllocation(lot.lot(), 15));
    assertThat(
            jdbc.queryForList(
                "SELECT attempt_no FROM auction_attempts WHERE shipment_lot_id = ? ORDER BY auction_date",
                Integer.class,
                lot.lot()))
        .containsExactly(1, 2);
    assertThat(
            jdbc.queryForObject(
                "SELECT attempt_no FROM auction_attempts WHERE id = ?",
                Integer.class,
                laterAttempt))
        .isEqualTo(2);
    assertThat(lots.findById(lot.lot()).orElseThrow().getWaitingQuantity()).isZero();
    assertThat(sales.getSalesSlip(lot.slip()).totalAmount()).isEqualTo(150_000);
  }

  @Test
  void countsFilteredAuctionDateAndMarketGroupsAcrossPages() throws Exception {
    var original = source(1, 150000);
    imports.store(original);
    imports.store(source(2, 165000));
    var payload = (ObjectNode) original.payload().deepCopy();
    var nextDate = AUCTION.plusDays(1);
    payload.put("auctionDate", nextDate.toString());
    ((ObjectNode) payload.path("rows").get(1)).put("saleAmount", 25000);
    imports.store(new Document("second-date", "second-date/fax.tif", 1, Instant.EPOCH, payload));

    var first = results.groups(null, null, "유통(양재)", "233-10", false, 0, 1);
    assertThat(first.totalElements()).isEqualTo(2);
    assertThat(first.items())
        .singleElement()
        .satisfies(
            group -> {
              assertThat(group.auctionDate()).isEqualTo(nextDate);
              assertThat(group.resultCount()).isEqualTo(2);
              assertThat(group.totalSaleAmount()).isEqualTo(175_000L);
            });
    var second = results.groups(null, null, "유통(양재)", "233-10", false, 1, 1);
    assertThat(second.totalElements()).isEqualTo(2);
    assertThat(second.items())
        .singleElement()
        .satisfies(
            group -> {
              assertThat(group.auctionDate()).isEqualTo(AUCTION);
              assertThat(group.totalSaleAmount()).isEqualTo(165_000L);
            });
    var pastEnd = results.groups(null, null, "유통(양재)", "233-10", false, 2, 1);
    assertThat(pastEnd.totalElements()).isEqualTo(2);
    assertThat(pastEnd.items()).isEmpty();
    assertThat(results.groups(null, null, "음성", null, false, 0, 1).totalElements()).isZero();
  }

  @Test
  void distinguishesUnreadableSaleAmountsFromZero() throws Exception {
    var original = source(1, 150000);
    var zeroPayload = (ObjectNode) original.payload().deepCopy();
    ((ObjectNode) zeroPayload.path("rows").get(0)).remove("saleAmount");
    imports.store(new Document(original.id(), original.path(), 1, Instant.EPOCH, zeroPayload));

    var unreadablePayload = zeroPayload.deepCopy();
    unreadablePayload.put("auctionDate", AUCTION.plusDays(1).toString());
    ((ObjectNode) unreadablePayload.path("rows").get(1)).remove("saleAmount");
    imports.store(
        new Document("unreadable", "unreadable/fax.tif", 1, Instant.EPOCH, unreadablePayload));

    var groups = results.groups(null, null, null, null, false, 0, 10).items();
    assertThat(groups)
        .extracting(CollectedAuctionResultRepository.Group::totalSaleAmount)
        .containsExactly(null, 0L);
  }

  @Test
  void preservesEarlyResultsAndAtomicallyConfirmsSplitThenKeepsCorrectionsSeparate()
      throws Exception {
    var raw = source(1, 150000);
    imports.store(raw);
    imports.store(raw);
    assertThat(results.groups(null, null, null, null, false, 0, 20).items())
        .singleElement()
        .satisfies(group -> assertThat(group.resultCount()).isEqualTo(2));
    var soldId = id("233-10");
    var failedId = id("233-11");
    assertThat(get("/api/auction-results/" + soldId).status()).isEqualTo(404);
    assertThat(review.detail(soldId).candidates()).isEmpty();

    var partner =
        partners.saveAndFlush(
            new BusinessPartner("유통(양재)", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var left = shipment(partner.getId(), 20);
    var right = shipment(partner.getId(), 20);
    var detail = review.detail(soldId);
    assertThat(detail.comparison().flowers().count()).isEqualTo(2);
    assertThat(detail.candidates()).hasSize(2);
    assertThat(detail.suggested()).isEmpty();
    assertThat(autoMatch.autoMatch("reviewer", null).confirmedCount()).isZero();
    var invalid =
        new ConfirmCollectedAuctionResult(
            detail.observationId(),
            null,
            List.of(
                new CollectedAuctionAllocation(left.lot(), 9),
                new CollectedAuctionAllocation(right.lot(), 21)));
    assertThatThrownBy(() -> review.confirm(soldId, invalid, "reviewer"))
        .isInstanceOf(ConflictException.class);
    assertThat(lots.findById(left.lot()).orElseThrow().getSoldQuantity()).isZero();

    var confirm =
        new ConfirmCollectedAuctionResult(
            detail.observationId(),
            null,
            List.of(
                new CollectedAuctionAllocation(left.lot(), 15),
                new CollectedAuctionAllocation(right.lot(), 15)));
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var first =
          pool.submit(
              () -> {
                start.await();
                return review.confirm(soldId, confirm, "reviewer");
              });
      var second =
          pool.submit(
              () -> {
                start.await();
                return review.confirm(soldId, confirm, "reviewer");
              });
      start.countDown();
      assertThat(first.get(15, TimeUnit.SECONDS).status()).isEqualTo("CONFIRMED");
      assertThat(second.get(15, TimeUnit.SECONDS).allocations()).hasSize(2);
    }
    assertThat(sales.getSalesSlip(left.slip()).totalAmount()).isEqualTo(75000);
    assertThat(sales.getSalesSlip(right.slip()).totalAmount()).isEqualTo(75000);

    var failed = review.detail(failedId);
    review.confirm(
        failedId,
        new ConfirmCollectedAuctionResult(
            failed.observationId(), null, List.of(new CollectedAuctionAllocation(left.lot(), 2))),
        "reviewer");
    assertThat(lots.findById(left.lot()).orElseThrow().getWaitingQuantity()).isEqualTo(5);
    assertThat(
            jdbc.queryForObject(
                """
        SELECT line.quantity FROM auction_collected_allocations allocation
        JOIN auction_result_lines line ON line.id = allocation.line_id
        WHERE allocation.result_id = ?
        """,
                Integer.class,
                failedId))
        .isEqualTo(2);

    imports.store(source(2, 151000));
    var correction = review.detail(soldId);
    assertThat(correction.status()).isEqualTo("CORRECTION_REQUIRED");
    assertThat(correction.allocations()).hasSize(2);
    assertThat(sales.getSalesSlip(left.slip()).totalAmount()).isEqualTo(75000);
  }

  @Test
  void unconfirmedCorrectionPreservesSourceValues() throws Exception {
    imports.store(source(1, 151000));
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("유통(양재)", PartnerType.AUCTION_HOUSE, null, null, null, null));
    shipment(partner.getId(), 35);
    long id = id("233-10");
    var before = review.detail(id);
    assertThat(before.confirmable()).isFalse();
    var corrected =
        review.correct(
            id,
            new CorrectCollectedAuctionResult(
                before.observationId(),
                "결과지 확인",
                SHIPMENT,
                "퍼플/02",
                null,
                "2송이",
                null,
                30,
                5000,
                150000),
            "reviewer");
    assertThat(corrected.source().saleAmount()).isEqualTo(151000);
    assertThat(corrected.values().saleAmount()).isEqualTo(150000);
    assertThat(corrected.confirmable()).isTrue();
    assertThat(corrected.suggested()).hasSize(1);
    assertThatThrownBy(
            () ->
                review.confirm(
                    id,
                    new ConfirmCollectedAuctionResult(
                        before.observationId(), null, corrected.suggested()),
                    "reviewer"))
        .isInstanceOf(ConflictException.class);
  }

  @Test
  void interpretsAdjacentV3NameBeforeCheckingOriginalCandidates() throws Exception {
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":3,"auctionDate":"2026-06-21","shipmentDate":"2026-06-20","market":"음성",
         "pages":[{"page":1,"tables":[{"table":1,
           "columns":[{"field":"sequenceNumber"},{"field":"itemName"},{"field":"auctionNumber"},
             {"field":"quantity"},{"field":"unitPrice"},{"field":"saleAmount"}],
           "rows":[
             {"row":1,"checks":[],"cells":[{"state":"value","raw":"9"},{"state":"value","raw":"카들레아"},
               {"state":"value","raw":"241-90"},{"state":"value","raw":"15"},
               {"state":"value","raw":"7,100"},{"state":"value","raw":"106,500원"}]},
             {"row":2,"checks":[],"cells":[{"state":"value","raw":"10"},{"state":"value","raw":"카틀레야"},
               {"state":"value","raw":"241-100"},{"state":"value","raw":"15"},
               {"state":"value","raw":"7,100"},{"state":"value","raw":"106,500원"}]}]}]}]}
        """);
    var id = "b".repeat(64);
    imports.store(
        new Document(id, id + "/fax.tif", 3, Instant.parse("2026-06-21T01:00:00Z"), payload));
    long resultId = results.rows(AUCTION, "음성", "241-90", null, 0, 1).getFirst().id();
    assertThat(review.detail(resultId).candidates()).isEmpty();
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var expectedLot = shipment(partner.getId(), 15);

    var matched = review.detail(resultId);
    assertThat(matched.source().itemName()).isEqualTo("카들레아");
    assertThat(matched.comparison().name()).isEqualTo("카틀레야");
    assertThat(matched.candidates())
        .extracting(candidate -> candidate.lotId())
        .containsExactly(expectedLot.lot());
    assertThat(matched.suggested())
        .containsExactly(new CollectedAuctionAllocation(expectedLot.lot(), 15));

    var originalShipment =
        new AuctionShipment(SHIPMENT, partner.getId(), PartnerType.AUCTION_HOUSE);
    var originalLot = new AuctionShipmentLot("카들레아", "카들레아", "2송이", null, 15);
    originalShipment.addLot(originalLot);
    shipments.saveAndFlush(originalShipment);
    var preferred = review.detail(resultId);
    assertThat(preferred.comparison().name()).isEqualTo("카틀레야");
    assertThat(preferred.suggested())
        .containsExactly(new CollectedAuctionAllocation(expectedLot.lot(), 15));
  }

  @Test
  void recalculatesGreedyRecommendationsWhenLateShipmentBecomesAvailable() throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var lower = shipment(partner.getId(), 60);
    var reader = new ObjectMapper();
    var first =
        reader.readTree(
            """
        {"schemaVersion":2,"auctionDate":"2026-06-21","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"233-10","itemName":"미니퍼플",
           "grade":"특상","quantity":30,"unitPrice":6500,"saleAmount":195000}]}
        """);
    var next =
        reader.readTree(
            """
        {"schemaVersion":2,"auctionDate":"2026-06-28","market":"음성","rows":[
          {"page":1,"row":1,"auctionNumber":"244-10","itemName":"미니퍼플",
           "grade":"특상","quantity":15,"unitPrice":4000,"saleAmount":60000},
          {"page":1,"row":2,"auctionNumber":"244-20","itemName":"미니퍼플",
           "grade":"특상","quantity":15,"unitPrice":4000,"saleAmount":60000},
          {"page":1,"row":3,"auctionNumber":"244-30","itemName":"미니퍼플",
           "grade":"특상","quantity":15,"unitPrice":4000,"saleAmount":60000}]}
        """);
    imports.store(
        new Document("first", "first/fax.tif", 1, Instant.parse("2026-06-21T00:00:00Z"), first));
    imports.store(
        new Document("next", "next/fax.tif", 1, Instant.parse("2026-06-28T00:00:00Z"), next));
    long firstId = results.rows(AUCTION, "음성", "233-10", null, 0, 1).getFirst().id();
    long nextId = results.rows(AUCTION.plusDays(7), "음성", "244-10", null, 0, 1).getFirst().id();
    assertThat(review.detail(firstId).suggested())
        .containsExactly(new CollectedAuctionAllocation(lower.lot(), 30));

    var higher = shipment(partner.getId(), 30, "3송이~");

    var beforeConfirm = review.detail(firstId);
    assertThat(beforeConfirm.suggested())
        .containsExactly(new CollectedAuctionAllocation(higher.lot(), 30));
    assertThat(review.detail(nextId).suggested())
        .containsExactly(new CollectedAuctionAllocation(lower.lot(), 15));
    assertThat(review.detail(nextId).candidates().getFirst().auctionRound()).isEqualTo(2);
    assertThat(autoMatch.autoMatch("reviewer", null).confirmedCount()).isEqualTo(4);
    assertThat(review.detail(firstId).allocations())
        .containsExactly(new CollectedAuctionAllocation(higher.lot(), 30));
    assertThat(autoMatch.autoMatch("reviewer", null).confirmedCount()).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"other", "variety"})
  void prefersThePrintedVarietyColumnAndRequiresReviewWhenUnreadable(String varietyField)
      throws Exception {
    var partner =
        partners.saveAndFlush(
            new BusinessPartner("음성", PartnerType.AUCTION_HOUSE, null, null, null, null));
    var expected = shipment(partner.getId(), 15);
    var other = new AuctionShipment(SHIPMENT, partner.getId(), PartnerType.AUCTION_HOUSE);
    other.addLot(new AuctionShipmentLot("카틀레야", "핑크러브", "2송이", null, 15));
    shipments.saveAndFlush(other);

    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":3,"auctionDate":"2026-06-21","market":"음성",
         "pages":[{"page":1,"tables":[{"table":1,
           "columns":[{"field":"itemName"},{"field":"%s","label":"품종"},
             {"field":"auctionNumber"},{"field":"quantity"},{"field":"unitPrice"},{"field":"saleAmount"}],
           "rows":[
             {"row":1,"cells":[{"state":"value","raw":"카틀레야"},{"state":"value","raw":"미니퍼플"},
               {"state":"value","raw":"241-10"},{"state":"value","raw":"15"},
               {"state":"value","raw":"3000"},{"state":"value","raw":"45000"}]},
             {"row":2,"cells":[{"state":"value","raw":"카틀레야"},{"state":"unreadable","raw":"퍼"},
               {"state":"value","raw":"241-20"},{"state":"value","raw":"15"},
               {"state":"value","raw":"3000"},{"state":"value","raw":"45000"}]}]}]}]}
        """
                    .formatted(varietyField));
    imports.store(
        new Document(
            "cultivar", "cultivar/fax.tif", 3, Instant.parse("2026-06-21T01:00:00Z"), payload));
    long resultId = results.rows(AUCTION, "음성", "241-10", null, 0, 1).getFirst().id();
    long unclearId = results.rows(AUCTION, "음성", "241-20", null, 0, 1).getFirst().id();
    var result = review.detail(resultId);
    assertThat(result.comparison().name()).isEqualTo("미니퍼플");
    assertThat(result.suggested())
        .containsExactly(new CollectedAuctionAllocation(expected.lot(), 15));
    assertThat(review.detail(unclearId).confirmable()).isFalse();
    assertThat(results.matchingRows("음성", 2))
        .filteredOn(row -> row.current().id() == unclearId)
        .singleElement()
        .satisfies(
            row -> {
              assertThat(row.varietyUnreadable()).isTrue();
              assertThat(row.printedVariety()).isNull();
            });
  }

  private long id(String number) {
    return results.rows(AUCTION, "유통(양재)", number, null, 0, 1).getFirst().id();
  }

  private Document source(int version, int amount) throws Exception {
    var id = "a".repeat(64);
    var payload =
        new ObjectMapper()
            .readTree(
                """
        {"schemaVersion":2,"auctionDate":"2026-06-21","shipmentDate":"2026-06-20","market":"양재",
         "rows":[
           {"page":1,"row":1,"auctionNumber":"233-10","itemName":"퍼플/02","quantity":30,"unitPrice":5000,"saleAmount":%d},
           {"page":1,"row":2,"auctionNumber":"233-11","itemName":"퍼플","quality":"2송이","quantity":2,"saleAmount":0}
         ]}
        """
                    .formatted(amount));
    return new Document(
        id,
        id + "/fax.tif",
        version,
        Instant.parse("2026-06-21T01:00:00Z").plusSeconds(version),
        payload);
  }

  private record Shipment(long lot, long slip) {}

  private Shipment shipment(long partner, int quantity) {
    return shipment(partner, quantity, "2송이");
  }

  private Shipment shipment(long partner, int quantity, String grade) {
    return shipment(partner, quantity, grade, "미니퍼플");
  }

  private Shipment shipment(long partner, int quantity, String grade, String name) {
    var shipment = new AuctionShipment(SHIPMENT, partner, PartnerType.AUCTION_HOUSE);
    var lot = new AuctionShipmentLot("카틀레야", name, grade, null, quantity);
    shipment.addLot(lot);
    shipments.saveAndFlush(shipment);
    var slip =
        new SalesSlip(
            SHIPMENT,
            SalesType.AUCTION,
            shipment.getId(),
            partner,
            "정산 대기",
            SalesSlip.STATUS_AUCTION_SHIPMENT_COMPLETED,
            null,
            null);
    var variety =
        varieties
            .findByGenusAndName("카틀레야", name)
            .orElseGet(
                () ->
                    varieties.saveAndFlush(
                        new Variety("FAX-" + name, "카틀레야", name, null, "3치", true, null, null)));
    var item = new SalesSlipItem(lot.getId(), name, "카틀레야", grade, quantity, 0, null);
    item.assignVariety(variety.getId());
    slip.addItem(item);
    slips.saveAndFlush(slip);
    return new Shipment(lot.getId(), slip.getId());
  }
}
