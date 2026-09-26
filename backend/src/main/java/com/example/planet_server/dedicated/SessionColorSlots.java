package com.example.planet_server.dedicated;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Keeps color slots stable while players join and leave a live session. */
final class SessionColorSlots {
	// Keep in sync with frontend PLAYER_COLORS when changing the palette size.
	private static final int PALETTE_SIZE = 20;
	private final Map<String, LinkedHashMap<String, Integer>> sessions = new HashMap<>();

	synchronized Map<String, Integer> sync(String sessionId, List<String> members) {
		LinkedHashMap<String, Integer> slots = sessions.computeIfAbsent(sessionId, ignored -> new LinkedHashMap<>());
		slots.keySet().removeIf(id -> !members.contains(id));
		for (String id : members) {
			if (slots.containsKey(id)) continue;
			int preferred = Math.floorMod(id.hashCode(), PALETTE_SIZE);
			int slot = preferred;
			while (slots.containsValue(slot) && slots.size() < PALETTE_SIZE) {
				slot = (slot + 1) % PALETTE_SIZE;
			}
			slots.put(id, slot);
		}
		return Map.copyOf(slots);
	}

	synchronized void remove(String sessionId, String playerId) {
		Map<String, Integer> slots = sessions.get(sessionId);
		if (slots == null) return;
		slots.remove(playerId);
		if (slots.isEmpty()) sessions.remove(sessionId);
	}
}
