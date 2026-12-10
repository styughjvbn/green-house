package com.greenhouse.backend.common.exception;

import com.greenhouse.backend.common.api.ErrorResponse;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.TypeMismatchException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageConversionException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

/**
 * Last-resort handler: unexpected failures still answer with the common {@link ErrorResponse}
 * shape. Security and Spring MVC exceptions are rethrown so their existing resolvers keep their
 * status codes (401/403, 404, 405, 415 and so on).
 */
@Slf4j
@RestControllerAdvice
@Order(Ordered.LOWEST_PRECEDENCE)
public class FallbackExceptionHandler {

  @ExceptionHandler(Exception.class)
  ResponseEntity<ErrorResponse> handleUnexpected(Exception exception) throws Exception {
    if (isHandledElsewhere(exception)) {
      throw exception;
    }
    log.error("Unhandled request failure", exception);
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
        .body(
            ErrorResponse.of(
                "INTERNAL_ERROR", "요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.", List.of()));
  }

  private static boolean isHandledElsewhere(Exception exception) {
    return exception instanceof org.springframework.web.ErrorResponse
        || exception instanceof HttpMessageConversionException
        || exception instanceof TypeMismatchException
        || exception instanceof AccessDeniedException
        || exception instanceof AuthenticationException
        || exception instanceof AsyncRequestNotUsableException;
  }
}
