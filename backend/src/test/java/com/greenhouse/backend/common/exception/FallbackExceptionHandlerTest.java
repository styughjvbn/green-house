package com.greenhouse.backend.common.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;

class FallbackExceptionHandlerTest {

  private final FallbackExceptionHandler handler = new FallbackExceptionHandler();

  @Test
  void unexpectedFailureUsesTheCommonErrorShape() throws Exception {
    var response = handler.handleUnexpected(new IllegalStateException("internal detail"));

    assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
    assertThat(response.getBody().error().code()).isEqualTo("INTERNAL_ERROR");
    assertThat(response.getBody().error().message()).doesNotContain("internal detail");
  }

  @Test
  void securityAndFrameworkExceptionsKeepTheirOwnResolvers() {
    var accessDenied = new AccessDeniedException("denied");
    var methodNotSupported = new HttpRequestMethodNotSupportedException(HttpMethod.PATCH.name());
    var unreadable =
        new HttpMessageNotReadableException("bad body", new MockHttpInputMessage(new byte[0]));

    assertThatThrownBy(() -> handler.handleUnexpected(accessDenied)).isSameAs(accessDenied);
    assertThatThrownBy(() -> handler.handleUnexpected(methodNotSupported))
        .isSameAs(methodNotSupported);
    assertThatThrownBy(() -> handler.handleUnexpected(unreadable)).isSameAs(unreadable);
  }

  @Test
  void fallbackRunsAfterTheDomainAdvice() {
    int fallback = FallbackExceptionHandler.class.getAnnotation(Order.class).value();
    int global = GlobalExceptionHandler.class.getAnnotation(Order.class).value();

    assertThat(fallback).isEqualTo(Ordered.LOWEST_PRECEDENCE);
    assertThat(global).isLessThan(fallback);
  }
}
