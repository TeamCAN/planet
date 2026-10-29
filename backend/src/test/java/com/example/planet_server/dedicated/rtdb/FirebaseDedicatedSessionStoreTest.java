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
    @Test void planetSurvivesEveryPersistenceOperation() {
        var record = ownedRecord("active-server").withPlanet("EMBER_PLANET");
        assertThat(FirebaseDedicatedSessionStore.toFirebaseCreateValue(record)).containsEntry("planet", "EMBER_PLANET");
        assertThat(FirebaseDedicatedSessionStore.toFirebaseUpdateValue(record)).containsEntry("planet", "EMBER_PLANET");
        assertThat(FirebaseDedicatedSessionStore.toFirebaseTransactionValue(record)).containsEntry("planet", "EMBER_PLANET");
        assertThat(record.toView("room").planet()).isEqualTo("EMBER_PLANET");
        assertThat(new DedicatedSessionRecord().getPlanet()).isEqualTo("PLANET");
    }


    @Test void uncachedNullAllowsServerRetryBeforeReportingMissingSession() throws Exception {
        var reference = org.mockito.Mockito.mock(com.google.firebase.database.DatabaseReference.class);
        var captured = new java.util.concurrent.atomic.AtomicReference<com.google.firebase.database.Transaction.Handler>();
        org.mockito.Mockito.doAnswer(call -> { captured.set(call.getArgument(0)); return null; })
                .when(reference).runTransaction(org.mockito.ArgumentMatchers.any(com.google.firebase.database.Transaction.Handler.class));
        var missing = new DedicatedSessionException(DedicatedSessionErrorCodes.SESSION_NOT_FOUND, "Session not found.");
        var method = FirebaseDedicatedSessionStore.class.getDeclaredMethod("runTransaction", com.google.firebase.database.DatabaseReference.class, java.util.function.Function.class);
        method.setAccessible(true);
        @SuppressWarnings("unchecked")
        var future = (CompletableFuture<DedicatedSessionRecord>) method.invoke(null, reference,
                (java.util.function.Function<DedicatedSessionRecord, DedicatedSessionRecord>) current -> {
                    if (current == null) throw missing;
                    return current;
                });
        var cold = org.mockito.Mockito.mock(com.google.firebase.database.MutableData.class);
        assertThat(captured.get().doTransaction(cold).isSuccess()).isTrue();
        assertThat(future).isNotDone();
        var record = ownedRecord("active-server");
        var warm = org.mockito.Mockito.mock(com.google.firebase.database.MutableData.class);
        org.mockito.Mockito.when(warm.getValue(DedicatedSessionRecord.class)).thenReturn(record);
        org.mockito.Mockito.when(warm.getValue()).thenReturn(Map.of("ownerServerId", "active-server"));
        assertThat(captured.get().doTransaction(warm).isSuccess()).isTrue();
        var snapshot = org.mockito.Mockito.mock(com.google.firebase.database.DataSnapshot.class);
        org.mockito.Mockito.when(snapshot.getValue(DedicatedSessionRecord.class)).thenReturn(record);
        captured.get().onComplete(null, true, snapshot);
        assertThat(future.join()).isSameAs(record);
    }

    @Test void authoritativeNullStillReportsMissingSessionAfterCommit() throws Exception {
        var reference = org.mockito.Mockito.mock(com.google.firebase.database.DatabaseReference.class);
        var captured = new java.util.concurrent.atomic.AtomicReference<com.google.firebase.database.Transaction.Handler>();
        org.mockito.Mockito.doAnswer(call -> { captured.set(call.getArgument(0)); return null; })
                .when(reference).runTransaction(org.mockito.ArgumentMatchers.any(com.google.firebase.database.Transaction.Handler.class));
        var missing = new DedicatedSessionException(DedicatedSessionErrorCodes.SESSION_NOT_FOUND, "Session not found.");
        var method = FirebaseDedicatedSessionStore.class.getDeclaredMethod("runTransaction", com.google.firebase.database.DatabaseReference.class, java.util.function.Function.class);
        method.setAccessible(true);
        @SuppressWarnings("unchecked")
        var future = (CompletableFuture<DedicatedSessionRecord>) method.invoke(null, reference,
                (java.util.function.Function<DedicatedSessionRecord, DedicatedSessionRecord>) current -> { throw missing; });
        var cold = org.mockito.Mockito.mock(com.google.firebase.database.MutableData.class);
        assertThat(captured.get().doTransaction(cold).isSuccess()).isTrue();
        captured.get().onComplete(null, true, org.mockito.Mockito.mock(com.google.firebase.database.DataSnapshot.class));
        assertThatThrownBy(future::join).hasCause(missing);
    }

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
