package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;

import org.junit.jupiter.api.Test;

import com.google.firebase.database.ServerValue;

class FirebaseDedicatedSessionStoreTest {

	@Test
	void toFirebaseCreateValueUsesServerTimestampForZeroTimestamps() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Room",
				null,
				8,
				true,
				false,
				0L,
				0L,
				null,
				Map.of("player-a", true));

		Map<String, Object> value = FirebaseDedicatedSessionStore.toFirebaseCreateValue(record);

		assertThat(value.get("createdAt")).isEqualTo(ServerValue.TIMESTAMP);
		assertThat(value.get("updatedAt")).isEqualTo(ServerValue.TIMESTAMP);
	}

	@Test
	void toFirebaseUpdateValueRefreshesUpdatedAtAndOmitsCreatedAt() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Room",
				null,
				8,
				true,
				false,
				1000L,
				0L,
				null,
				Map.of("player-a", true));

		Map<String, Object> value = FirebaseDedicatedSessionStore.toFirebaseUpdateValue(record);

		assertThat(value).doesNotContainKey("createdAt");
		assertThat(value.get("updatedAt")).isEqualTo(ServerValue.TIMESTAMP);
	}
}
