package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.never;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import com.example.planet_server.firebase.FirebaseAdminProvider;
import com.google.firebase.database.DataSnapshot;
import com.google.firebase.database.DatabaseReference;
import com.google.firebase.database.FirebaseDatabase;
import com.google.firebase.database.MutableData;
import com.google.firebase.database.Transaction;
import com.google.firebase.database.ValueEventListener;

class FirebaseDedicatedServerLeaseTest {
    @Test void knownDisconnectRejectsLeaseReadsBeforeQueuingFirebaseWork() {
        var firebase = mock(FirebaseAdminProvider.class);
        org.mockito.Mockito.doThrow(new IllegalStateException("Firebase Realtime Database is disconnected"))
                .when(firebase).requireDatabaseConnection();
        var lease = new FirebaseDedicatedServerLease(firebase, new CloseCountingContext(), new DedicatedRtdbPaths(""),
                OWNER, "a-long-random-secret", 10, 60, 1);
        ReflectionTestUtils.setField(lease, "active", true);
        ReflectionTestUtils.setField(lease, "leaseState", new DedicatedServerLeaseState("lease-current", OWNER, HASH, null));
        try {
            assertThatThrownBy(lease::verifyActive).isInstanceOf(IllegalStateException.class).hasMessageContaining("disconnected");
            verify(firebase, never()).getDatabase();
            assertThat(ReflectionTestUtils.getField(lease, "active")).isEqualTo(true);
        } finally { ReflectionTestUtils.setField(lease, "leaseState", null); lease.destroy(); }
    }

    @Test void repeatedHeartbeatTimeoutsKeepOnePendingRefreshUntilItSettles() {
        var context = new CloseCountingContext();
        var firebase = mock(FirebaseAdminProvider.class);
        var lease = spy(new FirebaseDedicatedServerLease(firebase, context, new DedicatedRtdbPaths(""),
                OWNER, "a-long-random-secret", 10, 60, 1));
        ReflectionTestUtils.setField(lease, "active", true);
        var pending = new CompletableFuture<Void>();
        doReturn(pending, CompletableFuture.<Void>completedFuture(null)).when(lease).refreshHeartbeat();
        try {
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            verify(lease, times(1)).refreshHeartbeat();
            assertThat(ReflectionTestUtils.getField(lease, "pendingHeartbeat")).isSameAs(pending);
            pending.complete(null);
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            verify(lease, times(1)).refreshHeartbeat();
            assertThat(ReflectionTestUtils.getField(lease, "pendingHeartbeat")).isNull();
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            verify(lease, times(2)).refreshHeartbeat();
        } finally { pending.complete(null); lease.destroy(); }
    }

