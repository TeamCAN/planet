package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsMigration {
    private UserSettingsMigration() {}
    public static Map<String, Object> normalize(Map<String, Object> raw, long now) {
        if (raw == null) return UserSettingsDefaults.create();
        if (raw.containsKey("schemaVersion")) {
            if (!(raw.get("schemaVersion") instanceof Number n) || n.doubleValue() != 2)
                throw new SettingsApiException(409, "SETTINGS_SCHEMA_UNSUPPORTED", "Unsupported stored settings version.");
            var normalized = new LinkedHashMap<>(raw);
            if (!raw.containsKey("hud")) normalized.put("hud", Map.of("rearView", UserSettingsDefaults.rearView()));
            else if (raw.get("hud") instanceof Map<?, ?> hud && !hud.containsKey("rearView")) {
                var updatedHud = new LinkedHashMap<Object, Object>(hud);
                updatedHud.put("rearView", UserSettingsDefaults.rearView());
                normalized.put("hud", updatedHud);
            }
            if (raw.get("controls") instanceof Map<?, ?> controls) {
                var updatedControls = new LinkedHashMap<String, Object>();
                controls.forEach((key, value) -> updatedControls.put((String) key, value));
                if (!controls.containsKey("mobileLayout")) updatedControls.put("mobileLayout", UserSettingsDefaults.mobileLayout());
                else if (controls.get("mobileLayout") instanceof Map<?, ?> legacy && legacy.containsKey("stick"))
                    updatedControls.put("mobileLayout", UserSettingsDefaults.splitMobileLayout(legacy));
                else if (controls.get("mobileLayout") instanceof Map<?, ?> layouts && layouts.containsKey("ember")
                    && !UserSettingsDefaults.isCurrentEmberLayout(layouts.get("ember"))) {
                    var upgraded = new LinkedHashMap<String, Object>();
                    layouts.forEach((key, value) -> upgraded.put((String) key, value));
                    var skills = UserSettingsDefaults.upgradeEmberSkills(layouts.get("ember"));
                    upgraded.put("ember", UserSettingsDefaults.isCurrentEmberLayout(skills) ? skills : UserSettingsDefaults.emberLayout());
                    updatedControls.put("mobileLayout", upgraded);
                }
                normalized.put("controls", updatedControls);
            }
            try { UserSettingsValidator.document(normalized); }
            catch (RuntimeException error) { throw new SettingsApiException(503, "SETTINGS_DATA_INVALID", "Stored settings require repair."); }
            return normalized;
        }
        var result = UserSettingsDefaults.create();
        for (String section : List.of("audio", "controls")) {
            var defaults = new LinkedHashMap<>(UserSettingsValidator.object(result.get(section), section, true,
                section.equals("audio") ? new String[]{"masterVolume", "sfxVolume", "musicVolume"} : new String[]{"mouseSensitivity", "invertY", "mobileLayout"}));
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
