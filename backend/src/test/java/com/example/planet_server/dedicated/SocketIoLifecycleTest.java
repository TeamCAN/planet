package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import com.example.planet_server.dedicated.rtdb.DedicatedServerLease;
import com.example.planet_server.dedicated.rtdb.DedicatedServerLeaseState;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionRecord;
import com.example.planet_server.dedicated.rtdb.DedicatedSessionStore;

import java.util.Map;
import java.util.function.Function;

class SocketIoLifecycleTest {

	@Test
	void startRejectsWhenSessionRegistryIsNotReady() {
		DedicatedSessionRegistry sessions = new DedicatedSessionRegistry(
				new EmptyStore(),
				new ReadyLease(),
				new BCryptPasswordEncoder());
		SocketIoLifecycle lifecycle = new SocketIoLifecycle(null, sessions);

		assertThatThrownBy(lifecycle::start)
				.isInstanceOf(IllegalStateException.class)
				.hasMessage("Dedicated session registry must be ready before Socket.IO starts");
	}

	private static final class EmptyStore implements DedicatedSessionStore {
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
	}

	private static final class ReadyLease implements DedicatedServerLease {
		@Override
		public DedicatedServerLeaseState acquire() {
			return new DedicatedServerLeaseState("server-current", "owner-test", "hash-test", null);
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
	}
}
