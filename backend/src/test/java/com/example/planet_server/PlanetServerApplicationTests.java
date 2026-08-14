package com.example.planet_server;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

import java.util.Map;
import java.util.function.Function;

@SpringBootTest(properties = "firebase.database-url=https://planet-test.firebaseio.com")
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
				public void create(String sessionId, DedicatedSessionRecord record) {
				}

				@Override
				public void update(String sessionId, DedicatedSessionRecord record) {
				}

				@Override
				public DedicatedSessionRecord transaction(String sessionId, Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation) {
					return mutation.apply(null);
				}

				@Override
				public void delete(String sessionId) {
				}
			};
		}
	}
}
