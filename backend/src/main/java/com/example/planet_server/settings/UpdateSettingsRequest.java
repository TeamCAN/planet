package com.example.planet_server.settings;
import java.util.Map;
public record UpdateSettingsRequest(long expectedRevision, Map<String, Object> changes) {
    public static UpdateSettingsRequest parse(Map<String, Object> body) {
        UserSettingsValidator.object(body, "request", false, "schemaVersion", "expectedRevision", "changes");
        if (UserSettingsValidator.integer(body.get("schemaVersion"), "schemaVersion") != 2)
            throw new SettingsApiException(409, "SETTINGS_SCHEMA_UNSUPPORTED", "Unsupported settings version.");
        long revision = UserSettingsValidator.integer(body.get("expectedRevision"), "expectedRevision");
        var changes = UserSettingsValidator.object(body.get("changes"), "changes", true, "graphics", "audio", "controls");
        UserSettingsValidator.changes(changes);
        if (changes.isEmpty() || changes.values().stream().allMatch(v -> v instanceof Map<?, ?> m && m.isEmpty()))
            throw SettingsApiException.invalid("changes must not be empty");
        return new UpdateSettingsRequest(revision, changes);
    }
}
