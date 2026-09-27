package com.example.planet_server.settings;
import java.util.*;
public final class UserSettingsValidator {
    private UserSettingsValidator() {}
    @SuppressWarnings("unchecked")
    static Map<String, Object> object(Object value, String path, boolean partial, String... keys) {
        if (!(value instanceof Map<?, ?> raw)) throw SettingsApiException.invalid(path);
        Set<String> allowed = Set.of(keys);
        if (!allowed.containsAll(raw.keySet()) || (!partial && !raw.keySet().containsAll(allowed)))
            throw SettingsApiException.invalid(path);
        return (Map<String, Object>) raw;
    }
    static double number(Object value, double min, double max, String path) {
        if (!(value instanceof Number n) || !Double.isFinite(n.doubleValue()) || n.doubleValue() < min || n.doubleValue() > max)
            throw SettingsApiException.invalid(path);
        return n.doubleValue();
    }
    static long integer(Object value, String path) {
        double n = number(value, 0, 9007199254740991L, path);
        if (n != Math.floor(n)) throw SettingsApiException.invalid(path);
        return ((Number) value).longValue();
    }
    private static void oneOf(Object value, String path, double... choices) {
        double n = number(value, -Double.MAX_VALUE, Double.MAX_VALUE, path);
        if (Arrays.stream(choices).noneMatch(choice -> choice == n)) throw SettingsApiException.invalid(path);
    }
    private static void bool(Object value, String path) { if (!(value instanceof Boolean)) throw SettingsApiException.invalid(path); }
    public static void changes(Map<String, Object> changes) {
        object(changes, "changes", true, "graphics", "audio", "controls");
        if (changes.containsKey("graphics")) graphics(changes.get("graphics"));
        if (changes.containsKey("audio")) {
            var audio = object(changes.get("audio"), "audio", true, "masterVolume", "sfxVolume", "musicVolume");
            audio.forEach((key, value) -> number(value, 0, 1, "audio." + key));
        }
        if (changes.containsKey("controls")) {
            var controls = object(changes.get("controls"), "controls", true, "mouseSensitivity", "invertY", "mobileLayout");
            if (controls.containsKey("mouseSensitivity")) number(controls.get("mouseSensitivity"), .0001, .02, "controls.mouseSensitivity");
            if (controls.containsKey("invertY")) bool(controls.get("invertY"), "controls.invertY");
            if (controls.containsKey("mobileLayout")) mobileLayout(controls.get("mobileLayout"));
        }
    }
    public static void document(Map<String, Object> doc) {
        object(doc, "settings", false, "schemaVersion", "revision", "updatedAt", "graphics", "audio", "controls");
        if (integer(doc.get("schemaVersion"), "schemaVersion") != 2) throw SettingsApiException.invalid("schemaVersion");
        integer(doc.get("revision"), "revision"); integer(doc.get("updatedAt"), "updatedAt");
        object(doc.get("audio"), "audio", false, "masterVolume", "sfxVolume", "musicVolume");
        object(doc.get("controls"), "controls", false, "mouseSensitivity", "invertY", "mobileLayout");
        var changes = new HashMap<String, Object>();
        for (String key : List.of("graphics", "audio", "controls")) changes.put(key, doc.get(key));
        changes(changes);
    }
    private static void mobileLayout(Object value) {
        var profiles = object(value, "controls.mobileLayout", false, "snow", "ember");
        for (String profile : List.of("snow", "ember")) {
            var ids = profile.equals("snow")
                ? new String[]{"stick", "jump", "boost", "prone"}
                : new String[]{"stick", "jump", "boost", "prone", "switch", "reload", "aim", "fire"};
            var layout = object(profiles.get(profile), "controls.mobileLayout." + profile, false, ids);
            for (var entry : layout.entrySet()) {
                var path = "controls.mobileLayout." + profile + "." + entry.getKey();
                var point = object(entry.getValue(), path, false, "x", "y");
                number(point.get("x"), 0, 1, path + ".x");
                number(point.get("y"), 0, 1, path + ".y");
            }
        }
    }
    private static void graphics(Object value) {
        var g = object(value, "graphics", false, "preset", "values");
        if (!(g.get("preset") instanceof String p) || !Set.of("low", "medium", "high").contains(p)) throw SettingsApiException.invalid("graphics.preset");
        var v = object(g.get("values"), "graphics.values", false, "resolution", "particles", "shadows", "postprocessing", "water");
        var r = object(v.get("resolution"), "resolution", false, "renderScale", "maxDpr");
        number(r.get("renderScale"), .5, 1, "renderScale"); oneOf(r.get("maxDpr"), "maxDpr", 1, 1.5, 2);
        var particles = object(v.get("particles"), "particles", false, "density"); number(particles.get("density"), .25, 1, "density");
        var s = object(v.get("shadows"), "shadows", false, "enabled", "cascades", "mapSizes", "maxDistance");
        bool(s.get("enabled"), "shadows.enabled"); oneOf(s.get("cascades"), "cascades", 1, 2, 3);
        number(s.get("maxDistance"), 30, 200, "maxDistance");
        if (!(s.get("mapSizes") instanceof List<?> sizes) || sizes.size() != 3) throw SettingsApiException.invalid("mapSizes");
        for (var size : sizes) oneOf(size, "mapSizes", 512, 1024, 2048, 4096);
        var post = object(v.get("postprocessing"), "postprocessing", false, "enabled", "dofEnabled", "radialBlurEnabled", "speedLinesEnabled");
        post.forEach((key, val) -> bool(val, "postprocessing." + key));
        var w = object(v.get("water"), "water", false, "depthEnabled", "depthScale");
        bool(w.get("depthEnabled"), "water.depthEnabled"); oneOf(w.get("depthScale"), "depthScale", .25, .5, .75, 1);
    }
    public static boolean equal(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) return Double.compare(x.doubleValue(), y.doubleValue()) == 0;
        if (a instanceof Map<?, ?> x && b instanceof Map<?, ?> y)
            return x.keySet().equals(y.keySet()) && x.keySet().stream().allMatch(k -> equal(x.get(k), y.get(k)));
        if (a instanceof List<?> x && b instanceof List<?> y) {
            if (x.size() != y.size()) return false;
            for (int i = 0; i < x.size(); i++) if (!equal(x.get(i), y.get(i))) return false;
            return true;
        }
        return Objects.equals(a, b);
    }
}
