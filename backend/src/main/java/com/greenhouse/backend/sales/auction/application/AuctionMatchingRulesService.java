package com.greenhouse.backend.sales.auction.application;

import static com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.comparisonKey;

import com.greenhouse.backend.common.exception.ConflictException;
import com.greenhouse.backend.sales.auction.domain.CollectedAuctionNormalization;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.GradeField;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.MarketRule;
import com.greenhouse.backend.sales.auction.domain.matching.AuctionMatchingRules.MemoAlias;
import com.greenhouse.backend.sales.auction.repository.AuctionMatchingRulesRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuctionMatchingRulesService {
  private final AuctionMatchingRulesRepository repository;

  public record UpdateRules(
      @Positive long version,
      @NotNull @Size(max = 200)
          Map<@NotBlank @Size(max = 150) String, @NotBlank @Size(max = 150) String> varietyAliases,
      @NotNull @Size(max = 200)
          Map<@NotBlank @Size(max = 150) String, @NotBlank @Size(max = 150) String> genusAliases,
      @NotNull @Size(max = 200) List<@NotNull @Valid MemoRule> memoAliases,
      @NotNull @Size(min = 2, max = 2) List<@NotNull @Valid MarketSettings> markets,
      @NotNull @Size(max = 300) Set<@NotBlank @Size(max = 150) String> printedNamesAllowMemo) {}

  public record MarketSettings(
      @NotBlank String market,
      boolean inheritMemo,
      boolean readMemoVariety,
      @Min(1) @Max(30) int maxRounds,
      @NotNull @Size(min = 1, max = 4) List<@NotNull GradeField> gradeOrder,
      @NotNull @Size(max = 5) Set<@NotBlank @Size(max = 10) String> ignoredPrintedGrades) {}

  public record MemoRule(
      @NotBlank @Size(max = 150) String market,
      @Size(max = 150) String genus,
      @NotBlank @Size(max = 150) String source,
      @NotNull @Size(max = 20) Set<@NotBlank @Size(max = 150) String> varieties) {}

  @Transactional(readOnly = true)
  public AuctionMatchingRules current() {
    return repository.current();
  }

  @Transactional
  public AuctionMatchingRules update(UpdateRules request) {
    validateAliases(request.varietyAliases());
    validateAliases(request.genusAliases());
    var memoKeys = new HashSet<List<String>>();
    var memoAliases =
        request.memoAliases().stream()
            .map(
                alias -> {
                  var market = CollectedAuctionNormalization.market(alias.market());
                  var key =
                      List.of(market, comparisonKey(alias.genus()), comparisonKey(alias.source()));
                  if (key.getLast().isEmpty()
                      || !memoKeys.add(key)
                      || alias.varieties().stream()
                          .map(AuctionMatchingRules::comparisonKey)
                          .anyMatch(String::isEmpty))
                    throw new IllegalArgumentException("메모 별칭의 경매장·속·입력값과 대상 품종을 확인해주세요.");
                  return new MemoAlias(
                      market, alias.genus(), alias.source(), Set.copyOf(alias.varieties()));
                })
            .toList();
    if (request.version() == Long.MAX_VALUE)
      throw new IllegalArgumentException("경매 매칭 규칙 버전을 확인해주세요.");
    var marketNames = new HashSet<String>();
    var markets =
        request.markets().stream()
            .map(
                market -> {
                  var name = CollectedAuctionNormalization.market(market.market());
                  if (!Set.of("음성", "유통(양재)").contains(name)
                      || !marketNames.add(name)
                      || market.gradeOrder().size() != new HashSet<>(market.gradeOrder()).size())
                    throw new IllegalArgumentException("경매장과 규격 비교 순서를 확인해주세요.");
                  return new MarketRule(
                      name,
                      market.inheritMemo(),
                      market.readMemoVariety(),
                      market.maxRounds(),
                      List.copyOf(market.gradeOrder()),
                      Set.copyOf(market.ignoredPrintedGrades()));
                })
            .toList();
    var updated =
        new AuctionMatchingRules(
            request.version() + 1,
            request.varietyAliases(),
            request.genusAliases(),
            memoAliases,
            markets,
            request.printedNamesAllowMemo());
    if (!repository.append(updated))
      throw new ConflictException(
          "AUCTION_MATCHING_RULES_CHANGED", "매칭 규칙이 변경됐습니다. 최신 규칙을 다시 확인해주세요.");
    return updated;
  }

  private static void validateAliases(Map<String, String> aliases) {
    var keys = new HashSet<String>();
    aliases.forEach(
        (source, target) -> {
          var key = comparisonKey(source);
          if (key.isEmpty() || !keys.add(key) || comparisonKey(target).isEmpty())
            throw new IllegalArgumentException("같은 표기가 여러 번 등록됐거나 별칭이 비어 있습니다.");
        });
  }
}
