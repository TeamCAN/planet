package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class FirebaseDedicatedServerLeaseTest {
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

	private static final class CloseCountingContext extends org.springframework.context.support.GenericApplicationContext {
		int closeCount;

		@Override
		public void close() {
			closeCount++;
		}
	}
}
