package com.greenhouse.backend.farm.material.repository;

import static com.greenhouse.backend.farm.material.domain.QMaterial.material;

import com.greenhouse.backend.farm.material.domain.Material;
import com.querydsl.core.BooleanBuilder;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.jpa.impl.JPAQueryFactory;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.support.PageableExecutionUtils;

@RequiredArgsConstructor
public class MaterialRepositoryImpl implements MaterialRepositoryCustom {

  private final JPAQueryFactory queryFactory;

  @Override
  public Page<Material> search(
      String keyword, String category, String manufacturer, Boolean active, Pageable pageable) {
    BooleanBuilder conditions = conditions(keyword, category, manufacturer, active);
    List<Material> content =
        queryFactory
            .selectFrom(material)
            .where(conditions)
            .orderBy(material.active.desc(), material.category.asc(), material.name.asc())
            .offset(pageable.getOffset())
            .limit(pageable.getPageSize())
            .fetch();
    // Skips the count query when the page itself shows the total (first or last page).
    return PageableExecutionUtils.getPage(
        content,
        pageable,
        () -> {
          Long total =
              queryFactory.select(material.id.count()).from(material).where(conditions).fetchOne();
          return total == null ? 0 : total;
        });
  }

  private BooleanBuilder conditions(
      String keyword, String category, String manufacturer, Boolean active) {
    return new BooleanBuilder()
        .and(keywordContains(keyword))
        .and(categoryEq(category))
        .and(manufacturerContains(manufacturer))
        .and(activeEq(active));
  }

  private BooleanBuilder keywordContains(String keyword) {
    if (isBlank(keyword)) {
      return null;
    }
    String normalizedKeyword = keyword.trim().toLowerCase();
    return new BooleanBuilder()
        .or(material.code.lower().contains(normalizedKeyword))
        .or(material.name.lower().contains(normalizedKeyword));
  }

  private BooleanExpression categoryEq(String category) {
    return isBlank(category) ? null : material.category.eq(category);
  }

  private BooleanExpression manufacturerContains(String manufacturer) {
    return isBlank(manufacturer)
        ? null
        : material.manufacturer.lower().contains(manufacturer.trim().toLowerCase());
  }

  private BooleanExpression activeEq(Boolean active) {
    return active == null ? null : material.active.eq(active);
  }

  private boolean isBlank(String value) {
    return value == null || value.isBlank();
  }
}
