package com.example.planet_server.dedicated.rtdb;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ConfigurableApplicationContext;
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
public class FirebaseDedicatedServerLease implements DedicatedServerLease, DisposableBean {
	private static final Logger log = LoggerFactory.getLogger(FirebaseDedicatedServerLease.class);
	private static final String SERVER_LOCK_PATH = "serverLock";
	private static final long TIMEOUT_SECONDS = 3;

	private final FirebaseAdminProvider firebase;
	private final ConfigurableApplicationContext applicationContext;
	private final String serverId = UUID.randomUUID().toString();
	private final long staleAfterMillis;
	private final long heartbeatIntervalMillis;
	private final boolean forceTakeover;
	private final ScheduledExecutorService heartbeatExecutor = Executors.newSingleThreadScheduledExecutor();
	private volatile DedicatedServerLeaseState leaseState;
	private volatile boolean active;

	public FirebaseDedicatedServerLease(
			FirebaseAdminProvider firebase,
			ConfigurableApplicationContext applicationContext,
			@Value("${dedicated.server-lock.stale-after-ms:30000}") long staleAfterMillis,
			@Value("${dedicated.server-lock.heartbeat-interval-ms:10000}") long heartbeatIntervalMillis,
			@Value("${dedicated.server-lock.force-takeover:false}") boolean forceTakeover) {
		this.firebase = firebase;
		this.applicationContext = applicationContext;
		this.staleAfterMillis = staleAfterMillis;
		this.heartbeatIntervalMillis = heartbeatIntervalMillis;
		this.forceTakeover = forceTakeover;
	}

	@Override
	public synchronized DedicatedServerLeaseState acquire() {
		DedicatedServerLeaseState acquired = await(acquireLock());
		this.leaseState = acquired;
		this.active = true;
		return acquired;
	}

	@Override
	public synchronized void startHeartbeat() {
		if (leaseState == null) throw new IllegalStateException("server lock must be acquired before heartbeat starts");
		heartbeatExecutor.scheduleAtFixedRate(this::heartbeat, heartbeatIntervalMillis, heartbeatIntervalMillis, TimeUnit.MILLISECONDS);
	}

	@Override
	public void verifyActive() {
		DedicatedServerLeaseState state = leaseState;
		if (!active || state == null) {
			throw new IllegalStateException("Dedicated server lock is not active");
		}
		ServerLockRecord current = await(readLock());
		if (current == null || !state.serverId().equals(current.getServerId()) || state.leaseVersion() != current.getLeaseVersion()) {
			active = false;
			throw new ServerLockLostException("Dedicated server lock was lost");
		}
	}

	@Override
	public synchronized void stopHeartbeat() {
		active = false;
		heartbeatExecutor.shutdownNow();
	}

	private void heartbeat() {
		try {
			await(refreshHeartbeat());
		} catch (ServerLockLostException error) {
			handleHeartbeatFailure(error);
		} catch (RuntimeException error) {
			handleHeartbeatFailure(error);
		}
	}

	void handleHeartbeatFailure(RuntimeException error) {
		if (error instanceof ServerLockLostException) {
			log.error("Dedicated server lock was lost. Shutting down this server instance.", error);
			active = false;
			new Thread(applicationContext::close, "dedicated-server-lock-shutdown").start();
			return;
		}
		log.warn("Dedicated server lock heartbeat failed. Will retry on the next heartbeat.", error);
	}

	@Override
	public void destroy() {
		releaseLockBestEffort();
		stopHeartbeat();
	}

