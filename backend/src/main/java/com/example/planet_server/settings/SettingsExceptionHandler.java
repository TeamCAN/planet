package com.example.planet_server.settings;
import java.util.*;
import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;
@RestControllerAdvice(assignableTypes = UserSettingsController.class)
@Order(-1)
public class SettingsExceptionHandler {
    @ExceptionHandler(SettingsApiException.class)
    public ResponseEntity<Map<String, Object>> handle(SettingsApiException error) {
        var body = new LinkedHashMap<String, Object>();
        body.put("code", error.code); body.put("message", error.getMessage()); body.put("fieldErrors", Map.of());
        if (error.current != null) body.put("current", error.current);
        return ResponseEntity.status(error.status).header("Cache-Control", "no-store").body(body);
    }
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> malformed() { return handle(SettingsApiException.invalid("JSON")); }
}
