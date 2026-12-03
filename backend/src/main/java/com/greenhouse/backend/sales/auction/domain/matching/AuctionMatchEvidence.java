package com.greenhouse.backend.sales.auction.domain.matching;

import com.greenhouse.backend.sales.auction.domain.AuctionGrade;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class AuctionMatchEvidence {
  private static final Set<String> VARIETIES =
      Set.of(
          "CA15", "럭키", "핑크레이디", "핑크러브", "레니마커스", "덴", "연", "혼합", "해피송", "미니퍼플", "아리송", "알로하",
          "트리포라레이디", "지고베타");
  private static final Set<String> MIX = Set.of("핑크러브", "미니퍼플", "아리송");
  private static final Map<String, String> ALIASES =
      Map.of("온시알로하", "알로하", "핑크레이디1", "핑크레이디", "지고베타디움", "지고베타", "기타", "혼합");

  private AuctionMatchEvidence() {}

  record Reading(
      Set<String> names,
      String family,
      AuctionGrade grade,
      AuctionGrade printedGrade,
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

  static AuctionGrade grade(String raw) {
    return AuctionGrade.parse(raw);
  }

  static String gradeKey(String raw) {
    var grade = grade(raw);
    return grade == null ? key(raw) : grade.normalized();
  }

  static Reading read(AuctionLotMatcher.Row row) {
    String printed = variety(row.item());
    String family = family(printed);
    String memo = variety(row.memo());
    if ("혼합".equals(key(row.grade())) && (memo.isEmpty() || grade(row.memo()) != null)) memo = "혼합";
    boolean eumsung = "음성".equals(row.venue());
    String preferred =
        row.variety() != null && !row.variety().isBlank() ? row.variety() : row.item();
    String[] parts = preferred == null ? new String[0] : preferred.split("/", 2);
    String name = parts.length == 0 ? "" : variety(parts[0]);
    AuctionGrade suffix = !eumsung && parts.length == 2 ? grade(parts[1]) : null;
    AuctionGrade printedGrade = grade(row.grade());
    AuctionGrade quality = grade(row.quality());
    AuctionGrade memoGrade = grade(row.memo());
    AuctionGrade comparison =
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
    if (eumsung && !explicit && (broad || VARIETIES.contains(printed) || "혼합".equals(memo))) {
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
