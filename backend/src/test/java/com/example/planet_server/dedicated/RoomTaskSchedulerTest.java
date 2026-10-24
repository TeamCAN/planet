package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

class RoomTaskSchedulerTest {
	@Test void slowRoomDoesNotBlockAnotherRoomAndTicksCannotOverlap() throws Exception {
		try (var scheduler = new RoomTaskScheduler(2, 2)) {
			var blocked = new CountDownLatch(1);
			var release = new CountDownLatch(1);
			var other = new CountDownLatch(1);
			try {
				assertThat(scheduler.execute("slow", () -> {
					blocked.countDown();
					try { release.await(); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
				})).isTrue();
				assertThat(blocked.await(2, TimeUnit.SECONDS)).isTrue();
				assertThat(scheduler.execute("slow", () -> {})).isFalse();
				assertThat(scheduler.execute("fast", other::countDown)).isTrue();
				assertThat(other.await(2, TimeUnit.SECONDS)).isTrue();
				assertThat(scheduler.awaitIdle(5)).isFalse();
			} finally { release.countDown(); }
			assertThat(scheduler.awaitIdle(2000)).isTrue();
			assertThat(scheduler.execute("slow", () -> {})).isTrue();
			assertThat(scheduler.awaitIdle(2000)).isTrue();
		}
	}

	@Test void totalQueueIsBoundedAndRejectedRoomCanRetry() throws Exception {
		try (var scheduler = new RoomTaskScheduler(1, 1)) {
			var started = new CountDownLatch(1); var release = new CountDownLatch(1);
			try {
				scheduler.execute("running", () -> { started.countDown(); try { release.await(); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); } });
				assertThat(started.await(2, TimeUnit.SECONDS)).isTrue();
				assertThat(scheduler.execute("queued", () -> {})).isTrue();
				assertThat(scheduler.execute("rejected", () -> {})).isFalse();
				assertThat(scheduler.queued()).isEqualTo(1);
			} finally { release.countDown(); }
			assertThat(scheduler.awaitIdle(2000)).isTrue();
			assertThat(scheduler.execute("rejected", () -> {})).isTrue();
			assertThat(scheduler.awaitIdle(2000)).isTrue();
		}
	}
}
