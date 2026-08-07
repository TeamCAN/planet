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
		long updatedAt) {
}
