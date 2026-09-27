package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class SessionColorSlotsTest {
	@Test
	void assignsNewColorAfterLeavingAndRejoining() {
		SessionColorSlots slots = new SessionColorSlots();
		int first = slots.sync("room", List.of("player")).get("player");

		slots.remove("room", "player");

		int rejoined = slots.sync("room", List.of("player")).get("player");
		assertThat(rejoined).isNotEqualTo(first);
	}

	@Test
	void keepsExistingSlotsAndReusesVacatedSlots() {
		SessionColorSlots slots = new SessionColorSlots();
		List<String> members = new ArrayList<>();
		for (int i = 0; i < 19; i++) members.add("player-" + i);
		Map<String, Integer> initial = slots.sync("room", members);
		assertThat(initial.values()).doesNotHaveDuplicates();

		members.add("new-player");
		Map<String, Integer> joined = slots.sync("room", members);
		initial.forEach((id, slot) -> assertThat(joined.get(id)).isEqualTo(slot));
		assertThat(joined.values()).doesNotHaveDuplicates();

		String departing = "player-0";
		int freedSlot = joined.get(departing);
		slots.remove("room", departing);
		members.remove(departing);
		members.add("replacement");
		Map<String, Integer> replaced = slots.sync("room", members);
		joined.forEach((id, slot) -> {
			if (!id.equals(departing)) assertThat(replaced.get(id)).isEqualTo(slot);
		});
		assertThat(replaced.get("replacement")).isEqualTo(freedSlot);
		assertThat(replaced.values()).doesNotHaveDuplicates();
		assertThat(slots.sync("other-room", List.of("replacement")).get("replacement"))
				.isNotNull();
	}
}
