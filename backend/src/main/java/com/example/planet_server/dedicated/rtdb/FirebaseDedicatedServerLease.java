package com.example.planet_server.dedicated.rtdb;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseError;
import com.google.firebase.database.DatabaseReference;
import com.google.firebase.database.MutableData;
import com.google.firebase.database.ServerValue;
import com.google.firebase.database.Transaction;
import com.google.firebase.database.ValueEventListener;

@Component
public class FirebaseDedicatedServerLease implements DedicatedServerLease, DisposableBean {
	private static final Logger log = LoggerFactory.getLogger(FirebaseDedicatedServerLease.class);

	private final FirebaseAdminProvider firebase;
	private final ConfigurableApplicationContext applicationContext;
	private final DedicatedRtdbPaths paths;
	private final String ownerId;
	private final String ownerSecretHash;
	private final long heartbeatIntervalSeconds;
	private final long staleTimeoutMillis;
	private final long timeoutSeconds;
	private final ScheduledExecutorService heartbeatExecutor = Executors.newSingleThreadScheduledExecutor();
	private volatile DedicatedServerLeaseState leaseState;
	private volatile CompletableFuture<Void> pendingHeartbeat;
	private volatile boolean active;
	private boolean heartbeatStarted;

	public FirebaseDedicatedServerLease(
			FirebaseAdminProvider firebase,
			ConfigurableApplicationContext applicationContext,
			DedicatedRtdbPaths paths,
			@Value("${dedicated.server-lock.owner-id:}") String ownerId,
			@Value("${dedicated.server-lock.owner-secret:}") String ownerSecret,
			@Value("${dedicated.server-lock.heartbeat-interval-seconds:10}") long heartbeatIntervalSeconds,
			@Value("${dedicated.server-lock.stale-timeout-seconds:60}") long staleTimeoutSeconds,
			@Value("${dedicated.rtdb.timeout-seconds:10}") long timeoutSeconds) {
		this.firebase = firebase;
		this.applicationContext = applicationContext;
		this.paths = paths;
		this.ownerId = ownerId == null ? "" : ownerId.trim();
		if (this.ownerId.isEmpty() || ownerSecret == null || ownerSecret.isBlank()) {
			throw new IllegalArgumentException("DEDICATED_SERVER_OWNER_ID and DEDICATED_SERVER_OWNER_SECRET are required");
		}
		if (heartbeatIntervalSeconds <= 0 || staleTimeoutSeconds <= heartbeatIntervalSeconds || timeoutSeconds <= 0) {
			throw new IllegalArgumentException("Dedicated server lock intervals and timeout must be positive, with stale timeout greater than heartbeat interval");
		}
		this.ownerSecretHash = sha256(ownerSecret);
		this.heartbeatIntervalSeconds = heartbeatIntervalSeconds;
		this.staleTimeoutMillis = TimeUnit.SECONDS.toMillis(staleTimeoutSeconds);
		this.timeoutSeconds = timeoutSeconds;
	}

	@Override
	public synchronized DedicatedServerLeaseState acquire() {
		if (leaseState != null) throw new IllegalStateException("Dedicated server lock has already been acquired");
		String leaseId = UUID.randomUUID().toString();
		DedicatedServerLeaseState acquired = await(acquireLock(leaseId));
		leaseState = acquired;
		active = true;
		return acquired;
	}

	@Override
	public synchronized void startHeartbeat() {
		if (!active || leaseState == null) throw new IllegalStateException("server lock must be acquired before heartbeat starts");
		if (heartbeatStarted) return;
		heartbeatStarted = true;
		heartbeatExecutor.scheduleAtFixedRate(this::heartbeat, heartbeatIntervalSeconds, heartbeatIntervalSeconds, TimeUnit.SECONDS);
	}

	@Override
	public void verifyActive() {
		DedicatedServerLeaseState state = leaseState;
		if (!active || state == null) throw new ServerLockLostException("Dedicated server lock is not active at " + paths.serverLockPath());
		if (isLockMismatch(state, await(readLock()))) {
			active = false;
			throw new ServerLockLostException("Dedicated server lock was lost at " + paths.serverLockPath());
		}
	}

	@Override
	public synchronized void stopHeartbeat() {
		active = false;
		heartbeatExecutor.shutdown();
		try {
			if (!heartbeatExecutor.awaitTermination(timeoutSeconds, TimeUnit.SECONDS)) {
				log.warn("Dedicated server lock heartbeat did not stop within {} seconds at {}.", timeoutSeconds, paths.serverLockPath());
			}
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			log.warn("Interrupted while stopping dedicated server lock heartbeat at {}.", paths.serverLockPath(), error);
		}
	}

