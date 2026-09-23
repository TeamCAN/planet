package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsMigration {
    private UserSettingsMigration() {}
    public static Map<String, Object> normalize(Map<String, Object> raw, long now) {
        if (raw == null) return UserSettingsDefaults.create();
        if (raw.containsKey("schemaVersion")) {
            if (!(raw.get("schemaVersion") instanceof Number n) || n.doubleValue() != 2)
                throw new SettingsApiException(409, "SETTINGS_SCHEMA_UNSUPPORTED", "Unsupported stored settings version.");
            try { UserSettingsValidator.document(raw); }
            catch (RuntimeException error) { throw new SettingsApiException(503, "SETTINGS_DATA_INVALID", "Stored settings require repair."); }
            return raw;
        }
        var result = UserSettingsDefaults.create();
        for (String section : List.of("audio", "controls")) {
            var defaults = new LinkedHashMap<>(UserSettingsValidator.object(result.get(section), section, true,
                section.equals("audio") ? new String[]{"masterVolume", "sfxVolume", "musicVolume"} : new String[]{"mouseSensitivity", "invertY"}));
            if (raw.get(section) instanceof Map<?, ?> old) {
                for (String key : defaults.keySet()) {
                    if (!old.containsKey(key) || old.get(key) == null) continue;
                    try {
                        UserSettingsValidator.changes(Map.of(section, Map.of(key, old.get(key))));
                        defaults.put(key, old.get(key));
                    } catch (SettingsApiException ignored) { /* Invalid legacy fields keep defaults. */ }
                }
            }
            result.put(section, defaults);
        }
        result.put("revision", 1L); result.put("updatedAt", now);
        return result;
    }
}
