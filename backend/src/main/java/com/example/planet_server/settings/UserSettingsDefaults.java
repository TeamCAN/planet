package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsDefaults {
    private UserSettingsDefaults() {}
    public static Map<String, Object> mobileLayout() {
        var ember = new LinkedHashMap<String, Object>();
        ember.put("stick", Map.of("x", .16, "y", .79));
        ember.put("jump", Map.of("x", .86, "y", .58));
        ember.put("boost", Map.of("x", .72, "y", .71));
        ember.put("prone", Map.of("x", .86, "y", .71));
        ember.put("switch", Map.of("x", .72, "y", .58));
        ember.put("reload", Map.of("x", .58, "y", .71));
        ember.put("aim", Map.of("x", .72, "y", .84));
        ember.put("fire", Map.of("x", .86, "y", .84));
        return splitMobileLayout(ember);
    }
    public static Map<String, Object> splitMobileLayout(Map<?, ?> legacy) {
        var snow = new LinkedHashMap<String, Object>();
        for (String id : List.of("stick", "jump", "boost", "prone")) snow.put(id, legacy.get(id));
        return Map.of("snow", snow, "ember", new LinkedHashMap<>(legacy));
    }
    public static Map<String, Object> create() {
        return new LinkedHashMap<>(Map.of(
            "schemaVersion", 2, "revision", 0L, "updatedAt", 0L,
            "graphics", Map.of("preset", "high", "values", Map.of(
                "resolution", Map.of("renderScale", 1.0, "maxDpr", 2),
                "particles", Map.of("density", 1.0),
                "shadows", Map.of("enabled", true, "cascades", 3, "mapSizes", List.of(4096, 2048, 2048), "maxDistance", 150),
                "postprocessing", Map.of("enabled", true, "dofEnabled", true, "radialBlurEnabled", true, "speedLinesEnabled", true),
                "water", Map.of("depthEnabled", true, "depthScale", 1))),
            "audio", Map.of("masterVolume", 0.0, "sfxVolume", 1.0, "musicVolume", 0.5),
            "controls", Map.of("mouseSensitivity", 0.002, "invertY", false, "mobileLayout", mobileLayout())));
    }
}
