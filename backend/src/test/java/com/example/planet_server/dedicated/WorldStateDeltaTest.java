package com.example.planet_server.dedicated;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;

import org.junit.jupiter.api.Test;

import com.example.planet_server.dedicated.dto.DedicatedNetworkMessage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

class WorldStateDeltaTest {
	private static final ObjectMapper mapper = new ObjectMapper();

	@Test
	void drainWorldStateReturnsOnlyChangedPlayers() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		runtime.createRoom("room");
		runtime.apply("room", "player-a", message("transform", 1));
		runtime.apply("room", "player-b", message("transform", 2));

		Map<String, Object> first = runtime.drainWorldState("room");
		assertThat(payload(first, "transforms")).containsOnlyKeys("player-a", "player-b");
		assertThat(runtime.drainWorldState("room")).isNull();

		runtime.apply("room", "player-b", message("transform", 3));
		Map<String, Object> second = runtime.drainWorldState("room");
		assertThat(payload(second, "transforms")).containsOnlyKeys("player-b");
		assertThat(payload(second, "transforms").get("player-b").path("sequence").asInt()).isEqualTo(3);
	}

	@Test
	void initialSyncKeepsTheFullLatestState() {
		DedicatedRoomRuntime runtime = new DedicatedRoomRuntime();
		runtime.createRoom("room");
		runtime.apply("room", "player-a", message("transform", 1));
		runtime.apply("room", "player-b", message("transform", 2));
		runtime.drainWorldState("room");
		runtime.apply("room", "player-b", message("transform", 3));

		Map<String, Object> initial = runtime.initialSync("room");
		assertThat(payload(initial, "players")).containsOnlyKeys("player-a", "player-b");
		assertThat(payload(initial, "players").get("player-b").path("sequence").asInt()).isEqualTo(3);
	}

	private static DedicatedNetworkMessage message(String type, int sequence) {
		ObjectNode payload = mapper.createObjectNode();
		payload.put("sequence", sequence);
		payload.putObject("position").put("x", 0).put("y", 500).put("z", 0);
		payload.putObject("rotation").put("x", 0).put("y", 0).put("z", 0).put("w", 1);
		return new DedicatedNetworkMessage(type, payload, "ignored");
	}

	@SuppressWarnings("unchecked")
	private static Map<String, JsonNode> payload(Map<String, Object> state, String key) {
		return (Map<String, JsonNode>) state.get(key);
	}
}
