package com.example.planet_server.settings;
import java.util.Map;
import java.util.function.UnaryOperator;
public interface UserSettingsRepository {
    // The operator executes atomically; null means no settings document.
    Map<String, Object> transact(String uid, boolean requireProfile, UnaryOperator<Map<String, Object>> operation);
}
