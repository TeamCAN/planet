package com.example.planet_server;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import com.example.planet_server.dedicated.rtdb.DedicatedServerLease;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLeaseState;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

import java.util.Map;
import java.util.function.Function;

@SpringBootTest(properties = {
		"firebase.database-url=https://planet-test.firebaseio.com",
		"dedicated.server-lock.owner-id=test-owner",
		"dedicated.server-lock.owner-secret=test-only-secret",
		"app.socket.port=0"
})
class PlanetServerApplicationTests {

	@Test
	void contextLoads() {
	}

	@TestConfiguration
	static class TestConfig {

		@Bean
		@Primary
		DedicatedSessionStore dedicatedSessionStore() {
			return new DedicatedSessionStore() {
				@Override
				public Map<String, DedicatedSessionRecord> loadAll() {
					return Map.of();
				}

				@Override
				public DedicatedSessionRecord create(String sessionId, DedicatedSessionRecord record) {
					return record;
				}

				@Override
				public void update(String sessionId, DedicatedSessionRecord record) {
				}

				@Override
				public DedicatedSessionRecord transaction(String sessionId, Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation) {
					return mutation.apply(null);
				}

				@Override
				public void deleteByOwnerServerId(String ownerServerId, Map<String, DedicatedSessionRecord> sessions) {
				}

				@Override
				public void delete(String sessionId) {
				}
			};
		}

		@Bean
		@Primary
		DedicatedServerLease dedicatedServerLease() {
			return new DedicatedServerLease() {
				@Override
				public DedicatedServerLeaseState acquire() {
					return new DedicatedServerLeaseState("server-test", "owner-test", "hash-test", null);
				}

				@Override
				public void startHeartbeat() {
				}

				@Override
				public void verifyActive() {
				}

				@Override
				public void stopHeartbeat() {
				}
			};
		}
	}
}
