package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.DedicatedSessionErrorCodes;
import com.example.planet_server.dedicated.DedicatedSessionException;
import com.google.firebase.database.ServerValue;

class FirebaseDedicatedSessionStoreTest {

	@Test
	void toFirebaseCreateValueUsesServerTimestampForZeroTimestamps() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Room",
				null,
				8,
				true,
				false,
				0L,
				0L,
				null,
				Map.of("player-a", true));

		Map<String, Object> value = FirebaseDedicatedSessionStore.toFirebaseCreateValue(record);

		assertThat(value.get("createdAt")).isEqualTo(ServerValue.TIMESTAMP);
		assertThat(value.get("updatedAt")).isEqualTo(ServerValue.TIMESTAMP);
	}

	@Test
	void toFirebaseUpdateValueRefreshesUpdatedAtAndOmitsCreatedAt() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Room",
				null,
				8,
				true,
				false,
				1000L,
				0L,
				null,
				Map.of("player-a", true));

		Map<String, Object> value = FirebaseDedicatedSessionStore.toFirebaseUpdateValue(record);

		assertThat(value).doesNotContainKey("createdAt");
		assertThat(value.get("updatedAt")).isEqualTo(ServerValue.TIMESTAMP);
	}

	@Test
	void toFirebaseTransactionValuePreservesCreatedAtAndRefreshesUpdatedAt() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Room",
				null,
				8,
				true,
				false,
				1000L,
				0L,
				null,
				Map.of("player-a", true));

		Map<String, Object> value = FirebaseDedicatedSessionStore.toFirebaseTransactionValue(record);

		assertThat(value.get("createdAt")).isEqualTo(1000L);
		assertThat(value.get("updatedAt")).isEqualTo(ServerValue.TIMESTAMP);
	}

	@Test
	void awaitCompletableFutureRethrowsDomainRuntimeException() throws Exception {
		Method await = FirebaseDedicatedSessionStore.class.getDeclaredMethod("await", CompletableFuture.class);
		await.setAccessible(true);
		CompletableFuture<DedicatedSessionRecord> future = new CompletableFuture<>();
		DedicatedSessionException domainError = new DedicatedSessionException(DedicatedSessionErrorCodes.SESSION_CONFLICT, "Session is full.");
		future.completeExceptionally(domainError);

		assertThatThrownBy(() -> invokeAwait(await, new FirebaseDedicatedSessionStore(null, new DedicatedRtdbPaths(""), 10L), future))
				.isSameAs(domainError);
	}

	@Test
	void deleteByOwnerServerIdContinuesAfterIndividualDeleteFailure() {
		PartiallyFailingStore store = new PartiallyFailingStore("stale-a");
		Map<String, DedicatedSessionRecord> sessions = new LinkedHashMap<>();
		sessions.put("stale-a", ownedRecord("previous-server"));
		sessions.put("stale-b", ownedRecord("previous-server"));
		sessions.put("active", ownedRecord("other-server"));

		store.deleteByOwnerServerId("previous-server", sessions);

		assertThat(store.deleteAttempts).containsExactly("stale-a", "stale-b");
	}

	private static Object invokeAwait(Method await, FirebaseDedicatedSessionStore store, CompletableFuture<DedicatedSessionRecord> future) throws Throwable {
		try {
			return await.invoke(store, future);
		} catch (InvocationTargetException error) {
			throw error.getCause();
		}
	}

	private static DedicatedSessionRecord ownedRecord(String ownerServerId) {
		return new DedicatedSessionRecord("Room", null, 8, false, false, 1000L, 1000L, ownerServerId, Map.of("player-a", true));
	}

	private static final class PartiallyFailingStore extends FirebaseDedicatedSessionStore {
		private final String failedSessionId;
		private final List<String> deleteAttempts = new ArrayList<>();

		PartiallyFailingStore(String failedSessionId) {
			super(null, new DedicatedRtdbPaths(""), 10L);
			this.failedSessionId = failedSessionId;
		}

		@Override
		public void delete(String sessionId) {
			deleteAttempts.add(sessionId);
			if (failedSessionId.equals(sessionId)) {
				throw new IllegalStateException("delete failed");
			}
		}
	}
}
