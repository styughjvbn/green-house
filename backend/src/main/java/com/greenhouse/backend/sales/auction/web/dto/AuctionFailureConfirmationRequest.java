package com.greenhouse.backend.sales.auction.web.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

public record AuctionFailureConfirmationRequest(@NotNull @Positive Integer quantity) {}
