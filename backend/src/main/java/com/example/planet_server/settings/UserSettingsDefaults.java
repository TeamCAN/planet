package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsDefaults {
    private UserSettingsDefaults() {}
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
            "controls", Map.of("mouseSensitivity", 0.002, "invertY", false)));
    }
}
