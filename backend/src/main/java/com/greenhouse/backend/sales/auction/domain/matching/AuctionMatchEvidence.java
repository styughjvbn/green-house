package com.greenhouse.backend.sales.auction.domain.matching;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.comparisonKey;

import com.greenhouse.backend.sales.auction.domain.AuctionGrade;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

final class AuctionMatchEvidence {
  private final Set<String> configuredVarieties;
  private final AuctionMatchingRules rules;
  private final Map<String, String> aliases = new HashMap<>();
  private final Map<String, String> genusAliases = new HashMap<>();
  private final Map<MemoKey, Set<String>> memoAliases = new HashMap<>();

  private record MemoKey(String market, String genus, String memo) {}

  AuctionMatchEvidence(AuctionMatchingRules rules) {
    this.rules = rules;
    rules
        .varietyAliases()
        .forEach((source, target) -> aliases.put(comparisonKey(source), comparisonKey(target)));
    rules
        .genusAliases()
        .forEach(
            (source, target) -> genusAliases.put(comparisonKey(source), comparisonKey(target)));
    configuredVarieties =
        rules.printedNamesAllowMemo().stream()
            .map(this::variety)
            .collect(Collectors.toUnmodifiableSet());
    for (var alias : rules.memoAliases())
      memoAliases.put(
          new MemoKey(alias.market(), comparisonKey(alias.genus()), comparisonKey(alias.source())),
          alias.varieties().stream().map(this::variety).collect(Collectors.toUnmodifiableSet()));
  }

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

  int maxRounds(String market) {
    return rules.forMarket(market).maxRounds();
  }

  String variety(String value) {
    String key = comparisonKey(value);
    return aliases.getOrDefault(key, key);
  }

  boolean isKnownVariety(String name) {
    return configuredVarieties.contains(variety(name));
  }

  String printedVariety(AuctionLotMatcher.Row row, Set<String> genera, Set<String> knownVarieties) {
    String preferred = preferredName(row);
    if (preferred == null || !requiredGenus(row, genera).isEmpty()) return "";
    String name = variety(preferred.split("/", 2)[0]);
    return row.variety() != null
            || configuredVarieties.contains(name)
            || knownVarieties.contains(name)
        ? name
        : "";
  }

  static AuctionGrade grade(String raw) {
    return AuctionGrade.parse(raw);
  }

  static String gradeKey(String raw) {
    var grade = grade(raw);
    return grade == null ? comparisonKey(raw) : grade.normalized();
  }

  Reading read(AuctionLotMatcher.Row row, String requiredGenus) {
    return read(row, requiredGenus, false, Set.of());
  }

  Reading readMemoFallback(
      AuctionLotMatcher.Row row, String requiredGenus, Set<String> lotVarieties) {
    return read(row, requiredGenus, true, lotVarieties);
  }

  private Reading read(
      AuctionLotMatcher.Row row,
      String requiredGenus,
      boolean useMemoFallback,
      Set<String> lotVarieties) {
    String printed = variety(row.item());
    String family = family(requiredGenus.isEmpty() ? printed : requiredGenus);
    String memo = variety(row.memo());
    if ("혼합".equals(comparisonKey(row.grade())) && (memo.isEmpty() || grade(row.memo()) != null))
      memo = "혼합";
    boolean eumsung = "음성".equals(row.venue());
    var profile = rules.forMarket(row.venue());
    String preferred = preferredName(row);
    String[] parts = preferred == null ? new String[0] : preferred.split("/", 2);
    String name = parts.length == 0 ? "" : variety(parts[0]);
    var suffix = parts.length == 2 ? grade(parts[1]) : null;
    var printedGrade = grade(row.grade());
    var quality = grade(row.quality());
    var memoGrade = grade(row.memo());
    var comparison =
        profile.gradeOrder().stream()
            .map(
                field ->
                    switch (field) {
                      case VARIETY_SUFFIX -> suffix;
                      case QUALITY -> quality;
                      case GRADE ->
                          printedGrade != null
                                  && printedGrade.label() != null
                                  && profile.ignoredPrintedGrades().stream()
                                      .map(AuctionMatchEvidence::gradeKey)
                                      .anyMatch(printedGrade.label()::equals)
                              ? null
                              : printedGrade;
                      case MEMO -> memoGrade;
                    })
            .filter(Objects::nonNull)
            .findFirst()
            .orElse(null);
    boolean explicit = row.variety() != null && !row.variety().isBlank();
    boolean broad =
        !requiredGenus.isEmpty()
            || !explicit
                && (name.isEmpty()
                    || !family.isEmpty()
                        && name.equals(family)
                        && !configuredVarieties.contains(name));
    var memoAlias =
        memoAliases.getOrDefault(
            new MemoKey(row.venue(), family, memo),
            memoAliases.get(new MemoKey(row.venue(), "", memo)));
    if ((profile.readMemoVariety() || memoAlias != null)
        && (useMemoFallback
            || !requiredGenus.isEmpty()
            || !explicit
                && (broad
                    || configuredVarieties.contains(printed)
                    || "혼합".equals(memo)
                    || memoAlias != null))) {
      var alias = memoAlias;
      if (alias != null && alias.size() > 1)
        return new Reading(
            alias,
            family,
            comparison,
            printedGrade,
            row.inheritedMemo(),
            true,
            false,
            false,
            true,
            true);
      if (alias != null && !alias.isEmpty())
        return new Reading(
            alias,
            family,
            comparison,
            printedGrade,
            row.inheritedMemo(),
            false,
            false,
            false,
            true,
            false);
      if (alias != null) memo = "";
      if (configuredVarieties.contains(memo) || useMemoFallback && lotVarieties.contains(memo))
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

  String requiredGenus(AuctionLotMatcher.Row row, Set<String> genera) {
    String preferred = preferredName(row);
    String name = preferred == null ? "" : comparisonKey(preferred.split("/", 2)[0]);
    String normalized = genusAliases.getOrDefault(name, name);
    return genera.contains(normalized) ? normalized : "";
  }

  private static String preferredName(AuctionLotMatcher.Row row) {
    return row.variety() != null && !row.variety().isBlank() ? row.variety() : row.item();
  }

  static String family(String value) {
    String name = comparisonKey(value);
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
