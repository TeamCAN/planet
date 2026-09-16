package com.example.planet_server.settings;
import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.util.concurrent.*;
import com.google.cloud.firestore.*;
import com.google.cloud.NoCredentials;
import org.junit.jupiter.api.*;

@Tag("settings-integration")
class SettingsFirestoreIntegrationTest {
    Firestore db;
    String uid;
    @BeforeEach void connect() {
        String host = System.getenv("FIRESTORE_EMULATOR_HOST");
        assertNotNull(host, "FIRESTORE_EMULATOR_HOST must point to a local emulator.");
        assertTrue(host.matches("(127\\.0\\.0\\.1|localhost):[0-9]+"), "Only localhost emulator is allowed.");
        db = FirestoreOptions.newBuilder().setProjectId("demo-planet-settings").setEmulatorHost(host)
            .setCredentials(NoCredentials.getInstance()).build().getService();
        uid = "settings-test-" + UUID.randomUUID();
    }
    @AfterEach void close() throws Exception {
        if (db != null) {
            db.batch().delete(db.collection("settings").document(uid)).delete(db.collection("users").document(uid)).commit().get();
            db.close();
        }
    }
    UpdateSettingsRequest request(long revision, double value) {
        return UpdateSettingsRequest.parse(Map.of("schemaVersion", 2, "expectedRevision", revision, "changes", Map.of("audio", Map.of("masterVolume", value))));
    }
    @Test void concurrentWritesMigrationAndDeletion() throws Exception {
        var service = new UserSettingsService(new FirestoreUserSettingsRepository(() -> db, 5000));
        assertEquals(0L, service.get(uid).get("revision"));
        assertFalse(db.collection("settings").document(uid).get().get().exists());
        db.collection("users").document(uid).set(Map.of("uid", uid)).get();
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var gate = new CountDownLatch(1);
            Callable<Integer> a = () -> { gate.await(); try { service.patch(uid, request(0, .2)); return 200; } catch (SettingsApiException e) { return e.status; } };
            Callable<Integer> b = () -> { gate.await(); try { service.patch(uid, request(0, .8)); return 200; } catch (SettingsApiException e) { return e.status; } };
            var one = executor.submit(a); var two = executor.submit(b); gate.countDown();
            assertEquals(Set.of(200, 409), Set.of(one.get(), two.get()));
        }
        db.collection("settings").document(uid).set(Map.of("audio", Map.of("musicVolume", .3))).get();
        assertEquals(1L, service.get(uid).get("revision"));
        assertTrue(UserSettingsValidator.equal(service.get(uid).get("audio"), Map.of("masterVolume", 0, "sfxVolume", 1, "musicVolume", .3)));
        db.batch().delete(db.collection("users").document(uid)).delete(db.collection("settings").document(uid)).commit().get();
        assertEquals(404, assertThrows(SettingsApiException.class, () -> service.patch(uid, request(0, .5))).status);
        assertFalse(db.collection("settings").document(uid).get().get().exists());
    }
}