	private CompletableFuture<DedicatedServerLeaseState> acquireLock() {
		CompletableFuture<DedicatedServerLeaseState> future = new CompletableFuture<>();
		AtomicReference<DedicatedServerLeaseState> acquired = new AtomicReference<>();
		AtomicReference<RuntimeException> failure = new AtomicReference<>();
		long now = System.currentTimeMillis();
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				try {
					ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
					if (current != null && !isStale(current, now) && !forceTakeover) {
						failure.set(new IllegalStateException("Another dedicated server lock is active"));
						return Transaction.abort();
					}
					if (current != null && !isStale(current, now)) {
						log.warn("Forcing takeover of the active dedicated server lock owned by {}", current.getServerId());
					}
					String previousServerId = current == null ? null : current.getServerId();
					long nextLeaseVersion = current == null ? 1L : current.getLeaseVersion() + 1L;
					currentData.setValue(lockValue(serverId, nextLeaseVersion));
					acquired.set(new DedicatedServerLeaseState(serverId, nextLeaseVersion, previousServerId));
					return Transaction.success(currentData);
				} catch (RuntimeException error) {
					failure.set(error);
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
				if (!committed || acquired.get() == null) {
					future.completeExceptionally(new IllegalStateException("Dedicated server lock acquisition failed"));
					return;
				}
				future.complete(acquired.get());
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

	private CompletableFuture<Void> refreshHeartbeat() {
		CompletableFuture<Void> future = new CompletableFuture<>();
		DedicatedServerLeaseState state = leaseState;
		AtomicReference<RuntimeException> failure = new AtomicReference<>();
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
				if (state == null || isLockMismatch(state, current)) {
					failure.set(new ServerLockLostException("Dedicated server lock was lost"));
					return Transaction.abort();
				}
				currentData.setValue(lockValue(state.serverId(), state.leaseVersion()));
				return Transaction.success(currentData);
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
					future.completeExceptionally(new IllegalStateException("Dedicated server lock heartbeat failed"));
					return;
				}
				future.complete(null);
			}
		});
		return future;
	}

	private void releaseLockBestEffort() {
		if (leaseState == null) return;
		try {
			await(releaseLock());
		} catch (RuntimeException error) {
			log.warn("Failed to release dedicated server lock during shutdown.", error);
		}
	}

	private CompletableFuture<Void> releaseLock() {
		CompletableFuture<Void> future = new CompletableFuture<>();
		DedicatedServerLeaseState state = leaseState;
		lockRef().runTransaction(new Transaction.Handler() {
			@Override
			public Transaction.Result doTransaction(MutableData currentData) {
				ServerLockRecord current = currentData.getValue(ServerLockRecord.class);
				if (state != null && current != null
						&& state.serverId().equals(current.getServerId())
						&& state.leaseVersion() == current.getLeaseVersion()) {
					currentData.setValue(null);
				}
				return Transaction.success(currentData);
			}

			@Override
			public void onComplete(DatabaseError error, boolean committed, DataSnapshot snapshot) {
				if (error != null) {
					future.completeExceptionally(error.toException());
					return;
				}
				if (!committed) {
					future.completeExceptionally(new IllegalStateException("Dedicated server lock release failed"));
					return;
				}
				future.complete(null);
			}
		});
		return future;
	}

	private DatabaseReference lockRef() {
		return firebase.getDatabase().getReference(SERVER_LOCK_PATH);
	}

	private boolean isStale(ServerLockRecord lock, long now) {
		return lock.getLastHeartbeatAt() <= 0L || now - lock.getLastHeartbeatAt() > staleAfterMillis;
	}

	static boolean isLockMismatch(DedicatedServerLeaseState state, ServerLockRecord current) {
		return current != null
				&& (!state.serverId().equals(current.getServerId())
						|| state.leaseVersion() != current.getLeaseVersion());
	}

	private static Map<String, Object> lockValue(String serverId, long leaseVersion) {
		Map<String, Object> value = new LinkedHashMap<>();
		value.put("serverId", serverId);
		value.put("leaseVersion", leaseVersion);
		value.put("lastHeartbeatAt", ServerValue.TIMESTAMP);
		return value;
	}

	private static <T> T await(CompletableFuture<T> future) {
		try {
			return future.get(TIMEOUT_SECONDS, TimeUnit.SECONDS);
		} catch (InterruptedException error) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("Firebase Realtime Database operation was interrupted", error);
		} catch (TimeoutException error) {
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		} catch (Exception error) {
			if (error.getCause() instanceof RuntimeException runtimeException) {
				throw runtimeException;
			}
			throw new IllegalStateException("Firebase Realtime Database operation failed", error);
		}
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
}
