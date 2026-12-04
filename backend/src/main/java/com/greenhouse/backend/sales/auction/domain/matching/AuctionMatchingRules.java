package com.greenhouse.backend.sales.auction.domain.matching;

import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public record AuctionMatchingRules(
    long version,
    Map<String, String> varietyAliases,
    Map<String, String> genusAliases,
    List<MemoAlias> memoAliases,
    List<MarketRule> markets,
    Set<String> printedNamesAllowMemo) {

  public enum GradeField {
    VARIETY_SUFFIX,
    QUALITY,
    GRADE,
    MEMO
  }

  public record MarketRule(
      String market,
      boolean inheritMemo,
      boolean readMemoVariety,
      int maxRounds,
      List<GradeField> gradeOrder,
      Set<String> ignoredPrintedGrades) {}

  public MarketRule forMarket(String market) {
    return markets.stream().filter(rule -> rule.market().equals(market)).findFirst().orElseThrow();
  }

  public boolean inheritsMemo(String market) {
    return markets.stream().anyMatch(rule -> rule.inheritMemo() && rule.market().equals(market));
  }

  public record MemoAlias(String market, String genus, String source, Set<String> varieties) {}

  public static String comparisonKey(String value) {
    return value == null
        ? ""
        : Normalizer.normalize(value, Normalizer.Form.NFKC)
            .replaceAll("[\\s()·,~\\-]", "")
            .toUpperCase(Locale.ROOT);
  }

  public AuctionMatchingRules {
    varietyAliases = Map.copyOf(varietyAliases);
    genusAliases = Map.copyOf(genusAliases);
    memoAliases = List.copyOf(memoAliases);
    markets = List.copyOf(markets);
    printedNamesAllowMemo = Set.copyOf(printedNamesAllowMemo);
  }
}