    @Test void completionDuringTimeoutHandlingStillHasToBeObserved() throws Exception {
        var context = new CloseCountingContext();
        var lease = spy(new FirebaseDedicatedServerLease(mock(FirebaseAdminProvider.class), context,
                new DedicatedRtdbPaths(""), OWNER, "a-long-random-secret", 10, 60, 1));
        ReflectionTestUtils.setField(lease, "active", true);
        var pending = new CompletableFuture<Void>();
        doReturn(pending, CompletableFuture.<Void>completedFuture(null)).when(lease).refreshHeartbeat();
        doAnswer(invocation -> {
            RuntimeException error = invocation.getArgument(0);
            if (!(error instanceof ServerLockLostException)) {
                pending.completeExceptionally(new ServerLockLostException("replacement during timeout"));
            }
            invocation.callRealMethod();
            return null;
        }).when(lease).handleHeartbeatFailure(any(RuntimeException.class));
        try {
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            assertThat(ReflectionTestUtils.getField(lease, "pendingHeartbeat")).isSameAs(pending);
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            assertThat(context.closed.await(1, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            verify(lease, times(1)).refreshHeartbeat();
        } finally { lease.destroy(); }
    }

    @Test void lockLossCompletingBetweenHeartbeatTicksCannotBeOverwritten() throws Exception {
        var context = new CloseCountingContext();
        var lease = spy(new FirebaseDedicatedServerLease(mock(FirebaseAdminProvider.class), context,
                new DedicatedRtdbPaths(""), OWNER, "a-long-random-secret", 10, 60, 1));
        ReflectionTestUtils.setField(lease, "active", true);
        var pending = new CompletableFuture<Void>();
        pending.completeExceptionally(new ServerLockLostException("replacement lease"));
        ReflectionTestUtils.setField(lease, "pendingHeartbeat", pending);
        doReturn(CompletableFuture.<Void>completedFuture(null)).when(lease).refreshHeartbeat();
        try {
            ReflectionTestUtils.invokeMethod(lease, "heartbeat");
            assertThat(context.closed.await(1, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            verify(lease, never()).refreshHeartbeat();
        } finally { lease.destroy(); }
    }

	private static final String OWNER = "planet-prod-01";
	private static final String HASH = FirebaseDedicatedServerLease.sha256("a-long-random-secret");

	@Test
	void heartbeatFailureKeepsServerActiveForTransientError() {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = lease(context);
		lease.handleHeartbeatFailure(new IllegalStateException("transient RTDB failure"));
		assertThat(context.closeCount).isZero();
		lease.destroy();
	}

	@Test
	void heartbeatFailureClosesContextWhenLockIsLost() throws InterruptedException {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = lease(context);
		lease.handleHeartbeatFailure(new ServerLockLostException("Dedicated server lock was lost"));
		Thread.sleep(100L);
		assertThat(context.closeCount).isEqualTo(1);
		lease.destroy();
	}

	@Test
	void sameIdentityCanImmediatelyReplaceItsLease() {
		ServerLockRecord current = lock(OWNER, HASH, "old", 10_000L);
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 10_001L, 60_000L)).isNull();
	}

	@Test
	void liveOtherOwnerCannotTakeOver() {
		ServerLockRecord current = lock("other", HASH, "old", 10_000L);
		assertThatThrownBy(() -> { throw FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 10_001L, 60_000L); })
				.hasMessageContaining("another server: other");
	}

	@Test
	void staleOtherOwnerCanTakeOverOnlyAfterTimeout() {
		ServerLockRecord current = lock("other", HASH, "old", 10_000L);
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 70_000L, 60_000L)).isNotNull();
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 70_001L, 60_000L)).isNull();
	}

	@Test
	void sameOwnerWithWrongSecretIsAlwaysRejected() {
		ServerLockRecord current = lock(OWNER, "another-hash", "old", 10_000L);
		assertThatThrownBy(() -> { throw FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 100_000L, 60_000L); })
				.hasMessageContaining("identity verification failed");
	}

	@Test
	void missingHeartbeatCannotBeTakenOver() {
		ServerLockRecord current = lock("other", HASH, "old", 0L);
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 100_000L, 60_000L)).isNotNull();
	}

	@Test
	void legacyLockCanBeReplacedOnlyWhenItsHeartbeatIsStale() {
		ServerLockRecord current = new ServerLockRecord();
		current.setServerId("legacy-process");
		current.setLastHeartbeatAt(10_000L);
		assertThat(current.sessionOwnerId()).isEqualTo("legacy-process");
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 10_001L, 60_000L)).isNotNull();
		assertThat(FirebaseDedicatedServerLease.acquisitionFailure(current, OWNER, HASH, 70_001L, 60_000L)).isNull();
	}

	@Test
	void oldProcessCannotHeartbeatOrDeleteReplacementLease() {
		DedicatedServerLeaseState old = new DedicatedServerLeaseState("old", OWNER, HASH, null);
		ServerLockRecord replacement = lock(OWNER, HASH, "new", 10_000L);
		assertThat(FirebaseDedicatedServerLease.isLockMismatch(old, replacement)).isTrue();
		assertThat(FirebaseDedicatedServerLease.isLockMismatch(old, null)).isTrue();
		assertThat(FirebaseDedicatedServerLease.isLockMismatch(old, lock(OWNER, HASH, "old", 10_000L))).isFalse();
	}

	@Test
	void emptyInitialTransactionCacheDoesNotFalselyReportLockLoss() {
		assertAbortedHeartbeat(lock(OWNER, HASH, "lease-current", 10_000L), IllegalStateException.class);
	}

	@Test
	void abortedHeartbeatReportsConfirmedLeaseReplacement() {
		assertAbortedHeartbeat(lock(OWNER, HASH, "lease-new", 10_000L), ServerLockLostException.class);
	}

	@Test
	void ownerSecretIsStoredOnlyAsHash() {
		assertThat(HASH).hasSize(64).doesNotContain("a-long-random-secret");
	}

	private static FirebaseDedicatedServerLease lease(CloseCountingContext context) {
		return new FirebaseDedicatedServerLease(null, context, new DedicatedRtdbPaths(""), OWNER,
				"a-long-random-secret", 10L, 60L, 10L);
	}

	private static ServerLockRecord lock(String owner, String hash, String leaseId, long heartbeatAt) {
		return new ServerLockRecord(owner, hash, leaseId, heartbeatAt, heartbeatAt);
	}

	private static void assertAbortedHeartbeat(ServerLockRecord secondRead, Class<? extends Throwable> expectedCause) {
		FirebaseAdminProvider firebase = mock(FirebaseAdminProvider.class);
		FirebaseDatabase database = mock(FirebaseDatabase.class);
		DatabaseReference reference = mock(DatabaseReference.class);
		when(firebase.getDatabase()).thenReturn(database);
		when(database.getReference("serverLock")).thenReturn(reference);
		AtomicInteger reads = new AtomicInteger();
		doAnswer(invocation -> {
			ValueEventListener listener = invocation.getArgument(0);
			DataSnapshot snapshot = mock(DataSnapshot.class);
			when(snapshot.getValue(ServerLockRecord.class)).thenReturn(lock(OWNER, HASH, "lease-current", 10_000L));
			reads.incrementAndGet();
			listener.onDataChange(snapshot);
			return listener;
		}).when(reference).addValueEventListener(any(ValueEventListener.class));
		doAnswer(invocation -> {
			ValueEventListener listener = invocation.getArgument(0);
			DataSnapshot snapshot = mock(DataSnapshot.class);
			when(snapshot.getValue(ServerLockRecord.class)).thenReturn(secondRead);
			reads.incrementAndGet();
			listener.onDataChange(snapshot);
			return null;
		}).when(reference).addListenerForSingleValueEvent(any(ValueEventListener.class));
		doAnswer(invocation -> {
			Transaction.Handler handler = invocation.getArgument(0);
			MutableData currentData = mock(MutableData.class);
			when(currentData.getValue(ServerLockRecord.class)).thenReturn(null);
			handler.doTransaction(currentData);
			handler.onComplete(null, false, mock(DataSnapshot.class));
			return null;
		}).when(reference).runTransaction(any(Transaction.Handler.class));
		FirebaseDedicatedServerLease lease = new FirebaseDedicatedServerLease(firebase, new CloseCountingContext(),
				new DedicatedRtdbPaths(""), OWNER, "a-long-random-secret", 10L, 60L, 10L);
		ReflectionTestUtils.setField(lease, "leaseState", new DedicatedServerLeaseState("lease-current", OWNER, HASH, null));
		ReflectionTestUtils.setField(lease, "active", true);
		CompletableFuture<Void> refresh = lease.refreshHeartbeat();
		assertThatThrownBy(refresh::join).hasCauseInstanceOf(expectedCause);
		assertThat(reads.get()).isEqualTo(2);
		ReflectionTestUtils.setField(lease, "leaseState", null);
		lease.destroy();
	}

	private static final class CloseCountingContext extends org.springframework.context.support.GenericApplicationContext {
		int closeCount;
        final java.util.concurrent.CountDownLatch closed = new java.util.concurrent.CountDownLatch(1);

		@Override
		public void close() {
			closeCount++;
            closed.countDown();
		}
	}
}
