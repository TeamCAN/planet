package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsDefaults {
    private UserSettingsDefaults() {}
    public static Map<String, Object> rearView() {
        return Map.of("enabled", true, "position", "top-center", "size", "medium", "horizontalOffset", 0.0, "topMargin", .03);
    }
    public static final List<String> SNOW_CONTROL_IDS = List.of("stick", "jump", "boost", "prone");
    public static final List<String> EMBER_CONTROL_IDS =
        List.of("stick", "sprint", "fireLeft", "fire", "aim", "jump", "prone", "reload", "weapons", "blink", "shield");
    public static Map<String, Object> mobileLayout() {
        var snow = new LinkedHashMap<String, Object>();
        snow.put("stick", Map.of("x", .16, "y", .79));
        snow.put("jump", Map.of("x", .86, "y", .58));
        snow.put("boost", Map.of("x", .72, "y", .71));
        snow.put("prone", Map.of("x", .86, "y", .71));
        return Map.of("snow", snow, "ember", emberLayout());
    }
    public static Map<String, Object> emberLayout() {
        var ember = new LinkedHashMap<String, Object>();
        ember.put("stick", Map.of("x", .16, "y", .75));
        ember.put("sprint", Map.of("x", .16, "y", .5));
        ember.put("fireLeft", Map.of("x", .07, "y", .5));
        ember.put("fire", Map.of("x", .85, "y", .75));
        ember.put("aim", Map.of("x", .95, "y", .52));
        ember.put("jump", Map.of("x", .95, "y", .7));
        ember.put("prone", Map.of("x", .94, "y", .91));
        ember.put("reload", Map.of("x", .72, "y", .92));
        ember.put("weapons", Map.of("x", .5, "y", .92));
        ember.put("blink", Map.of("x", .73, "y", .52));
        ember.put("shield", Map.of("x", .83, "y", .4));
        return ember;
    }
    /** Shared single-layout format: Snow keeps its positions, Ember buttons changed meaning and reset. */
    public static Map<String, Object> splitMobileLayout(Map<?, ?> legacy) {
        var snow = new LinkedHashMap<String, Object>();
        for (String id : SNOW_CONTROL_IDS) snow.put(id, legacy.get(id));
        return Map.of("snow", snow, "ember", emberLayout());
    }
    /** Ember layouts saved before the battle-royale button set are reset to the new default. */
    public static Object upgradeEmberSkills(Object value) {
        var previous = EMBER_CONTROL_IDS.stream().filter(id -> !id.equals("blink") && !id.equals("shield")).toList();
        if (value instanceof Map<?, ?> ember && ember.size() == previous.size() && ember.keySet().containsAll(previous)) {
            var upgraded = new LinkedHashMap<String, Object>();
            for (String id : previous) upgraded.put(id, ember.get(id));
            upgraded.put("blink", emberLayout().get("blink"));
            upgraded.put("shield", emberLayout().get("shield"));
            return upgraded;
        }
        return value;
    }
    public static boolean isCurrentEmberLayout(Object value) {
        return value instanceof Map<?, ?> ember && ember.size() == EMBER_CONTROL_IDS.size()
            && ember.keySet().containsAll(EMBER_CONTROL_IDS);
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
            "controls", Map.of("mouseSensitivity", 0.002, "invertY", false, "mobileLayout", mobileLayout()),
            "hud", Map.of("rearView", rearView())));
    }
}
