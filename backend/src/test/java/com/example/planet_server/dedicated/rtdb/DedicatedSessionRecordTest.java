package com.example.planet_server.dedicated.rtdb;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.dto.DedicatedSessionView;

class DedicatedSessionRecordTest {

	@Test
	void toViewConvertsMemberMapToList() {
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put("player-a", true);
		members.put("player-b", true);

		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Snow Room",
				null,
				8,
				true,
				false,
				1000L,
				2000L,
				"server-1",
				members);

		DedicatedSessionView view = record.toView("session-1");

		assertThat(view.sessionId()).isEqualTo("session-1");
		assertThat(view.sessionName()).isEqualTo("Snow Room");
		assertThat(view.members()).containsExactly("player-a", "player-b");
		assertThat(view.maxPlayers()).isEqualTo(8);
		assertThat(view.autoMatch()).isTrue();
		assertThat(view.inviteOnly()).isFalse();
		assertThat(view.createdAt()).isEqualTo(1000L);
		assertThat(view.updatedAt()).isEqualTo(2000L);
	}

	@Test
	void toViewDoesNotExposePasswordHashOrOwnerServerId() {
		DedicatedSessionRecord record = new DedicatedSessionRecord(
				"Private Room",
				"$2a$10$hash",
				4,
				false,
				true,
				1000L,
				2000L,
				"server-1",
				Map.of("player-a", true));

		DedicatedSessionView view = record.toView("session-1");

		assertThat(view.getClass().getRecordComponents())
				.extracting(component -> component.getName())
				.doesNotContain("passwordHash", "ownerServerId");
	}

	@Test
	void memberIdsIgnoresFalseAndNullMembershipValues() {
		Map<String, Boolean> members = new LinkedHashMap<>();
		members.put("player-a", true);
		members.put("player-b", false);
		members.put("player-c", null);

		DedicatedSessionRecord record = new DedicatedSessionRecord();
		record.setMembers(members);

		assertThat(record.memberIds()).containsExactly("player-a");
	}

	@Test
	void setMemberIdsConvertsListToMemberMap() {
		DedicatedSessionRecord record = new DedicatedSessionRecord();

		record.setMemberIds(List.of("player-a", "player-b"));

		assertThat(record.getMembers()).containsExactly(
				Map.entry("player-a", true),
				Map.entry("player-b", true));
	}
}
