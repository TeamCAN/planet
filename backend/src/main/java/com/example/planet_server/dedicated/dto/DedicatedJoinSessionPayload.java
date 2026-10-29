package com.example.planet_server.dedicated.dto;

public record DedicatedJoinSessionPayload(String sessionId, String invitePassword, String planet, String requestId) {
    public DedicatedJoinSessionPayload(String sessionId, String invitePassword, String planet) {
        this(sessionId, invitePassword, planet, null);
    }

    public DedicatedJoinSessionPayload(String sessionId, String invitePassword) {
        this(sessionId, invitePassword, null, null);
    }
}
