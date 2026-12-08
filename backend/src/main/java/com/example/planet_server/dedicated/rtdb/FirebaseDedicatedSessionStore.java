package com.example.planet_server.dedicated.rtdb;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.api.core.ApiFuture;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;
import com.google.firebase.database.DatabaseReference;
import com.google.firebase.database.MutableData;
import com.google.firebase.database.ServerValue;
import com.google.firebase.database.Transaction;
import com.google.firebase.database.ValueEventListener;

@Component
public class FirebaseDedicatedSessionStore implements DedicatedSessionStore {
	private static final Logger log = LoggerFactory.getLogger(FirebaseDedicatedSessionStore.class);

	private final FirebaseAdminProvider firebase;
	private final DedicatedRtdbPaths paths;
	private final long timeoutSeconds;

	public FirebaseDedicatedSessionStore(
			FirebaseAdminProvider firebase,
			DedicatedRtdbPaths paths,
			@Value("${dedicated.rtdb.timeout-seconds:10}") long timeoutSeconds) {
		this.firebase = firebase;
		this.paths = paths;
		this.timeoutSeconds = timeoutSeconds;
	}

	@Override
	public Map<String, DedicatedSessionRecord> loadAll() {
		DataSnapshot snapshot = await(readOnce(ref()));
		Map<String, DedicatedSessionRecord> sessions = new LinkedHashMap<>();
		for (DataSnapshot child : snapshot.getChildren()) {
			DedicatedSessionRecord record = child.getValue(DedicatedSessionRecord.class);
			if (child.getKey() != null && record != null) {
				sessions.put(child.getKey(), record);
			}
		}
		return sessions;
	}

	@Override
	public DedicatedSessionRecord create(String sessionId, DedicatedSessionRecord record) {
		DatabaseReference sessionRef = ref().child(sessionId);
		await(sessionRef.setValueAsync(toFirebaseCreateValue(record)));
		return await(readOnce(sessionRef)).getValue(DedicatedSessionRecord.class);
	}

	@Override
	public void update(String sessionId, DedicatedSessionRecord record) {
		await(ref().child(sessionId).updateChildrenAsync(toFirebaseUpdateValue(record)));
	}

	@Override
	public DedicatedSessionRecord transaction(String sessionId, Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation) {
		return await(runTransaction(ref().child(sessionId), mutation));
	}

	@Override
	public void deleteByOwnerServerId(String ownerServerId, Map<String, DedicatedSessionRecord> sessions) {
		if (ownerServerId == null || ownerServerId.isBlank() || sessions == null || sessions.isEmpty()) return;
		for (Map.Entry<String, DedicatedSessionRecord> entry : sessions.entrySet()) {
			if (ownerServerId.equals(entry.getValue().getOwnerServerId())) {
				try {
					delete(entry.getKey());
				} catch (RuntimeException error) {
					log.warn("Failed to delete stale dedicated session {} for owner {}", entry.getKey(), ownerServerId, error);
				}
			}
		}
	}

	@Override
	public void delete(String sessionId) {
		await(ref().child(sessionId).removeValueAsync());
	}

	private DatabaseReference ref() {
		firebase.requireDatabaseConnection();
		return firebase.getDatabase().getReference(paths.sessionsPath());
	}

	static Map<String, Object> toFirebaseCreateValue(DedicatedSessionRecord record) {
		Map<String, Object> value = new LinkedHashMap<>();
		value.put("planet", record.getPlanet());
		value.put("sessionName", record.getSessionName());
		value.put("passwordHash", record.getPasswordHash());
		value.put("maxPlayers", record.getMaxPlayers());
		value.put("autoMatch", record.isAutoMatch());
		value.put("inviteOnly", record.isInviteOnly());
		value.put("createdAt", timestampValue(record.getCreatedAt()));
		value.put("updatedAt", timestampValue(record.getUpdatedAt()));
		value.put("ownerServerId", record.getOwnerServerId());
		value.put("members", record.getMembers());
		return value;
	}

	static Map<String, Object> toFirebaseUpdateValue(DedicatedSessionRecord record) {
		Map<String, Object> value = new LinkedHashMap<>();
		value.put("planet", record.getPlanet());
		value.put("sessionName", record.getSessionName());
		value.put("passwordHash", record.getPasswordHash());
		value.put("maxPlayers", record.getMaxPlayers());
		value.put("autoMatch", record.isAutoMatch());
		value.put("inviteOnly", record.isInviteOnly());
		value.put("updatedAt", timestampValue(record.getUpdatedAt()));
		value.put("ownerServerId", record.getOwnerServerId());
		value.put("members", record.getMembers());
		return value;
	}

	static Map<String, Object> toFirebaseTransactionValue(DedicatedSessionRecord record) {
		Map<String, Object> value = toFirebaseCreateValue(record);
		value.put("updatedAt", timestampValue(record.getUpdatedAt()));
		return value;
	}

	private static Object timestampValue(long timestamp) {
		return timestamp == 0L ? ServerValue.TIMESTAMP : timestamp;
	}

	private static CompletableFuture<DataSnapshot> readOnce(DatabaseReference reference) {
		CompletableFuture<DataSnapshot> future = new CompletableFuture<>();
		reference.addListenerForSingleValueEvent(new ValueEventListener() {
			@Override
			public void onDataChange(DataSnapshot snapshot) {
				future.complete(snapshot);
			}

			@Override
			public void onCancelled(DatabaseError error) {
				future.completeExceptionally(error.toException());
			}
		});
		return future;
	}

	private static CompletableFuture<DedicatedSessionRecord> runTransaction(
			DatabaseReference reference,
			Function<DedicatedSessionRecord, DedicatedSessionRecord> mutation) {
		CompletableFuture<DedicatedSessionRecord> future = new CompletableFuture<>();
		AtomicReference<RuntimeException> failure = new AtomicReference<>();
		reference.runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				failure.set(null);
				try {
					DedicatedSessionRecord current = currentData.getValue(DedicatedSessionRecord.class);
					DedicatedSessionRecord next = mutation.apply(current);
					currentData.setValue(next == null ? null : toFirebaseTransactionValue(next));
					return Transaction.success(currentData);
				} catch (RuntimeException error) {
					failure.set(error);
                    // An uncached initial null is not proof that the server record is absent.
                    // A no-op CAS lets Firebase retry with the authoritative record. If the server
                    // confirms null, onComplete still reports this domain error.
                    if (currentData.getValue() == null) return Transaction.success(currentData);
					return Transaction.abort();
				}
			}

			@Override
			public void onComplete(DatabaseError error, boolean committed, DataSnapshot snapshot) {
				if (error != null) {
					future.completeExceptionally(error.toException());
					return;
				}
				if (failure.get() != null) {
					future.completeExceptionally(failure.get());
					return;
				}
				if (!committed) {
					future.completeExceptionally(new IllegalStateException("Firebase Realtime Database transaction was aborted"));
					return;
				}
				future.complete(snapshot == null ? null : snapshot.getValue(DedicatedSessionRecord.class));
			}
		});
		return future;
	}

	private <T> T await(ApiFuture<T> future) {
		try {
			return future.get(timeoutSeconds, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (ExecutionException | TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
	}

	private <T> T await(CompletableFuture<T> future) {
		try {
			return future.get(timeoutSeconds, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (ExecutionException error) {
			if (error.getCause() instanceof RuntimeException runtimeException) {
				throw runtimeException;
			}
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		} catch (TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
	}
}
