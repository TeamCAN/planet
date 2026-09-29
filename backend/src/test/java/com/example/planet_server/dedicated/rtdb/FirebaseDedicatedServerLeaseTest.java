package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class FirebaseDedicatedServerLeaseTest {

	@Test
	void heartbeatFailureKeepsServerActiveForTransientError() {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = new FirebaseDedicatedServerLease(null, context, paths(), 10000L, 10L);

		lease.handleHeartbeatFailure(new IllegalStateException("transient RTDB failure"));

		assertThat(context.closeCount).isZero();
	}

	@Test
	void heartbeatFailureClosesContextWhenLockIsLost() throws InterruptedException {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = new FirebaseDedicatedServerLease(null, context, paths(), 10000L, 10L);

		lease.handleHeartbeatFailure(new ServerLockLostException("Dedicated server lock was lost"));

		Thread.sleep(100L);
		assertThat(context.closeCount).isEqualTo(1);
	}

	@Test
	void nullHeartbeatLockSnapshotIsNotTreatedAsLockMismatch() {
		DedicatedServerLeaseState state = new DedicatedServerLeaseState("server-current", 3L, null);

		assertThat(FirebaseDedicatedServerLease.isLockMismatch(state, null)).isFalse();
	}

	@Test
	void heartbeatLockMismatchRequiresDifferentServerIdOrLeaseVersion() {
		DedicatedServerLeaseState state = new DedicatedServerLeaseState("server-current", 3L, null);

		assertThat(FirebaseDedicatedServerLease.isLockMismatch(state, new ServerLockRecord("server-current", 3L, 1000L))).isFalse();
		assertThat(FirebaseDedicatedServerLease.isLockMismatch(state, new ServerLockRecord("other-server", 3L, 1000L))).isTrue();
		assertThat(FirebaseDedicatedServerLease.isLockMismatch(state, new ServerLockRecord("server-current", 4L, 1000L))).isTrue();
	}

	@Test
	void existingLockBlocksAcquisitionEvenAfterHeartbeatExpires() {
		assertThat(FirebaseDedicatedServerLease.isAcquisitionBlocked(null)).isFalse();
		assertThat(FirebaseDedicatedServerLease.isAcquisitionBlocked(new ServerLockRecord("other-server", 2L, 1L))).isTrue();
	}

	private static final class CloseCountingContext extends org.springframework.context.support.GenericApplicationContext {
		int closeCount;

		@Override
		public void close() {
			closeCount++;
		}
	}

	private static DedicatedRtdbPaths paths() {
		return new DedicatedRtdbPaths("");
	}
}
