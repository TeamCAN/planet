package com.example.planet_server.settings;
import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.UnaryOperator;
import java.nio.file.Path;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class UserSettingsServiceTest {
    static class MemoryRepository implements UserSettingsRepository {
        Map<String, Map<String, Object>> documents = new HashMap<>();
        boolean profileExists = true;
        public synchronized Map<String, Object> transact(String uid, boolean requireProfile, UnaryOperator<Map<String, Object>> operation) {
            if (requireProfile && !profileExists) throw new SettingsApiException(404, "USER_PROFILE_NOT_FOUND", "missing");
            var next = operation.apply(documents.get(uid));
            if (((Number) next.get("revision")).longValue() > 0) documents.put(uid, next);
            return next;
        }
    }
    private UpdateSettingsRequest patch(long revision, Map<String, Object> changes) {
        return UpdateSettingsRequest.parse(Map.of("schemaVersion", 2, "expectedRevision", revision, "changes", changes));
    }
    @Test void addsSkillButtonsWithoutResettingPreviousEmberPositions() {
        var raw = UserSettingsDefaults.create();
        var controls = new LinkedHashMap<String, Object>((Map<String, Object>) raw.get("controls"));
        var ember = new LinkedHashMap<>(UserSettingsDefaults.emberLayout());
        ember.remove("blink"); ember.remove("shield");
        ember.put("fire", Map.of("x", .81, "y", .73));
        controls.put("mobileLayout", Map.of("snow", UserSettingsDefaults.mobileLayout().get("snow"), "ember", ember));
        raw.put("controls", controls);
        var migrated = UserSettingsMigration.normalize(raw, 0);
        var layout = (Map<?, ?>) ((Map<?, ?>) migrated.get("controls")).get("mobileLayout");
        var upgraded = (Map<?, ?>) layout.get("ember");
        assertEquals(ember.get("fire"), upgraded.get("fire"));
        assertEquals(UserSettingsDefaults.emberLayout().get("blink"), upgraded.get("blink"));
        assertEquals(UserSettingsDefaults.emberLayout().get("shield"), upgraded.get("shield"));
    }

    @Test void defaultsAndSharedContract() throws Exception {
        var fixture = new ObjectMapper().readValue(Path.of("../docs/contracts/user-settings-v2.json").toFile(), Map.class);
        assertTrue(UserSettingsValidator.equal(fixture.get("defaults"), UserSettingsDefaults.create()));
        var repo = new MemoryRepository();
        var service = new UserSettingsService(repo);
        assertEquals(0L, service.get("a").get("revision"));
        assertTrue(repo.documents.isEmpty());
        var doc = service.patch("a", patch(0, Map.of("audio", Map.of("masterVolume", .6))));
        assertEquals(1L, doc.get("revision"));
        assertEquals(Map.of("masterVolume", .6, "sfxVolume", 1.0, "musicVolume", .5), doc.get("audio"));
        assertTrue(UserSettingsValidator.equal(doc.get("graphics"), UserSettingsDefaults.create().get("graphics")));
        assertEquals(1L, service.patch("a", patch(1, Map.of("audio", Map.of("masterVolume", .6)))).get("revision"));
        assertEquals(0L, service.get("b").get("revision"));
        for (Object invalid : (List<?>) fixture.get("invalidChanges")) {
            @SuppressWarnings("unchecked") var changes = (Map<String, Object>) invalid;
            assertThrows(SettingsApiException.class, () -> patch(0, changes));
        }
        for (Object valid : (List<?>) fixture.get("validPatches")) {
            @SuppressWarnings("unchecked") var changes = (Map<String, Object>) ((Map<?, ?>) valid).get("changes");
            assertDoesNotThrow(() -> patch(0, changes));
        }
    }
    @Test void savesPartialRearViewSettingsAndPreservesOtherFields() {
        var repo = new MemoryRepository(); var service = new UserSettingsService(repo);
        var saved = service.patch("mirror", patch(0, Map.of("hud", Map.of("rearView", Map.of("enabled", false, "position", "top-right")))));
        var expected = new LinkedHashMap<>(UserSettingsDefaults.rearView()); expected.put("enabled", false); expected.put("position", "top-right");
        assertEquals(Map.of("rearView", expected), saved.get("hud"));
        assertEquals(UserSettingsDefaults.create().get("audio"), saved.get("audio"));
        assertEquals(UserSettingsDefaults.create().get("controls"), saved.get("controls"));
        assertEquals(1L, service.patch("mirror", patch(1, Map.of("hud", Map.of("rearView", Map.of("enabled", false))))).get("revision"));
        saved = service.patch("mirror", patch(1, Map.of("hud", Map.of("rearView", Map.of("size", "large", "horizontalOffset", -.2, "topMargin", .25)))));
        expected.put("size", "large"); expected.put("horizontalOffset", -.2); expected.put("topMargin", .25);
        assertEquals(Map.of("rearView", expected), saved.get("hud")); assertEquals(2L, saved.get("revision"));
    }
    @Test void savesAndClearsCustomRearViewPosition() {
        var service = new UserSettingsService(new MemoryRepository());
        var position = Map.of("x", .7, "y", .6);
        var saved = service.patch("layout", patch(0, Map.of("hud", Map.of("rearView", Map.of("customPosition", position)))));
        assertEquals(position, ((Map<?, ?>) ((Map<?, ?>) saved.get("hud")).get("rearView")).get("customPosition"));
        assertEquals(position, ((Map<?, ?>) ((Map<?, ?>) service.get("layout").get("hud")).get("rearView")).get("customPosition"));
        var reset = new LinkedHashMap<String, Object>(); reset.put("customPosition", null);
        saved = service.patch("layout", patch(1, Map.of("hud", Map.of("rearView", reset))));
        assertNull(((Map<?, ?>) ((Map<?, ?>) saved.get("hud")).get("rearView")).get("customPosition"));
    }
    @Test void upgradesMissingRearViewWithoutResettingExistingV2Preferences() {
        var repo = new MemoryRepository(); var service = new UserSettingsService(repo);
        var old = new LinkedHashMap<>(UserSettingsDefaults.create()); old.remove("hud"); old.put("revision", 7L); old.put("updatedAt", 123L);
        old.put("audio", Map.of("masterVolume", .7, "sfxVolume", .4, "musicVolume", .2)); repo.documents.put("a", old);
        var normalized = service.get("a");
        assertEquals(Map.of("rearView", UserSettingsDefaults.rearView()), normalized.get("hud"));
        assertEquals(old.get("audio"), normalized.get("audio")); assertEquals(old.get("controls"), normalized.get("controls"));
        assertEquals(7L, normalized.get("revision")); assertEquals(123L, normalized.get("updatedAt"));
        assertFalse(old.containsKey("hud")); assertEquals(normalized, service.get("a"));
        var emptyHud = new LinkedHashMap<>(old); emptyHud.put("hud", Map.of());
        assertEquals(UserSettingsDefaults.create().get("hud"), UserSettingsMigration.normalize(emptyHud, 100).get("hud"));
        var saved = service.patch("a", patch(7, Map.of("hud", Map.of("rearView", Map.of("enabled", false)))));
        assertEquals(8L, saved.get("revision"));
    }
    @Test void rejectsMalformedRearViewAndEmptyNestedPatches() {
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("hud", Map.of("rearView", Map.of()))));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("hud", Map.of())));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("hud", Map.of("rearView", Map.of("horizontalOffset", Double.NaN)))));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("hud", Map.of("rearView", Map.of("topMargin", Double.POSITIVE_INFINITY)))));
        var bad = new LinkedHashMap<>(UserSettingsDefaults.create()); bad.put("hud", Map.of("rearView", Map.of("enabled", true)));
        assertEquals("SETTINGS_DATA_INVALID", assertThrows(SettingsApiException.class, () -> UserSettingsMigration.normalize(bad, 100)).code);
        bad.put("hud", null);
        assertEquals("SETTINGS_DATA_INVALID", assertThrows(SettingsApiException.class, () -> UserSettingsMigration.normalize(bad, 100)).code);
    }
    @Test void rejectsMalformedAndNestedValues() {
        for (Object value : Arrays.asList(null, "0.5", -1, 1.1, Double.NaN, Double.POSITIVE_INFINITY)) {
            var audio = new HashMap<String, Object>(); audio.put("masterVolume", value);
            assertThrows(SettingsApiException.class, () -> patch(0, Map.of("audio", audio)));
        }
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of()));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("audio", Map.of())));
        var request = new HashMap<String, Object>(Map.of("schemaVersion", 2, "expectedRevision", 0, "changes", Map.of("controls", Map.of("invertY", true))));
        request.put("uid", "b");
        assertThrows(SettingsApiException.class, () -> UpdateSettingsRequest.parse(request));
        var defaults = UserSettingsDefaults.create();
        @SuppressWarnings("unchecked") var graphics = new HashMap<>((Map<String, Object>) defaults.get("graphics"));
        graphics.put("preset", "ultra");
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("graphics", graphics)));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("controls", Map.of("mobileLayout", Map.of("stick", Map.of("x", 2, "y", .5))))));
        var bad = new HashMap<>(defaults); bad.put("graphics", null);
        assertThrows(SettingsApiException.class, () -> UserSettingsMigration.normalize(bad, 10));
    }
    @Test void savesMobileLayoutAndUpgradesExistingV2Document() {
        var repo = new MemoryRepository();
        var old = new LinkedHashMap<>(UserSettingsDefaults.create());
        old.put("controls", Map.of("mouseSensitivity", .004, "invertY", true));
        repo.documents.put("a", old);
        var service = new UserSettingsService(repo);
        @SuppressWarnings("unchecked") var controls = (Map<String, Object>) service.get("a").get("controls");
        assertEquals(UserSettingsDefaults.mobileLayout(), controls.get("mobileLayout"));
        var layout = new LinkedHashMap<>(UserSettingsDefaults.mobileLayout());
        @SuppressWarnings("unchecked") var snow = new LinkedHashMap<>((Map<String, Object>) layout.get("snow"));
        snow.put("jump", Map.of("x", .6, "y", .5));
        layout.put("snow", snow);
        var saved = service.patch("a", patch(0, Map.of("controls", Map.of("mobileLayout", layout))));
        @SuppressWarnings("unchecked") var savedControls = (Map<String, Object>) saved.get("controls");
        assertEquals(layout, savedControls.get("mobileLayout"));
        assertEquals(1L, saved.get("revision"));
        var legacy = new LinkedHashMap<>(UserSettingsDefaults.create());
        @SuppressWarnings("unchecked") var legacyControls = new LinkedHashMap<>((Map<String, Object>) legacy.get("controls"));
        legacyControls.put("mobileLayout", legacyEmberLayout());
        legacy.put("controls", legacyControls);
        repo.documents.put("b", legacy);
        @SuppressWarnings("unchecked") var upgradedControls = (Map<String, Object>) service.get("b").get("controls");
        assertEquals(UserSettingsDefaults.mobileLayout(), upgradedControls.get("mobileLayout"));
    }
    @Test void resetsEmberLayoutSavedWithPreBattleRoyaleButtons() {
        var repo = new MemoryRepository();
        var old = new LinkedHashMap<>(UserSettingsDefaults.create());
        @SuppressWarnings("unchecked") var controls = new LinkedHashMap<>((Map<String, Object>) old.get("controls"));
        var snow = new LinkedHashMap<String, Object>();
        for (String id : UserSettingsDefaults.SNOW_CONTROL_IDS) snow.put(id, Map.of("x", .3, "y", .4));
        controls.put("mobileLayout", Map.of("snow", snow, "ember", legacyEmberLayout()));
        old.put("controls", controls);
        repo.documents.put("a", old);
        @SuppressWarnings("unchecked") var upgraded = (Map<String, Object>) ((Map<String, Object>) new UserSettingsService(repo).get("a").get("controls")).get("mobileLayout");
        assertEquals(snow, upgraded.get("snow"));
        assertEquals(UserSettingsDefaults.emberLayout(), upgraded.get("ember"));
        assertThrows(SettingsApiException.class, () -> patch(0, Map.of("controls", Map.of("mobileLayout", Map.of("snow", snow, "ember", legacyEmberLayout())))));
    }
    private static Map<String, Object> legacyEmberLayout() {
        var ember = new LinkedHashMap<String, Object>();
        ember.put("stick", Map.of("x", .16, "y", .79));
        ember.put("jump", Map.of("x", .86, "y", .58));
        ember.put("boost", Map.of("x", .72, "y", .71));
        ember.put("prone", Map.of("x", .86, "y", .71));
        ember.put("switch", Map.of("x", .72, "y", .58));
        ember.put("reload", Map.of("x", .58, "y", .71));
        ember.put("aim", Map.of("x", .72, "y", .84));
        ember.put("fire", Map.of("x", .86, "y", .84));
        return ember;
    }
    @Test void concurrentCompareAndSwapAndConflictBody() throws Exception {
        var repo = new MemoryRepository(); var service = new UserSettingsService(repo);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var tasks = List.<Callable<Integer>>of(
                () -> update(service, .2), () -> update(service, .8));
            var result = executor.invokeAll(tasks);
            assertEquals(Set.of(200, 409), Set.of(result.get(0).get(), result.get(1).get()));
        }
        var error = assertThrows(SettingsApiException.class, () -> service.patch("a", patch(0, Map.of("controls", Map.of("invertY", true)))));
        assertEquals("SETTINGS_REVISION_CONFLICT", error.code);
        assertEquals(1L, error.current.get("revision"));
    }
    private int update(UserSettingsService service, double volume) {
        try { service.patch("a", patch(0, Map.of("audio", Map.of("masterVolume", volume)))); return 200; }
        catch (SettingsApiException e) { return e.status; }
    }
    @Test void migrationPreservesOnlyValidFieldsAndRunsOnce() {
        var repo = new MemoryRepository();
        repo.documents.put("a", Map.of("audio", Map.of("masterVolume", .7, "musicVolume", 2),
            "controls", Map.of("mouseSensitivity", .004, "invertY", true, "movementSpeed", 100)));
        var service = new UserSettingsService(repo);
        var migrated = service.get("a");
        assertEquals(1L, migrated.get("revision"));
        assertEquals(Map.of("masterVolume", .7, "musicVolume", .5, "sfxVolume", 1.0), migrated.get("audio"));
        assertEquals(Map.of("mouseSensitivity", .004, "invertY", true, "mobileLayout", UserSettingsDefaults.mobileLayout()), migrated.get("controls"));
        assertEquals(migrated, service.get("a"));
    }
    @Test void protectsFutureAndCorruptDocumentsAndDeletedProfile() {
        var repo = new MemoryRepository(); var service = new UserSettingsService(repo);
        repo.documents.put("a", Map.of("schemaVersion", 3));
        assertEquals("SETTINGS_SCHEMA_UNSUPPORTED", assertThrows(SettingsApiException.class, () -> service.get("a")).code);
        assertEquals(Map.of("schemaVersion", 3), repo.documents.get("a"));
        repo.documents.put("a", Map.of("schemaVersion", 2));
        assertEquals("SETTINGS_DATA_INVALID", assertThrows(SettingsApiException.class, () -> service.get("a")).code);
        repo.profileExists = false;
        assertEquals(404, assertThrows(SettingsApiException.class, () -> service.patch("b", patch(0, Map.of("controls", Map.of("invertY", true))))).status);
        assertFalse(repo.documents.containsKey("b"));
    }
}
