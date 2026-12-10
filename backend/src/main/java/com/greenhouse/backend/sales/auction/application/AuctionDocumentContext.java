package com.greenhouse.backend.sales.auction.application;

import com.greenhouse.backend.sales.auction.domain.AuctionGrade;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.repository.CollectedAuctionResultRepository.DocumentRow;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Predicate;

record AuctionDocumentContext(List<DocumentRow> rows, Map<Long, String> correctedNames) {

  record InheritedMemo(String value, int page, String table, int line) {}

  static AuctionDocumentContext read(List<DocumentRow> rows) {
    Map<Long, String> corrected = new HashMap<>();
    Map<String, Long> occurrences = new HashMap<>();
    for (int index = 0; index < rows.size(); ) {
      int start = index++;
      while (index < rows.size() && sameTable(rows.get(start), rows.get(index))) index++;
      var table = rows.subList(start, index);
      occurrences.clear();
      for (var row : table) occurrences.merge(name(row), 1L, Long::sum);
      for (int line = 0; line < table.size(); line++) {
        var row = table.get(line);
        var sequence = sequence(row);
        var reading = CollectedAuctionNormalization.nameKey(row.values().itemName());
        if (sequence == null || reading.isEmpty() || occurrences.getOrDefault(reading, 0L) > 1)
          continue;
        String before = neighbor(table, line, -1, sequence, reading);
        String after = neighbor(table, line, 1, sequence, reading);
        if (before != null
            && after != null
            && !CollectedAuctionNormalization.nameKey(before)
                .equals(CollectedAuctionNormalization.nameKey(after))) continue;
        if (before != null || after != null)
          corrected.put(row.observationId(), before == null ? after : before);
      }
    }
    return new AuctionDocumentContext(rows, Map.copyOf(corrected));
  }

  Map<Long, InheritedMemo> inheritedMemos(Predicate<String> enabled) {
    Map<Long, InheritedMemo> inherited = new HashMap<>();
    DocumentRow previous = null;
    DocumentRow memoSource = null;
    AuctionGrade previousGrade = null;
    for (var row : rows) {
      var values = row.values();
      if (!enabled.test(values.market())
          || values.reviewFields().contains("memo")
          || effectiveName(row).isEmpty()) {
        previous = null;
        memoSource = null;
        previousGrade = null;
        continue;
      }
      var grade = AuctionGrade.parse(values.grade());
      if (grade == null) grade = AuctionGrade.parse(values.quality());
      if (previous == null
          || !follows(previous, row)
          || !effectiveName(previous).equals(effectiveName(row))
          || grade != null && previousGrade != null && !grade.comparable(previousGrade)) {
        memoSource = null;
        previousGrade = null;
      }
      if (values.memo() != null && !values.memo().isBlank()) {
        memoSource = row;
      } else if (memoSource != null && hasBlankMemo(row)) {
        inherited.put(
            row.observationId(),
            new InheritedMemo(
                memoSource.values().memo(),
                memoSource.page(),
                table(memoSource),
                line(memoSource)));
      }
      previous = row;
      if (grade != null) previousGrade = grade;
    }
    return inherited;
  }

  private static String neighbor(
      List<DocumentRow> rows, int index, int step, long sequence, String reading) {
    int other = index + step;
    if (other < 0 || other >= rows.size()) return null;
    var row = rows.get(other);
    return line(row) == line(rows.get(index)) + step
            && Objects.equals(sequence(row), sequence + step)
            && CollectedAuctionNormalization.missingHorizontalStrokes(reading, name(row))
        ? row.values().itemName()
        : null;
  }

  private String effectiveName(DocumentRow row) {
    if (row.values().reviewFields().contains("itemName")) return "";
    return CollectedAuctionNormalization.nameKey(
        correctedNames.getOrDefault(row.observationId(), row.values().itemName()));
  }

  private static String name(DocumentRow row) {
    return row.values().reviewFields().contains("itemName")
        ? ""
        : CollectedAuctionNormalization.nameKey(row.values().itemName());
  }

  private static boolean follows(DocumentRow previous, DocumentRow row) {
    if (!sameTable(previous, row) || line(previous) + 1 != line(row)) return false;
    var before = sequence(previous);
    var after = sequence(row);
    return before == null || after == null || after == before + 1;
  }

  private static boolean sameTable(DocumentRow first, DocumentRow second) {
    return first.document().equals(second.document())
        && first.version() == second.version()
        && first.page() == second.page()
        && table(first).equals(table(second))
        && Objects.equals(first.values().market(), second.values().market())
        && Objects.equals(first.values().auctionDate(), second.values().auctionDate());
  }

  private static String table(DocumentRow row) {
    return row.original().path("table").asText("1");
  }

  private static int line(DocumentRow row) {
    return row.original().path("rowInTable").asInt(row.row());
  }

  private static Long sequence(DocumentRow row) {
    var sequence = row.original().path("sequenceNumber");
    return !sequence.isIntegralNumber() || row.values().reviewFields().contains("sequenceNumber")
        ? null
        : sequence.longValue();
  }

  private static boolean hasBlankMemo(DocumentRow row) {
    if (!row.original().has("table")) return true;
    var columns = row.original().path("columns");
    for (int index = 0; index < columns.size(); index++) {
      if ("memo".equals(columns.get(index).path("field").asText()))
        return "blank".equals(row.original().path("cells").path(index).path("state").asText());
    }
    return false;
  }
}
