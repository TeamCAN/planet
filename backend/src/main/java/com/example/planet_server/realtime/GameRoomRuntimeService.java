package com.example.planet_server.realtime;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Service;

import com.example.planet_server.realtime.dto.NetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;

@Service
public class GameRoomRuntimeService {
	private static final class RoomState {
		final Map<String, JsonNode> players = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowballs = new ConcurrentHashMap<>();
		final Map<String, JsonNode> nameTags = new ConcurrentHashMap<>();
		final Map<String, JsonNode> snowHills = new ConcurrentHashMap<>();
		volatile boolean dirty;
	}
	private final Map<String, RoomState> rooms = new ConcurrentHashMap<>();
	private RoomState room(String id) { return rooms.computeIfAbsent(id, ignored -> new RoomState()); }

	public void apply(String roomId, String playerId, NetworkMessage message) {
		RoomState room = room(roomId);
		switch (message.type()) {
			case "transform" -> { room.players.put(playerId, message.data()); room.dirty = true; }
			case "snowballSync" -> { room.snowballs.put(playerId, message.data()); room.dirty = true; }
			case "nameTagSync" -> room.nameTags.put(playerId, message.data());
			case "snowImpactHill" -> {
				JsonNode id = message.data() == null ? null : message.data().get("id");
				if (id != null) room.snowHills.put(id.asText(), message.data());
			}
			default -> { }
		}
	}
	public Map<String, Object> initialSync(String roomId) {
		RoomState r = room(roomId);
		return Map.of("players", Map.copyOf(r.players), "snowballs", Map.copyOf(r.snowballs),
				"nameTags", Map.copyOf(r.nameTags), "snowImpactHills", List.copyOf(r.snowHills.values()));
	}
	public Map<String, Object> drainWorldState(String roomId) {
		RoomState r = rooms.get(roomId);
		if (r == null || !r.dirty) return null;
		r.dirty = false;
		return Map.of("transforms", new HashMap<>(r.players), "snowballs", new HashMap<>(r.snowballs));
	}
	public void removePlayer(String roomId, String playerId) {
		RoomState r = rooms.get(roomId); if (r == null) return;
		r.players.remove(playerId); r.snowballs.remove(playerId); r.nameTags.remove(playerId); r.dirty = true;
	}
	public Iterable<String> roomIds() { return rooms.keySet(); }
}
