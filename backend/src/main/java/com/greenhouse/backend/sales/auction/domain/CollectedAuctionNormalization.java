package com.greenhouse.backend.sales.auction.domain;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

public final class CollectedAuctionNormalization {

  private static final Pattern YANGJAE = Pattern.compile("^(.+?)/(02)$");
  private static final Pattern GRADE = Pattern.compile("([0-9]+)\\s*(송이|대)\\s*(이상|~)?");

  private CollectedAuctionNormalization() {}

  public record Grade(int count, String unit, boolean minimum) {
    public boolean accepts(Grade candidate) {
      return unit.equals(candidate.unit)
          && (minimum
              ? candidate.count >= count
              : candidate.minimum ? count >= candidate.count : count == candidate.count);
    }
  }

  public record Comparison(
      String name, Grade flowers, Grade stems, String memo, boolean conflictingGrade) {}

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

  public static Grade grade(String value) {
    if (value == null) return null;
    var parsed = GRADE.matcher(value.trim());
    if (!parsed.matches()) return null;
    try {
      return new Grade(Integer.parseInt(parsed.group(1)), parsed.group(2), parsed.group(3) != null);
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  public static Comparison compare(CollectedAuctionRow row, String effectiveMemo) {
    return compare(row, effectiveMemo, row.itemName());
  }

  public static Comparison compare(CollectedAuctionRow row, String effectiveMemo, String itemName) {
    String name = itemName;
    var grades = new ArrayList<Grade>();
    if ("유통(양재)".equals(row.market()) && name != null) {
      var code = YANGJAE.matcher(name);
      if (code.matches() && Integer.parseInt(code.group(2)) > 0) {
        name = code.group(1);
        grades.add(new Grade(Integer.parseInt(code.group(2)), "송이", false));
      }
    }
    grades.add(grade(row.grade()));
    grades.add(grade(row.quality()));
    grades.add(grade(effectiveMemo));
    var flowers =
        grades.stream()
            .filter(value -> value != null && value.unit().equals("송이"))
            .distinct()
            .toList();
    var stems =
        grades.stream()
            .filter(value -> value != null && value.unit().equals("대"))
            .distinct()
            .toList();
    return new Comparison(
        name,
        specificGrade(flowers),
        specificGrade(stems),
        effectiveMemo,
        conflicts(flowers) || conflicts(stems));
  }

  private static Grade specificGrade(List<Grade> grades) {
    return grades.stream()
        .min(
            Comparator.comparing(Grade::minimum)
                .thenComparing(Comparator.comparingInt(Grade::count).reversed()))
        .orElse(null);
  }

  private static boolean conflicts(List<Grade> grades) {
    var knownGrade = specificGrade(grades);
    return knownGrade != null
        && !knownGrade.minimum()
        && grades.stream().anyMatch(value -> !knownGrade.accepts(value));
  }
}
