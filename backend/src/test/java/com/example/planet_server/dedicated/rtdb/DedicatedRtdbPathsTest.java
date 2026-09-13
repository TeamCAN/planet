package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class DedicatedRtdbPathsTest {

	@Test
	void emptyRootUsesLegacyPaths() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths("");

		assertThat(paths.serverLockPath()).isEqualTo("serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("sessions");
	}

	@Test
	void nullRootUsesLegacyPaths() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths(null);

		assertThat(paths.serverLockPath()).isEqualTo("serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("sessions");
	}

	@Test
	void blankRootUsesLegacyPaths() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths("   ");

		assertThat(paths.serverLockPath()).isEqualTo("serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("sessions");
	}

	@Test
	void namespacedRootPrefixesDedicatedPaths() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths("dev/donghyeok");

		assertThat(paths.serverLockPath()).isEqualTo("dev/donghyeok/serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("dev/donghyeok/sessions");
	}

	@Test
	void leadingAndTrailingSlashesAreRemoved() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths("/dev/donghyeok/");

		assertThat(paths.serverLockPath()).isEqualTo("dev/donghyeok/serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("dev/donghyeok/sessions");
	}

	@Test
	void duplicateSlashesAreCollapsed() {
		DedicatedRtdbPaths paths = new DedicatedRtdbPaths("//dev///donghyeok//local//");

		assertThat(paths.serverLockPath()).isEqualTo("dev/donghyeok/local/serverLock");
		assertThat(paths.sessionsPath()).isEqualTo("dev/donghyeok/local/sessions");
	}
}
