package com.example.planet_server.settings;
import static org.junit.jupiter.api.Assertions.*;
import java.util.*;
import java.util.concurrent.*;
import com.google.cloud.firestore.*;
import org.junit.jupiter.api.*;

@Tag("settings-integration")
class SettingsFirestoreIntegrationTest {
    Firestore db;
    String uid;
    @BeforeEach void connect() {
        String host = System.getenv("FIRESTORE_EMULATOR_HOST");
        assertNotNull(host, "FIRESTORE_EMULATOR_HOST must point to a local emulator.");
        assertTrue(host.matches("(127\\.0\\.0\\.1|localhost):[0-9]+"), "Only localhost emulator is allowed.");
        // Avoid the SDK's special unauthenticated channel branch for literal "localhost".
        host = host.replace("localhost:", "127.0.0.1:");
        // Pin both endpoints locally and retain the SDK's emulator admin credentials.
        // NoCredentials bypasses that provider and is rejected by the deny-all rules.
        db = FirestoreOptions.newBuilder().setProjectId("demo-planet-settings").setHost(host).setEmulatorHost(host)
            .build().getService();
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
    @Test void concurrentProfileDeletionAndPatchCannotRecreateSettings() throws Exception {
        var service = new UserSettingsService(new FirestoreUserSettingsRepository(() -> db, 5000));
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int attempt = 0; attempt < 10; attempt++) {
                db.collection("users").document(uid).set(Map.of("uid", uid)).get(10, TimeUnit.SECONDS);
                service.patch(uid, request(0, .2));
                var gate = new CountDownLatch(1);
                var patch = executor.submit(() -> {
                    assertTrue(gate.await(10, TimeUnit.SECONDS));
                    try { service.patch(uid, request(1, .8)); return 200; }
                    catch (SettingsApiException error) { return error.status; }
                });
                var deletion = executor.submit(() -> {
                    assertTrue(gate.await(10, TimeUnit.SECONDS));
                    db.batch().delete(db.collection("users").document(uid))
                        .delete(db.collection("settings").document(uid)).commit().get(10, TimeUnit.SECONDS);
                    return null;
                });
                gate.countDown();
                int status = patch.get(15, TimeUnit.SECONDS);
                deletion.get(15, TimeUnit.SECONDS);
                // Either PATCH commits before deletion, or its profile check rejects it.
                assertTrue(status == 200 || status == 404, "Unexpected PATCH status: " + status);
                assertFalse(db.collection("users").document(uid).get().get(10, TimeUnit.SECONDS).exists());
                assertFalse(db.collection("settings").document(uid).get().get(10, TimeUnit.SECONDS).exists());
            }
        }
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
