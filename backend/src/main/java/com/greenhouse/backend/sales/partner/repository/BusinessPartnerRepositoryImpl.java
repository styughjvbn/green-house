package com.greenhouse.backend.sales.partner.repository;

import static com.greenhouse.backend.sales.partner.domain.QBusinessPartner.businessPartner;

import com.greenhouse.backend.common.persistence.UniquePrefixCandidates;
import com.greenhouse.backend.sales.api.partner.PartnerTextMatch;
import com.greenhouse.backend.sales.api.partner.PartnerTextSearch;
import com.greenhouse.backend.sales.api.partner.PartnerType;
import com.greenhouse.backend.sales.partner.domain.BusinessPartner;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.Expression;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.core.types.dsl.CaseBuilder;
import com.querydsl.core.types.dsl.Expressions;
import com.querydsl.jpa.impl.JPAQueryFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.support.PageableExecutionUtils;

@RequiredArgsConstructor
public class BusinessPartnerRepositoryImpl implements BusinessPartnerRepositoryCustom {

  private static final List<String> SEARCH_SPACES =
      List.of(" ", "\t", "\n", "\r", "\u00a0", "\u3000");

  private final JPAQueryFactory queryFactory;

  @Override
  public List<BusinessPartner> searchCandidates(String keyword, Boolean auctionHouse, int limit) {
    if (keyword == null || keyword.isBlank()) return List.of();
    String query = keyword.trim().toLowerCase(Locale.ROOT);
    String compactQuery = query;
    var compactName = businessPartner.name.lower();
    for (String space : SEARCH_SPACES) {
      compactQuery = compactQuery.replace(space, "");
      compactName = Expressions.stringTemplate("replace({0}, {1}, '')", compactName, space);
    }
    if (compactQuery.isEmpty()) return List.of();
    var fullMatch = compactName.contains(compactQuery);
    var relevance =
        new CaseBuilder()
            .when(compactName.eq(compactQuery))
            .then(0)
            .when(fullMatch)
            .then(1)
            .otherwise(2);
    var originalMatch =
        new CaseBuilder()
            .when(businessPartner.name.lower().eq(query))
            .then(0)
            .when(businessPartner.name.lower().contains(query))
            .then(1)
            .otherwise(2);
    var conditions = new BooleanBuilder(businessPartner.active.isTrue());
    if (auctionHouse != null)
      conditions.and(
          auctionHouse
              ? businessPartner.partnerType.eq(PartnerType.AUCTION_HOUSE)
              : businessPartner.partnerType.ne(PartnerType.AUCTION_HOUSE));
    var searchableName = compactName;
    var uniqueIds =
        UniquePrefixCandidates.findIds(
            queryFactory,
            businessPartner,
            businessPartner.id,
            compactQuery,
            searchableName::contains,
            conditions);
    conditions.and(fullMatch.or(businessPartner.id.in(uniqueIds)));
    return queryFactory
        .selectFrom(businessPartner)
        .where(conditions)
        .orderBy(
            relevance.asc(),
            originalMatch.asc(),
            businessPartner.name.asc(),
            businessPartner.id.asc())
        .limit(Math.clamp(limit, 1, 20))
        .fetch();
  }

  @Override
  public List<Long> findMatchingIds(PartnerTextMatch match, String value, long afterId, int limit) {
    return queryFactory
        .select(businessPartner.id)
        .from(businessPartner)
        .where(businessPartner.id.gt(afterId), textCondition(new PartnerTextSearch(match, value)))
        .orderBy(businessPartner.id.asc())
        .limit(limit)
        .fetch();
  }

