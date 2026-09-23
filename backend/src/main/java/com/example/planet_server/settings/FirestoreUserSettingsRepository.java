package com.example.planet_server.settings;
import java.util.Map;
import java.util.concurrent.*;
import java.util.function.UnaryOperator;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;
import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.cloud.firestore.Firestore;
import com.google.firebase.cloud.FirestoreClient;

@Repository
public class FirestoreUserSettingsRepository implements UserSettingsRepository {
    private final Supplier<Firestore> database;
    private final long timeout;
    @org.springframework.beans.factory.annotation.Autowired
    public FirestoreUserSettingsRepository(FirebaseAdminProvider provider,
            @Value("${app.settings.store-timeout-ms:5000}") long timeout) {
        this(() -> { provider.getAuth(); return FirestoreClient.getFirestore(); }, timeout);
    }
    // Isolated emulator tests do not start Firebase auth or the dedicated server.
    FirestoreUserSettingsRepository(Supplier<Firestore> database, long timeout) {
        this.database = database; this.timeout = timeout;
    }
    public Map<String, Object> transact(String uid, boolean requireProfile, UnaryOperator<Map<String, Object>> operation) {
        try {
            Firestore db = database.get();
            var ref = db.collection("settings").document(uid);
            return db.runTransaction(tx -> {
                if (requireProfile && !tx.get(db.collection("users").document(uid)).get().exists())
                    throw new SettingsApiException(404, "USER_PROFILE_NOT_FOUND", "User profile does not exist.");
                var snapshot = tx.get(ref).get();
                Map<String, Object> old = snapshot.exists() ? snapshot.getData() : null;
                var next = operation.apply(old);
                // GET of an absent document returns defaults without creating it.
                if (old == null ? ((Number) next.get("revision")).longValue() > 0 : !UserSettingsValidator.equal(old, next))
                    tx.set(ref, next);
                return next;
            }).get(timeout, TimeUnit.MILLISECONDS);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw unavailable(error);
        } catch (Exception error) {
            for (Throwable cause = error; cause != null; cause = cause.getCause())
                if (cause instanceof SettingsApiException settings) throw settings;
            throw unavailable(error);
        }
    }
    private SettingsApiException unavailable(Exception error) {
        org.slf4j.LoggerFactory.getLogger(getClass()).warn("Settings store operation failed", error);
        return new SettingsApiException(503, "SETTINGS_STORE_UNAVAILABLE", "Settings storage is temporarily unavailable.");
    }
}
