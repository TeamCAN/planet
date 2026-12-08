package com.example.planet_server.settings;
import java.util.*;
import org.springframework.stereotype.Service;
@Service
public class UserSettingsService {
    private final UserSettingsRepository repository;
    public UserSettingsService(UserSettingsRepository repository) { this.repository = repository; }
    public Map<String, Object> get(String uid) {
        return repository.transact(uid, false, old -> UserSettingsMigration.normalize(old, System.currentTimeMillis()));
    }
    public Map<String, Object> patch(String uid, UpdateSettingsRequest request) {
        return repository.transact(uid, true, old -> {
            long now = System.currentTimeMillis();
            var current = UserSettingsMigration.normalize(old, now);
            long revision = ((Number) current.get("revision")).longValue();
            if (revision != request.expectedRevision())
                throw new SettingsApiException(409, "SETTINGS_REVISION_CONFLICT", "Settings changed elsewhere.", current);
            var next = new LinkedHashMap<>(current);
            request.changes().forEach((key, value) -> {
                if (key.equals("graphics")) next.put(key, value);
                else if (key.equals("hud")) {
                    var hud = new LinkedHashMap<Object, Object>((Map<?, ?>) current.get("hud"));
                    var changes = (Map<?, ?>) value;
                    if (changes.containsKey("rearView")) {
                        var rear = new LinkedHashMap<Object, Object>((Map<?, ?>) hud.get("rearView"));
                        rear.putAll((Map<?, ?>) changes.get("rearView"));
                        hud.put("rearView", rear);
                    }
                    next.put("hud", hud);
                }
                else {
                    var merged = new LinkedHashMap<Object, Object>((Map<?, ?>) current.get(key));
                    merged.putAll((Map<?, ?>) value);
                    next.put(key, merged);
                }
            });
            UserSettingsValidator.document(next);
            if (old != null && UserSettingsValidator.equal(current, next)) return current;
            if (revision >= 9007199254740991L) throw SettingsApiException.invalid("revision exhausted");
            next.put("revision", revision + 1); next.put("updatedAt", now);
            return next;
        });
    }
}
