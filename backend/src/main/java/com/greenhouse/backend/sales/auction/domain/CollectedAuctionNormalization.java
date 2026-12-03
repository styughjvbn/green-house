package com.greenhouse.backend.sales.auction.domain;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

public final class CollectedAuctionNormalization {

  private static final Pattern YANGJAE = Pattern.compile("^(.+?)/(.+)$");

  private CollectedAuctionNormalization() {}

  public record Grade(int count, String unit, boolean minimum) {}

  public record Comparison(
      String name,
      Grade flowers,
      Grade stems,
      String memo,
      boolean conflictingGrade,
      String normalizedGrade) {}

  public static String market(String raw) {
    if (raw == null || raw.isBlank()) return null;
    String value = raw.trim();
    if (value.contains("음성")) return "음성";
    if (value.contains("양재") || value.equals("유통")) return "유통(양재)";
    return value;
  }

  public static String nameKey(String name) {
    return name == null
        ? ""
        : Normalizer.normalize(name, Normalizer.Form.NFKC)
            .toLowerCase(Locale.ROOT)
            .replaceAll("\\s+", "");
  }

  public static boolean missingHorizontalStrokes(String reading, String candidate) {
    if (reading.length() != candidate.length()) return false;
    int strokes = 0;
    int syllablesPerInitial = 21 * 28;
    for (int index = 0; index < reading.length(); index++) {
      char before = reading.charAt(index);
      char after = candidate.charAt(index);
      if (before == after) continue;
      if (before < 0xac00 || before > 0xd7a3 || after < 0xac00 || after > 0xd7a3) return false;
      int read = before - 0xac00;
      int expected = after - 0xac00;
      if (read % 28 != expected % 28) return false;
      int readInitial = read / syllablesPerInitial;
      int expectedInitial = expected / syllablesPerInitial;
      if (readInitial != expectedInitial) {
        if (readInitial != 3 || expectedInitial != 16) return false; // ㄷ to ㅌ
        strokes++;
      }
      int readVowel = (read % syllablesPerInitial) / 28;
      int expectedVowel = (expected % syllablesPerInitial) / 28;
      if (readVowel != expectedVowel) {
        if (!(readVowel == 0 && expectedVowel == 2 || readVowel == 20 && expectedVowel == 0))
          return false; // ㅏ to ㅑ or ㅣ to ㅏ
        strokes++;
      }
      if (strokes > 2) return false;
    }
    return strokes > 0;
  }

  public static String normalizedGrade(String value) {
    var grade = AuctionGrade.parse(value);
    return grade == null ? null : grade.normalized();
  }

  public static Comparison compare(CollectedAuctionRow row, String effectiveMemo) {
    return compare(row, effectiveMemo, row.itemName());
  }

  public static Comparison compare(CollectedAuctionRow row, String effectiveMemo, String itemName) {
    String name = itemName;
    var grades = new ArrayList<AuctionGrade>();
    if ("유통(양재)".equals(row.market()) && name != null) {
      var code = YANGJAE.matcher(name);
      if (code.matches()) {
        var suffix = AuctionGrade.parse(code.group(2));
        if (suffix != null && suffix.label() == null) {
          name = code.group(1);
          grades.add(new AuctionGrade(suffix.min(), suffix.max(), "송이", null));
        }
      }
    }
    var printed = AuctionGrade.parse(row.grade());
    grades.add(AuctionGrade.parse(row.quality()));
    grades.add(printed);
    grades.add(AuctionGrade.parse(effectiveMemo));
    var numeric = grades.stream().filter(grade -> grade != null && grade.label() == null).toList();
    int min = numeric.stream().mapToInt(AuctionGrade::min).max().orElse(0);
    int max = numeric.stream().mapToInt(AuctionGrade::max).min().orElse(0);
    boolean conflict = min > max;
    String normalized =
        !numeric.isEmpty() && !conflict
            ? new AuctionGrade(min, max, null, null).normalized()
            : numeric.isEmpty() ? normalizedGrade(row.grade()) : null;
    String memo = effectiveMemo;
    if ((memo == null || memo.isBlank()) && "혼합".equals(nameKey(row.grade()))) memo = "혼합";
    return new Comparison(
        name, legacyGrade(numeric, "송이"), legacyGrade(numeric, "대"), memo, conflict, normalized);
  }

  private static Grade legacyGrade(List<AuctionGrade> grades, String unit) {
    return grades.stream()
        .filter(grade -> unit.equals(grade.unit()))
        .min(Comparator.comparingLong(grade -> (long) grade.max() - grade.min()))
        .map(grade -> new Grade(grade.min(), unit, grade.max() == Integer.MAX_VALUE))
        .orElse(null);
  }
}
