package com.example.planet_server.dedicated;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;

@Component
public class DedicatedRoomRuntime {
	private static final Logger log = LoggerFactory.getLogger(DedicatedRoomRuntime.class);

	private static final class RoomState {
		final Map<String, JsonNode> players = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowballs = new ConcurrentHashMap<>();
		final Map<String, JsonNode> pendingPlayers = new ConcurrentHashMap<>();
		final Map<String, JsonNode> pendingSnowballs = new ConcurrentHashMap<>();
		final Map<String, JsonNode> nameTags = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowHills = new ConcurrentHashMap<>();
		final Map<String, JsonNode> itemPickups = new ConcurrentHashMap<>();
	}

	private final Map<String, RoomState> rooms = new ConcurrentHashMap<>();

	public void apply(String sessionId, String playerId, DedicatedNetworkMessage message) {
		RoomState room = room(sessionId);
		switch (message.type()) {
			case "transform" -> {
				room.players.put(playerId, message.data());
				room.pendingPlayers.put(playerId, message.data());
			}
			case "snowballSync" -> {
				room.snowballs.put(playerId, message.data());
				room.pendingSnowballs.put(playerId, message.data());
			}
			case "nameTagSync" -> room.nameTags.put(playerId, message.data());
			case "snowImpactHill" -> {
				JsonNode id = message.data() == null ? null : message.data().get("id");
				if (id != null) room.snowHills.put(id.asText(), message.data());
			}
			case "snowImpactHillCarveResult" -> {
				JsonNode hills = message.data() == null ? null : message.data().get("hills");
				if (hills != null && hills.isArray()) {
					for (JsonNode hill : hills) {
						JsonNode id = hill.get("id");
						if (id != null) room.snowHills.put(id.asText(), hill);
					}
				}
				JsonNode removedIds = message.data() == null ? null : message.data().get("removedHillIds");
				if (removedIds != null && removedIds.isArray()) {
					for (JsonNode id : removedIds) room.snowHills.remove(id.asText());
				}
			}
			case "itemPickup" -> {
				JsonNode slotId = message.data() == null ? null : message.data().get("slotId");
				if (slotId != null) room.itemPickups.put(slotId.asText(), message.data());
			}
			case "snowImpactHillRemove" -> {
				JsonNode id = message.data() == null ? null : message.data().get("id");
				if (id != null) room.snowHills.remove(id.asText());
			}
			default -> { }
		}
	}

	public Map<String, Object> initialSync(String sessionId) {
		RoomState room = room(sessionId);
		return Map.of("players", Map.copyOf(room.players), "snowballs", Map.copyOf(room.snowballs),
				"nameTags", Map.copyOf(room.nameTags), "snowImpactHills", List.copyOf(room.snowHills.values()),
				"items", Map.copyOf(room.itemPickups));
	}

	public Map<String, Object> drainWorldState(String sessionId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return null;
		Map<String, JsonNode> players = drainPending(room.pendingPlayers);
		Map<String, JsonNode> snowballs = drainPending(room.pendingSnowballs);
		if (players.isEmpty() && snowballs.isEmpty()) return null;
		return Map.of("transforms", players, "snowballs", snowballs);
	}

	public void removePlayer(String sessionId, String playerId) {
		RoomState room = rooms.get(sessionId);
		if (room == null) return;
		room.players.remove(playerId);
		room.snowballs.remove(playerId);
		room.pendingPlayers.remove(playerId);
		room.pendingSnowballs.remove(playerId);
		room.nameTags.remove(playerId);
	}

	public void removeRoom(String sessionId) {
		try {
			rooms.remove(sessionId);
		} catch (RuntimeException error) {
			log.warn("Failed to remove dedicated room runtime state for session: {}", sessionId, error);
		}
	}

	public Iterable<String> sessionIds() {
		return rooms.keySet();
	}

	private RoomState room(String sessionId) {
		return rooms.computeIfAbsent(sessionId, ignored -> new RoomState());
	}

	private Map<String, JsonNode> drainPending(Map<String, JsonNode> pending) {
		Map<String, JsonNode> drained = new HashMap<>();
		pending.forEach((playerId, payload) -> {
			if (pending.remove(playerId, payload)) drained.put(playerId, payload);
		});
		return drained;
	}
}
