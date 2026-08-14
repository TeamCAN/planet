package com.example.planet_server.dedicated.rtdb;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import org.springframework.stereotype.Component;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.api.core.ApiFuture;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;
import com.google.firebase.database.DatabaseReference;
import com.google.firebase.database.ServerValue;
import com.google.firebase.database.ValueEventListener;

@Component
public class FirebaseDedicatedSessionStore implements DedicatedSessionStore {
	private static final long TIMEOUT_SECONDS = 3;
	private static final String SESSIONS_PATH = "sessions";

	private final FirebaseAdminProvider firebase;

	public FirebaseDedicatedSessionStore(FirebaseAdminProvider firebase) {
		this.firebase = firebase;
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
	public void create(String sessionId, DedicatedSessionRecord record) {
		await(ref().child(sessionId).setValueAsync(toFirebaseCreateValue(record)));
	}

	@Override
	public void update(String sessionId, DedicatedSessionRecord record) {
		await(ref().child(sessionId).updateChildrenAsync(toFirebaseUpdateValue(record)));
	}

	@Override
	public void delete(String sessionId) {
		await(ref().child(sessionId).removeValueAsync());
	}

	private DatabaseReference ref() {
		return firebase.getDatabase().getReference(SESSIONS_PATH);
	}

	static Map<String, Object> toFirebaseCreateValue(DedicatedSessionRecord record) {
		Map<String, Object> value = new LinkedHashMap<>();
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

	private static <T> T await(ApiFuture<T> future) {
		try {
			return future.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (ExecutionException | TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
	}

	private static <T> T await(CompletableFuture<T> future) {
		try {
			return future.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (ExecutionException | TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
	}
}
