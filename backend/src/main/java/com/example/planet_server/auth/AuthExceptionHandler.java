package com.example.planet_server.auth;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class AuthExceptionHandler {

	@ExceptionHandler(AuthApiException.class)
	ResponseEntity<Map<String, String>> handleAuthError(AuthApiException error) {
		return ResponseEntity.status(error.getStatus()).body(Map.of("message", error.getMessage()));
	}

	@ExceptionHandler(MethodArgumentNotValidException.class)
	ResponseEntity<Map<String, String>> handleValidationError() {
		return ResponseEntity.badRequest().body(Map.of("message", "Enter a valid email and password of at least 6 characters."));
	}
}
