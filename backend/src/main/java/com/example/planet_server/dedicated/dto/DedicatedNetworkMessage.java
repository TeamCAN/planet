package com.example.planet_server.dedicated.dto;
import com.fasterxml.jackson.databind.JsonNode;
public record DedicatedNetworkMessage(String type, JsonNode data, String senderId, String generation) {
    public DedicatedNetworkMessage(String type, JsonNode data, String senderId) { this(type, data, senderId, null); }
}
