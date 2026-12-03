package com.greenhouse.backend.sales.auction.domain.matching;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class AuctionMatchEvidence {
  private static final Pattern NUMERIC =
      Pattern.compile("([0-9]+)(?:\\s*[-~]\\s*([0-9]+))?\\s*(송이|대)?\\s*(이상|~)?");
  private static final Set<String> LABELS = Set.of("특상", "특", "상", "중", "하");
  private static final Set<String> VARIETIES =
      Set.of(
          "CA15", "럭키", "핑크레이디", "핑크러브", "레니마커스", "덴", "연", "혼합", "해피송", "미니퍼플", "아리송", "알로하",
          "트리포라레이디", "지고베타");
  private static final Set<String> MIX = Set.of("핑크러브", "미니퍼플", "아리송");
  private static final Map<String, String> ALIASES =
      Map.of("온시알로하", "알로하", "핑크레이디1", "핑크레이디", "지고베타디움", "지고베타", "기타", "혼합");

  private AuctionMatchEvidence() {}

  record Grade(int min, int max, String unit, String label) {
    boolean comparable(Grade other) {
      return other != null && (label != null) == (other.label != null);
    }

    boolean matches(Grade other) {
      return comparable(other)
          && (label != null
              ? label.equals(other.label)
              : (unit == null || other.unit == null || unit.equals(other.unit))
                  && min <= other.max
                  && other.min <= max);
    }

    boolean strictlyBelow(Grade other) {
      return other != null
          && label == null
          && other.label == null
          && (unit == null || other.unit == null || unit.equals(other.unit))
          && max < other.min;
    }
  }

  record Reading(
      Set<String> names,
      String family,
      Grade grade,
      Grade printedGrade,
      boolean inherited,
      boolean broad,
      boolean weakPurple,
      boolean codePurple,
      boolean memoNamed,
      boolean mixed) {
    boolean named() {
      return !names.isEmpty();
    }
  }

  static String key(String value) {
    return value == null
        ? ""
        : Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replaceAll("[\\s()·,~\\-]", "")
            .toUpperCase(Locale.ROOT);
  }

  static String variety(String value) {
    String key = key(value);
    return ALIASES.getOrDefault(key, key);
  }

  static boolean isKnownVariety(String name) {
    return VARIETIES.contains(variety(name));
  }

  static Grade grade(String raw) {
    if (raw == null || raw.isBlank()) return null;
    String value =
        Normalizer.normalize(raw.strip(), Normalizer.Form.NFKC).replace('～', '~').replace('–', '-');
    if (LABELS.contains(value)) return new Grade(0, 0, null, value);
    if (value.equals("외대")) return new Grade(1, 1, "대", null);
    var match = NUMERIC.matcher(value);
    if (!match.matches()) return null;
    try {
      int min = Integer.parseInt(match.group(1));
      int max =
          match.group(4) != null
              ? 99
              : match.group(2) != null ? Integer.parseInt(match.group(2)) : min;
      return min > 0 && max >= min ? new Grade(min, max, match.group(3), null) : null;
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  static Reading read(AuctionLotMatcher.Row row) {
    String printed = variety(row.item());
    String family = family(printed);
    String memo = variety(row.memo());
    boolean eumsung = "음성".equals(row.venue());
    String preferred =
        row.variety() != null && !row.variety().isBlank() ? row.variety() : row.item();
    String[] parts = preferred == null ? new String[0] : preferred.split("/", 2);
    String name = parts.length == 0 ? "" : variety(parts[0]);
    Grade suffix = !eumsung && parts.length == 2 ? grade(parts[1]) : null;
    Grade printedGrade = grade(row.grade());
    Grade quality = grade(row.quality());
    Grade memoGrade = grade(row.memo());
    Grade comparison =
        suffix != null
            ? suffix
            : quality != null
                ? quality
                : printedGrade != null
                        && (!eumsung
                            || !Set.of("특", "특상")
                                .contains(printedGrade.label() == null ? "" : printedGrade.label()))
                    ? printedGrade
                    : memoGrade;
    boolean explicit = row.variety() != null && !row.variety().isBlank();
    boolean broad =
        !explicit
            && (name.isEmpty()
                || !family.isEmpty() && name.equals(family) && !VARIETIES.contains(name));
    if (eumsung && !explicit && (broad || VARIETIES.contains(printed))) {
      if ("카틀레야".equals(family) && "아리송핑크".equals(memo)) {
        return new Reading(
            MIX,
            family,
            comparison,
            printedGrade,
            row.inheritedMemo(),
            true,
            false,
            false,
            true,
            true);
      }
      if ("레이디".equals(memo))
        memo = "온시디움".equals(family) ? "트리포라레이디" : "카틀레야".equals(family) ? "핑크레이디" : "";
      if ("퍼플".equals(memo) && !"온시디움".equals(family)) memo = "미니퍼플";
      if (VARIETIES.contains(memo))
        return new Reading(
            Set.of(memo),
            family,
            comparison,
            printedGrade,
            row.inheritedMemo(),
            false,
            false,
            false,
            true,
            false);
    }
    boolean weakPurple = eumsung && name.equals("퍼플") && memo.isEmpty();
    boolean codePurple =
        !eumsung
            && name.equals("퍼플")
            && (suffix != null || quality != null || printedGrade != null);
    Set<String> names =
        broad || weakPurple ? Set.of() : codePurple ? Set.of("퍼플", "미니퍼플") : Set.of(name);
    return new Reading(
        names,
        family,
        comparison,
        printedGrade,
        false,
        broad,
        weakPurple,
        codePurple,
        false,
        false);
  }

  static String family(String value) {
    String name = key(value);
    if (name.contains("온시") || name.contains("알로하") || name.contains("트리포라")) return "온시디움";
    if (name.contains("카틀레야") || name.contains("카틀레아") || name.contains("카들레아")) return "카틀레야";
    if (name.contains("덴드로") || name.equals("덴")) return "덴";
    return "";
  }

  static Integer suffixNumber(String number) {
    if (number == null) return null;
    String[] pieces = number.split("-");
    if (pieces.length < 2 || !pieces[pieces.length - 1].matches("[0-9]{1,6}")) return null;
    return Integer.valueOf(pieces[pieces.length - 1]);
  }

  static String prefix(String number) {
    return number == null || !number.contains("-")
        ? ""
        : number.substring(0, number.lastIndexOf('-'));
  }
}
