package com.example.planet_server.dedicated.dto;

import java.util.List;

public record DedicatedSessionView(
		String sessionId,
		String sessionName,
		List<String> members,
		int maxPlayers,
		boolean autoMatch,
		boolean inviteOnly,
		long createdAt,
		long updatedAt,
        String planet) {
    public DedicatedSessionView(String sessionId, String sessionName, List<String> members, int maxPlayers,
            boolean autoMatch, boolean inviteOnly, long createdAt, long updatedAt) {
        this(sessionId, sessionName, members, maxPlayers, autoMatch, inviteOnly, createdAt, updatedAt, "PLANET");
    }
}
