package com.greenhouse.backend.analytics.dto;

import com.greenhouse.backend.sales.api.document.SalesPaymentCategory;
import java.time.LocalDate;

public record AnalyticsSlipSummaryResponse(
    Long id,
    LocalDate saleDate,
    String partnerName,
    Integer totalAmount,
    Long paidAmount,
    Long remainingAmount,
    String paymentStatus,
    SalesPaymentCategory paymentCategory,
    String salesStatus) {}
