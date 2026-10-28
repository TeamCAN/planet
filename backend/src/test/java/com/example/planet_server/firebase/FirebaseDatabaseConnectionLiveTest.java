package com.example.planet_server.firebase;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.DefaultResourceLoader;

import com.example.planet_server.dedicated.rtdb.DedicatedRtdbPaths;
import com.example.planet_server.dedicated.rtdb.FirebaseDedicatedSessionStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.firebase.FirebaseApp;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;
import com.google.firebase.database.ValueEventListener;

/** Read-only live probe: only this test process's SDK connection is interrupted. */
@EnabledIfEnvironmentVariable(named = "PLANET_RTDB_LIVE_TEST", matches = "true")
class FirebaseDatabaseConnectionLiveTest {
	@Test void liveTransportReconnectsAndDedicatedReadsResumeWithoutRestart() throws Exception {
		assertThat(FirebaseApp.getApps()).isEmpty();
		var settings = new Properties();
		if (Files.exists(Path.of(".env"))) {
			try (var reader = Files.newBufferedReader(Path.of(".env"))) { settings.load(reader); }
		}
		var provider = new FirebaseAdminProvider(new DefaultResourceLoader(),
				setting(settings, "FIREBASE_SERVICE_ACCOUNT_BASE64"), setting(settings, "FIREBASE_SERVICE_ACCOUNT_PATH"),
				setting(settings, "FIREBASE_DATABASE_URL"));
		provider.afterPropertiesSet();
		var database = provider.getDatabase();
		var states = new LinkedBlockingQueue<Boolean>();
		var transitions = new ArrayList<Map<String, Object>>();
		ValueEventListener listener = new ValueEventListener() {
			@Override public void onDataChange(DataSnapshot snapshot) {
				states.offer(Boolean.TRUE.equals(snapshot.getValue(Boolean.class)));
			}
			@Override public void onCancelled(DatabaseError error) { throw error.toException(); }
		};
		database.getReference(".info/connected").addValueEventListener(listener);
		// This path is only read. No session, ownership, or application data is written.
		var store = new FirebaseDedicatedSessionStore(provider, new DedicatedRtdbPaths("__connection_probe__"), 10);
		try {
			awaitState(states, true);
			assertThatCode(provider::requireDatabaseConnection).doesNotThrowAnyException();
			for (int cycle = 1; cycle <= 3; cycle++) {
				database.goOffline();
				awaitState(states, false);
				long rejectedAt = System.nanoTime();
				assertThatThrownBy(store::loadAll).isInstanceOf(IllegalStateException.class).hasMessageContaining("disconnected");
				long rejectionMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - rejectedAt);
				assertThat(rejectionMs).isLessThan(1000);
				long reconnectAt = System.nanoTime();
				database.goOnline();
				awaitState(states, true);
				assertThatCode(provider::requireDatabaseConnection).doesNotThrowAnyException();
				store.loadAll();
				transitions.add(Map.of("cycle", cycle, "offlineRejectionMs", rejectionMs,
						"reconnectAndReadMs", TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - reconnectAt)));
			}
			var evidence = new LinkedHashMap<String, Object>();
			evidence.put("recordedAt", Instant.now().toString());
			evidence.put("scope", "Isolated SDK connection; no server lock/session writes and no OS network changes");
			evidence.put("cycles", transitions);
			Path output = Path.of("build/reports/firebase-connection-probe.json");
			Files.createDirectories(output.getParent());
			new ObjectMapper().writerWithDefaultPrettyPrinter().writeValue(output.toFile(), evidence);
			System.out.println("Live RTDB reconnect probe passed: 3 disconnect/reconnect cycles, offline rejection and recovered reads.");
		} finally {
			database.getReference(".info/connected").removeEventListener(listener);
			provider.destroy();
			FirebaseApp.getInstance().delete();
		}
	}

	private static void awaitState(LinkedBlockingQueue<Boolean> states, boolean expected) throws InterruptedException {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(25);
		while (System.nanoTime() < deadline) {
			Boolean state = states.poll(Math.max(1, deadline - System.nanoTime()), TimeUnit.NANOSECONDS);
			if (state != null && state == expected) return;
		}
		throw new AssertionError("Timed out waiting for RTDB connected=" + expected);
	}

	private static String setting(Properties settings, String name) {
		String value = System.getenv().getOrDefault(name, settings.getProperty(name, "")).trim();
		if (value.length() >= 2 && ((value.startsWith("\"") && value.endsWith("\""))
				|| (value.startsWith("'") && value.endsWith("'")))) return value.substring(1, value.length() - 1);
		return value;
	}
}
