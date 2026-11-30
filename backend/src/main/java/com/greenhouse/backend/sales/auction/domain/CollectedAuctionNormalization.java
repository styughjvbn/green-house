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
    String name = row.itemName();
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
