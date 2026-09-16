package com.example.planet_server.settings;
import java.util.Map;
public class SettingsApiException extends RuntimeException {
    public final int status;
    public final String code;
    public final Map<String, Object> current;
    public SettingsApiException(int status, String code, String message) { this(status, code, message, null); }
    public SettingsApiException(int status, String code, String message, Map<String, Object> current) {
        super(message); this.status = status; this.code = code; this.current = current;
    }
    static SettingsApiException invalid(String path) {
        return new SettingsApiException(400, "SETTINGS_VALIDATION_FAILED", "Invalid settings: " + path);
    }
}