	private void heartbeat() {
		if (!active) return;
		boolean resultObserved = false;
		try {
			// A timed-out wait does not cancel the SDK transaction. Observe its result
			// before starting another refresh, including a delayed lock-loss error.
			CompletableFuture<Void> refresh = pendingHeartbeat;
			if (refresh == null) {
				refresh = refreshHeartbeat();
				pendingHeartbeat = refresh;
			}
			refresh.get(timeoutSeconds, TimeUnit.SECONDS);
			resultObserved = true;
		} catch (ExecutionException error) {
			resultObserved = true;
			handleHeartbeatFailure(error.getCause() instanceof RuntimeException runtimeError
					? runtimeError : new IllegalStateException("Firebase Realtime Database operation failed", error));
		} catch (TimeoutException error) {
			handleHeartbeatFailure(new IllegalStateException("Firebase Realtime Database operation timed out; heartbeat remains pending", error));
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			handleHeartbeatFailure(new IllegalStateException("Firebase Realtime Database operation was interrupted", error));
		} catch (RuntimeException error) {
			handleHeartbeatFailure(error);
		} finally {
			// Completion can race the timeout handler. A completed future must remain
			// tracked until its success/failure has actually been consumed.
			if (resultObserved) pendingHeartbeat = null;
		}
	}

	void handleHeartbeatFailure(RuntimeException error) {
		if (error instanceof ServerLockLostException) {
			log.error("Dedicated server lock was lost at {}. Shutting down this server instance.", paths.serverLockPath(), error);
			active = false;
			new Thread(applicationContext::close, "dedicated-server-lock-shutdown").start();
			return;
		}
		log.warn("Dedicated server lock heartbeat failed at {}. Will retry on the next heartbeat.", paths.serverLockPath(), error);
	}

	@Override
	public void destroy() {
		stopHeartbeat();
		CompletableFuture<Void> pending = pendingHeartbeat;
		if (heartbeatExecutor.isTerminated() && (pending == null || pending.isDone())) {
			releaseLockBestEffort();
		} else {
			log.warn("Keeping dedicated server lock at {} because a heartbeat transaction may still be running.", paths.serverLockPath());
		}
	}

	private CompletableFuture<DedicatedServerLeaseState> acquireLock(String leaseId) {
		CompletableFuture<DedicatedServerLeaseState> future = new CompletableFuture<>();
		AtomicReference<DedicatedServerLeaseState> candidate = new AtomicReference<>();
		AtomicReference<RuntimeException> failure = new AtomicReference<>();
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				candidate.set(null);
				failure.set(null);
				try {
					ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
					RuntimeException denied = acquisitionFailure(current, ownerId, ownerSecretHash, System.currentTimeMillis(), staleTimeoutMillis);
					if (denied != null) {
						failure.set(denied);
						return Transaction.abort();
					}
					currentData.setValue(lockValue(ownerId, ownerSecretHash, leaseId));
					candidate.set(new DedicatedServerLeaseState(leaseId, ownerId, ownerSecretHash,
							current == null ? null : current.sessionOwnerId()));
					return Transaction.success(currentData);
				} catch (RuntimeException error) {
					failure.set(error);
					return Transaction.abort();
				}
			}