  @Override
  public List<PartnerSearchMatchRow> findMatchingIds(
      List<PartnerTextSearch> searches, long afterId, int limit) {
    var conditions = searches.stream().map(this::textCondition).toList();
    var matchingAny = new BooleanBuilder();
    var fields = new ArrayList<Expression<?>>();
    fields.add(businessPartner.id);
    conditions.forEach(
        condition -> {
          matchingAny.or(condition);
          fields.add(condition);
        });
    return queryFactory
        .select(fields.toArray(Expression[]::new))
        .from(businessPartner)
        .where(businessPartner.id.gt(afterId), matchingAny)
        .orderBy(businessPartner.id.asc())
        .limit(limit)
        .fetch()
        .stream()
        .map(
            row -> {
              var matchedIndexes = new ArrayList<Integer>();
              for (int i = 0; i < conditions.size(); i++) {
                if (Boolean.TRUE.equals(row.get(i + 1, Boolean.class))) matchedIndexes.add(i);
              }
              return new PartnerSearchMatchRow(row.get(0, Long.class), List.copyOf(matchedIndexes));
            })
        .toList();
  }

  private BooleanExpression textCondition(PartnerTextSearch search) {
    var value = search.value();
    return switch (search.match()) {
      case CONTACT_CONTAINS ->
          businessPartner
              .name
              .lower()
              .contains(value)
              .or(businessPartner.ownerName.lower().contains(value))
              .or(businessPartner.phone.lower().contains(value));
      case NAME_CONTAINS -> businessPartner.name.lower().contains(value);
      case NAME_PREFIX -> businessPartner.name.lower().startsWith(value);
      case NAME_EXACT -> businessPartner.name.equalsIgnoreCase(value);
    };
  }

  @Override
  public List<BusinessPartner> findActiveByName(
      String keyword, PartnerType partnerType, int limit) {
    return queryFactory
        .selectFrom(businessPartner)
        .where(
            businessPartner.active.isTrue(),
            partnerTypeEq(partnerType),
            keyword == null || keyword.isBlank()
                ? null
                : businessPartner.name.containsIgnoreCase(keyword.trim()))
        .orderBy(businessPartner.name.asc(), businessPartner.id.asc())
        .limit(limit)
        .fetch();
  }

  @Override
  public Page<BusinessPartner> searchPage(
      String keyword,
      PartnerType partnerType,
      Boolean active,
      Boolean auctionHouse,
      Pageable pageable) {
    BooleanBuilder conditions = conditions(keyword, partnerType, active);
    if (auctionHouse != null) {
      conditions.and(
          auctionHouse
              ? businessPartner.partnerType.eq(PartnerType.AUCTION_HOUSE)
              : businessPartner.partnerType.ne(PartnerType.AUCTION_HOUSE));
    }
    List<BusinessPartner> content =
        queryFactory
            .selectFrom(businessPartner)
            .where(conditions)
            .orderBy(businessPartner.name.asc(), businessPartner.id.asc())
            .offset(pageable.getOffset())
            .limit(pageable.getPageSize())
            .fetch();
    // Skips the count query when the page itself shows the total (first or last page).
    return PageableExecutionUtils.getPage(
        content,
        pageable,
        () -> {
          Long total =
              queryFactory
                  .select(businessPartner.id.count())
                  .from(businessPartner)
                  .where(conditions)
                  .fetchOne();
          return total == null ? 0 : total;
        });
  }

  private BooleanBuilder conditions(String keyword, PartnerType partnerType, Boolean active) {
    return new BooleanBuilder()
        .and(keywordContains(keyword))
        .and(partnerTypeEq(partnerType))
        .and(activeEq(active));
  }

  private BooleanBuilder keywordContains(String keyword) {
    if (keyword == null || keyword.isBlank()) {
      return null;
    }
    String normalized = keyword.trim().toLowerCase(Locale.ROOT);
    return new BooleanBuilder()
        .or(businessPartner.name.lower().contains(normalized))
        .or(businessPartner.ownerName.lower().contains(normalized))
        .or(businessPartner.phone.lower().contains(normalized))
        .or(businessPartner.address.lower().contains(normalized))
        .or(businessPartner.memo.lower().contains(normalized));
  }

  private BooleanExpression partnerTypeEq(PartnerType partnerType) {
    return partnerType == null ? null : businessPartner.partnerType.eq(partnerType);
  }

  private BooleanExpression activeEq(Boolean active) {
    return active == null ? null : businessPartner.active.eq(active);
  }
}
