package com.example.planet_server.dedicated.dto;
import com.fasterxml.jackson.databind.JsonNode;
public record DedicatedNetworkMessage(String type, JsonNode data, String senderId, String generation, String activityLease) {
    public DedicatedNetworkMessage(String type, JsonNode data, String senderId, String generation) { this(type, data, senderId, generation, null); }
    public DedicatedNetworkMessage(String type, JsonNode data, String senderId) { this(type, data, senderId, null, null); }
}