			@Override
			public void onComplete(DatabaseError error, boolean committed, DataSnapshot snapshot) {
				if (error != null) future.completeExceptionally(error.toException());
				else if (committed && candidate.get() != null) future.complete(candidate.get());
				else future.completeExceptionally(failure.get() != null ? failure.get()
						: new IllegalStateException("Dedicated server lock acquisition failed at " + paths.serverLockPath()));
			}
		});
		return future;
	}

	private CompletableFuture<ServerLockRecord> readLock() {
		CompletableFuture<ServerLockRecord> future = new CompletableFuture<>();
		lockRef().addListenerForSingleValueEvent(new ValueEventListener() {
			@Override
			public void onDataChange(DataSnapshot snapshot) {
				future.complete(snapshot.getValue(ServerLockRecord.class));
			}

			@Override
			public void onCancelled(DatabaseError error) {
				future.completeExceptionally(error.toException());
			}
		});
		return future;
	}

	CompletableFuture<Void> refreshHeartbeat() {
		CompletableFuture<Void> future = new CompletableFuture<>();
		DedicatedServerLeaseState state = leaseState;
		DatabaseReference reference = lockRef();
		AtomicBoolean started = new AtomicBoolean();
		ValueEventListener listener = new ValueEventListener() {
			@Override
			public void onDataChange(DataSnapshot snapshot) {
				if (!started.compareAndSet(false, true)) return;
				try {
					ServerLockRecord current = snapshot.getValue(ServerLockRecord.class);
					if (!active || state == null || isLockMismatch(state, current)) {
						future.completeExceptionally(new ServerLockLostException("Dedicated server lock was lost at " + paths.serverLockPath()));
						return;
					}
					updateHeartbeatTransaction(state, future);
				} catch (RuntimeException error) {
					future.completeExceptionally(error);
				}
			}

			@Override
			public void onCancelled(DatabaseError error) {
				future.completeExceptionally(error.toException());
			}
		};
		// 트랜잭션 완료까지 구독을 유지해 로컬 캐시의 초기 null 방지
		future.whenComplete((ignored, error) -> reference.removeEventListener(listener));
		reference.addValueEventListener(listener);
		return future;
	}

	private void updateHeartbeatTransaction(DedicatedServerLeaseState state, CompletableFuture<Void> future) {
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
				if (!active || state == null || isLockMismatch(state, current)) {
					return Transaction.abort();
				}
				currentData.child("heartbeatAt").setValue(ServerValue.TIMESTAMP);
				return Transaction.success(currentData);
			}

			@Override
			public void onComplete(DatabaseError error, boolean committed, DataSnapshot snapshot) {
				if (error != null) future.completeExceptionally(error.toException());
				else if (committed) future.complete(null);
				else confirmAbortedHeartbeat(state, future);
			}
		});
	}

	private void confirmAbortedHeartbeat(DedicatedServerLeaseState state, CompletableFuture<Void> future) {
		readLock().whenComplete((current, readError) -> {
			if (readError != null) future.completeExceptionally(readError);
			else if (isLockMismatch(state, current)) {
				future.completeExceptionally(new ServerLockLostException("Dedicated server lock was lost at " + paths.serverLockPath()));
			} else {
				future.completeExceptionally(new IllegalStateException("Dedicated server lock heartbeat was aborted at " + paths.serverLockPath()));
			}
		});
	}

	private void releaseLockBestEffort() {
		if (leaseState == null) return;
		try {
			if (await(releaseLock())) log.info("Released dedicated server lock at {} for lease {}.", paths.serverLockPath(), leaseState.leaseId());
		} catch (RuntimeException error) {
			log.warn("Failed to release dedicated server lock at {} during shutdown.", paths.serverLockPath(), error);
		}
	}

	private CompletableFuture<Boolean> releaseLock() {
		CompletableFuture<Boolean> future = new CompletableFuture<>();
		DedicatedServerLeaseState state = leaseState;
		AtomicReference<Boolean> removed = new AtomicReference<>(false);
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				removed.set(false);
				ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
				if (state == null || isLockMismatch(state, current)) return Transaction.abort();
				currentData.setValue(null);
				removed.set(true);
				return Transaction.success(currentData);
			}

			@Override
			public void onComplete(DatabaseError error, boolean committed, DataSnapshot snapshot) {
				if (error != null) future.completeExceptionally(error.toException());
				else future.complete(committed && removed.get());
			}
		});
		return future;
	}

	private DatabaseReference lockRef() {
		firebase.requireDatabaseConnection();
		return firebase.getDatabase().getReference(paths.serverLockPath());
	}

	static RuntimeException acquisitionFailure(ServerLockRecord current, String ownerId, String ownerSecretHash,
			long now, long staleTimeoutMillis) {
		if (current == null) return null;
		if (ownerId.equals(current.getOwnerId())) {
			if (ownerSecretHash.equals(current.getOwnerSecretHash())) return null;
			return new IllegalStateException("Dedicated server identity verification failed");
		}
		long heartbeatAt = current.effectiveHeartbeatAt();
		if (heartbeatAt > 0 && now > heartbeatAt && now - heartbeatAt > staleTimeoutMillis) return null;
		return new IllegalStateException("Dedicated server lock is owned by another server: "
				+ (current.getOwnerId() == null ? "unknown" : current.getOwnerId()));
	}

	static boolean isLockMismatch(DedicatedServerLeaseState state, ServerLockRecord current) {
		return current == null || !state.leaseId().equals(current.getLeaseId())
				|| !state.ownerId().equals(current.getOwnerId())
				|| !state.ownerSecretHash().equals(current.getOwnerSecretHash());
	}

	private static Map<String, Object> lockValue(String ownerId, String ownerSecretHash, String leaseId) {
		Map<String, Object> value = new LinkedHashMap<>();
		value.put("ownerId", ownerId);
		value.put("ownerSecretHash", ownerSecretHash);
		value.put("leaseId", leaseId);
		value.put("acquiredAt", ServerValue.TIMESTAMP);
		value.put("heartbeatAt", ServerValue.TIMESTAMP);
		return value;
	}

	static String sha256(String secret) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8)));
		} catch (NoSuchAlgorithmException error) {
			throw new IllegalStateException("SHA-256 is unavailable", error);
		}
	}

	private <T> T await(CompletableFuture<T> future) {
		try {
			return future.get(timeoutSeconds, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		} catch (ExecutionException error) {
			if (error.getCause() instanceof RuntimeException runtimeException) throw runtimeException;
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
	}
}
