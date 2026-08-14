package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class FirebaseDedicatedServerLeaseTest {

	@Test
	void heartbeatFailureKeepsServerActiveForTransientError() {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = new FirebaseDedicatedServerLease(null, context, 30000L, 10000L);

		lease.handleHeartbeatFailure(new IllegalStateException("transient RTDB failure"));

		assertThat(context.closeCount).isZero();
	}

	@Test
	void heartbeatFailureClosesContextWhenLockIsLost() throws InterruptedException {
		CloseCountingContext context = new CloseCountingContext();
		FirebaseDedicatedServerLease lease = new FirebaseDedicatedServerLease(null, context, 30000L, 10000L);

		lease.handleHeartbeatFailure(new ServerLockLostException("Dedicated server lock was lost"));

		Thread.sleep(100L);
		assertThat(context.closeCount).isEqualTo(1);
	}

	private static final class CloseCountingContext extends org.springframework.context.support.GenericApplicationContext {
		int closeCount;

		@Override
		public void close() {
			closeCount++;
		}
	}
}
