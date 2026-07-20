package com.example.planet_server.realtime.dto;

import com.fasterxml.jackson.databind.JsonNode;

public record NetworkMessage(String type, JsonNode data, String senderId) {
	public NetworkMessage withSender(String uid) { return new NetworkMessage(type, data, uid); }
}
