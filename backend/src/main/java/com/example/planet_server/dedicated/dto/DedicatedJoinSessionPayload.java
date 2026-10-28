package com.example.planet_server.dedicated.dto;

public record DedicatedJoinSessionPayload(String sessionId, String invitePassword, String planet) {
    public DedicatedJoinSessionPayload(String sessionId, String invitePassword) {
        this(sessionId, invitePassword, null);
    }
}
